/**
 * Changes words that are already in a PDF.
 *
 * The old letters are taken out of the page's instructions, not covered, so
 * they cannot be copied from the saved file. The new ones are drawn with the
 * font of the page when it has them, else with the nearest one we have. Only
 * the words that differ are touched: the rest of the line keeps its letters
 * and spacing, and moves along when the change is longer or shorter.
 */
import type { PDFDocument, PDFFont, PDFObject, PDFPage } from '@cantoo/pdf-lib'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import type { PageState } from './pdfEdit'
import {
  glyphSpan,
  pageText,
  type PageFont,
  type PageGlyph,
  type PageText,
  type TextRun,
  type TextUnit,
  type UnitChar,
} from './pdfGlyphs'
import { pdfNumber, rewriteContent, scanContent, showText, type ContentScan, type ShowOp } from './pdfContent'
import { embedUnicodeFont, needsUnicodeFont } from './pdfFonts'
import { loadPdfLib, type PdfLib } from './pdfLib'

/** `unit` is the number of the stretch of text on the page as it came, whatever was changed since. */
export type TextEdit = { unit: number; text: string }

export type TextEditProblem = 'unreadable' | 'locked'

export class TextEditError extends Error {
  readonly problem: TextEditProblem

  constructor(problem: TextEditProblem) {
    super(
      problem === 'locked'
        ? 'The words on this page are stored in a way that cannot be changed here. Undo the text change to save the page.'
        : 'The words on this page could not be read well enough to change them. Undo the text change to save the page.',
    )
    this.name = 'TextEditError'
    this.problem = problem
  }
}

/** What a line says after the edits. */
export const textAfter = (unit: TextUnit, edits: readonly TextEdit[] = []): string =>
  edits.find((edit) => edit.unit === unit.id)?.text ?? unit.text

/** The list with one change added, or without it when the line says again what it said at first. */
export function withEdit(edits: readonly TextEdit[] = [], unit: TextUnit, text: string): TextEdit[] {
  const rest = edits.filter((edit) => edit.unit !== unit.id)
  return text === unit.text ? rest : [...rest, { unit: unit.id, text }]
}

// --- what differs ---

/** Letters that stand on their own. In other scripts they join up, so a line is written again as a whole. */
const STANDS_ALONE =
  /^[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Common}]*$/u

const isSpace = (text: string | undefined) => text !== undefined && /^\s+$/.test(text)

/** Letters `from` up to `to` of the old line make way for `text`. */
export type Difference = { from: number; to: number; text: string }

/** The words that differ between a line and what it should say. */
export function findDifference(chars: readonly UnitChar[], next: string): Difference {
  const old = chars.map((char) => char.text)
  if (!STANDS_ALONE.test(old.join('') + next)) return { from: 0, to: old.length, text: next }
  let from = 0
  let start = 0
  while (from < old.length && old[from] && next.startsWith(old[from], start)) start += old[from++].length
  let to = old.length
  let end = next.length
  while (
    to > from &&
    old[to - 1] &&
    end - old[to - 1].length >= start &&
    next.startsWith(old[to - 1], end - old[to - 1].length)
  ) {
    end -= old[--to].length
  }
  // Half a word in another font looks wrong, so the change grows to whole words.
  const touches = (letter: string | undefined) => letter !== undefined && !isSpace(letter)
  const [removes, adds] = [from < to, start < end]
  const [growLeft, growRight] = [
    touches(removes ? old[from] : undefined) || touches(adds ? next[start] : undefined),
    touches(removes ? old[to - 1] : undefined) || touches(adds ? next[end - 1] : undefined),
  ]
  while (growLeft && from > 0 && !isSpace(old[from - 1])) start -= old[--from].length
  while (growRight && to < old.length && !isSpace(old[to])) end += old[to++].length
  return { from, to, text: next.slice(start, end) }
}

// --- fonts ---

type Letter = { code: number; width: number }
type Alphabet = Map<string, Letter>

function learn(alphabet: Alphabet, units: TextUnit[], fontId: string): void {
  for (const unit of units) {
    if (unit.run.font.id !== fontId || unit.run.op === null) continue
    for (const { text, glyph } of unit.chars) {
      const letter = text === '\u00a0' ? ' ' : text
      if (glyph && [...letter].length === 1 && glyph.code >= 0 && !alphabet.has(letter)) {
        alphabet.set(letter, { code: glyph.code, width: glyph.width })
      }
    }
  }
}

/** Fonts are cut down to the letters a document uses, so one missing here may still be on another page. */
const PAGES_SEARCHED = 40

async function alphabetOf(
  doc: PDFDocumentProxy,
  index: number,
  text: PageText,
  fontId: string,
  wanted: Set<string>,
): Promise<Alphabet> {
  const alphabet: Alphabet = new Map()
  learn(alphabet, text.units, fontId)
  const missing = () => [...wanted].some((ch) => ch !== ' ' && !alphabet.has(ch))
  for (let step = 1; missing() && step < Math.min(doc.numPages, PAGES_SEARCHED); step += 1) {
    learn(alphabet, (await pageText(doc, (index + step) % doc.numPages)).units, fontId)
  }
  return alphabet
}

const WIN_ANSI_EXTRA = '€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ'

function winAnsiCode(ch: string): number | null {
  const extra = WIN_ANSI_EXTRA.indexOf(ch)
  if (extra >= 0) return 128 + extra
  const code = ch.codePointAt(0)!
  return (code >= 32 && code < 127) || (code >= 160 && code < 256) ? code : null
}

/** Letters of a font that is in the file as a whole, not cut down to the ones in use. */
function wholeFont(lib: PdfLib, page: PDFPage, name: string, alphabet: Alphabet, wanted: Set<string>): void {
  const { PDFArray, PDFDict, PDFName, PDFNumber } = lib
  const { context } = page.doc
  const dict = page.node.normalizedEntries().Font.lookupMaybe(PDFName.of(name), PDFDict)
  const descriptor = dict?.lookupMaybe(PDFName.of('FontDescriptor'), PDFDict)
  const widths = context.lookup(dict?.get(PDFName.of('Widths')))
  const first = context.lookup(dict?.get(PDFName.of('FirstChar')))
  const base = String(context.lookup(dict?.get(PDFName.of('BaseFont'))) ?? '')
  const embedded = ['FontFile', 'FontFile2', 'FontFile3'].some((key) => descriptor?.has(PDFName.of(key)))
  if (!dict || !embedded || /^\/[A-Z]{6}\+/.test(base)) return
  if (context.lookup(dict.get(PDFName.of('Encoding'))) !== PDFName.of('WinAnsiEncoding')) return
  if (!(widths instanceof PDFArray) || !(first instanceof PDFNumber)) return
  for (const ch of wanted) {
    const code = winAnsiCode(ch)
    const place = code === null ? -1 : code - first.asNumber()
    if (alphabet.has(ch) || code === null || place < 0 || place >= widths.size()) continue
    const width = context.lookup(widths.get(place))
    if (width instanceof PDFNumber && width.asNumber() > 0) alphabet.set(ch, { code, width: width.asNumber() })
  }
}

const STANDARD = {
  sans: ['Helvetica', 'Helvetica-Bold', 'Helvetica-Oblique', 'Helvetica-BoldOblique'],
  serif: ['Times-Roman', 'Times-Bold', 'Times-Italic', 'Times-BoldItalic'],
  mono: ['Courier', 'Courier-Bold', 'Courier-Oblique', 'Courier-BoldOblique'],
} as const

/** The font every PDF reader has that looks most like this one. */
export const nearestFont = ({ family, bold, italic }: PageFont) => STANDARD[family][(bold ? 1 : 0) + (italic ? 2 : 0)]

/** New letters, ready to write: which font, the instruction, and how wide it is in text space before stretching. */
type Lettering = { font: string; show: string; width: number }

/** One letter space of a font that has none of its own, in letter sizes. */
const GAP = 0.27

function ownLettering(
  text: string,
  run: TextRun,
  op: ShowOp,
  bytesPerCode: number,
  alphabet: Alphabet,
): Lettering | null {
  if (!op.font || !STANDS_ALONE.test(text)) return null
  const items: (Uint8Array | number)[] = []
  let width = 0
  for (const ch of text.replace(/\s/g, ' ')) {
    const letter = alphabet.get(ch)
    if (letter) {
      items.push(
        Uint8Array.from({ length: bytesPerCode }, (_, i) => (letter.code >> (8 * (bytesPerCode - 1 - i))) & 255),
      )
      width += (letter.width * run.size) / 1000 + run.charSpacing
    } else if (ch === ' ') {
      items.push(-GAP * 1000)
      width += GAP * run.size
    } else return null
  }
  return { font: op.font, show: showText(items), width }
}

// --- the page ---

/** How many bytes one letter takes, or null when they do not add up to what pdf.js read. */
function bytesPerLetter(op: ShowOp, letters: number): number | null {
  const bytes = op.items.reduce<number>((sum, item) => sum + (typeof item === 'number' ? 0 : item.length), 0)
  if (!letters || bytes % letters) return null
  const size = bytes / letters
  return size === 1 || size === 2 ? size : null
}

/** What happens to each letter of one instruction: taken out, or moved along its line by some points. */
type Fate = { run: TextRun; glyphs: Map<number, PageGlyph>; cut: Set<number>; moved: Map<number, number> }

function newItems(op: ShowOp, fate: Fate, size: number): (Uint8Array | number)[] {
  const { run, cut, moved } = fate
  /** Page points along the line to the numbers a PDF moves the pen by. */
  const scale = Math.hypot(run.matrix[0], run.matrix[1]) * Math.abs(run.size * run.stretch)
  const items: (Uint8Array | number)[] = []
  let index = 0
  let shift = 0
  const shiftTo = (next: number) => {
    if (Math.abs(next - shift) > 1e-4) items.push((-(next - shift) * 1000) / scale)
    shift = next
  }
  for (const item of op.items) {
    if (typeof item === 'number') {
      items.push(item)
      continue
    }
    for (let at = 0; at < item.length; at += size) {
      const glyph = fate.glyphs.get(index)
      if (cut.has(index) && glyph) items.push((-glyph.advance * 1000) / (run.size * run.stretch))
      else {
        shiftTo(moved.get(index) ?? 0)
        items.push(item.slice(at, at + size))
      }
      index += 1
    }
  }
  // What comes after on the page starts where this left off.
  shiftTo(0)
  return items
}

/** Where a changed line lies now, measured along it, and whether it runs into what follows. */
export type NewSpan = { from: number; to: number; tight: boolean }

export type RewrittenPage = { old: PDFObject[]; spans: Map<number, NewSpan> }

/** Writes `edits` into `page`, a copy of page `index` of `doc`. */
export async function rewritePage(
  out: PDFDocument,
  page: PDFPage,
  doc: PDFDocumentProxy,
  index: number,
  edits: readonly TextEdit[],
): Promise<RewrittenPage> {
  const lib = await loadPdfLib()
  const { PDFArray, PDFDict, PDFName, PDFRawStream, PDFStream } = lib
  const text = await pageText(doc, index)

  const contents = out.context.lookup(page.node.get(PDFName.of('Contents')))
  const old: PDFObject[] = contents instanceof PDFArray ? contents.asArray() : []
  const raw = page.node.get(PDFName.of('Contents'))
  if (raw) old.push(raw)
  let bytes: Uint8Array
  let scan: ContentScan
  try {
    const parts = (contents instanceof PDFArray ? contents.asArray() : [contents]).map((part) => {
      const stream = out.context.lookup(part)
      if (stream instanceof PDFRawStream) return lib.decodePDFRawStream(stream).decode()
      return stream instanceof PDFStream ? stream.getContents() : new Uint8Array()
    })
    bytes = joinBytes(parts)
    scan = scanContent(bytes)
  } catch {
    throw new TextEditError('unreadable')
  }
  // If the two readers disagree about the page, a change could land on the wrong words.
  if (scan.shows.length !== text.ops) throw new TextEditError('unreadable')

  const runs = new Map<number, { run: TextRun; glyphs: Map<number, PageGlyph> }>()
  const everyGlyph = text.units.flatMap((unit) => unit.chars.flatMap(({ glyph }) => (glyph ? [glyph] : [])))
  for (const glyph of everyGlyph) {
    const { op } = glyph.run
    if (op === null) continue
    let known = runs.get(op)
    if (!known) runs.set(op, (known = { run: glyph.run, glyphs: new Map() }))
    known.glyphs.set(glyph.index, glyph)
  }

  const fates = new Map<number, Fate>()
  const fateOf = (op: number): Fate => {
    let fate = fates.get(op)
    if (!fate) {
      const { run, glyphs } = runs.get(op)!
      fates.set(op, (fate = { run, glyphs, cut: new Set(), moved: new Map() }))
    }
    return fate
  }
  const cutOut = (chars: UnitChar[]) => {
    for (const { glyph } of chars) if (glyph && glyph.run.op !== null) fateOf(glyph.run.op).cut.add(glyph.index)
  }

  const draws: string[] = []
  const spans = new Map<number, NewSpan>()
  const standard = new Map<string, PDFFont>()
  const fontNames = new Map<PDFFont, string>()
  const followers = new Map(text.units.flatMap((unit) => (unit.after === null ? [] : [[unit.after, unit] as const])))
  const wanted = new Map(edits.map((edit) => [edit.unit, edit.text]))

  const lettering = async (words: string, run: TextRun): Promise<Lettering> => {
    const op = scan.shows[run.op!]
    const size = bytesPerLetter(op, text.letters.get(run.op!) ?? 0)
    if (!size) throw new TextEditError('locked')
    if (op.font && STANDS_ALONE.test(words)) {
      const needed = new Set(words.replace(/\s/g, ' '))
      const alphabet = await alphabetOf(doc, index, text, run.font.id, needed)
      if (size === 1) wholeFont(lib, page, op.font, alphabet, needed)
      const own = ownLettering(words, run, op, size, alphabet)
      if (own) return own
    }
    let font: PDFFont
    const unicode = needsUnicodeFont(words)
    if (unicode) font = await embedUnicodeFont(out, words, { bold: run.font.bold })
    else {
      const name = nearestFont(run.font)
      const known = standard.get(name)
      font = known ?? (await out.embedFont(name))
      standard.set(name, font)
    }
    let name = fontNames.get(font)
    if (!name) {
      name = page.node.newFontDictionary('Edit', font.ref).asString().slice(1)
      fontNames.set(font, name)
    }
    const code = font.encodeText(words)
    // The library moves pairs such as "Ye" closer together when it measures, but they are not drawn that way.
    const letters = unicode ? [words] : [...words]
    const measured = letters.reduce((sum, part) => sum + font.widthOfTextAtSize(part, Math.abs(run.size)), 0)
    const count = code.asBytes().length / (unicode ? 2 : 1)
    return { font: name, show: `${code} Tj`, width: measured * Math.sign(run.size) + run.charSpacing * count }
  }

  /** Rewrites one unit that starts `shift` points further along. Gives back how far what follows has to move. */
  const rewrite = async (unit: TextUnit, shift: number): Promise<number> => {
    const next = wanted.get(unit.id)
    const move = (chars: UnitChar[], by: number) => {
      if (Math.abs(by) < 1e-4) return
      for (const { glyph } of chars) if (glyph && glyph.run.op !== null) fateOf(glyph.run.op).moved.set(glyph.index, by)
    }
    if (next === undefined || next === unit.text) {
      move(unit.chars, shift)
      if (shift) spans.set(unit.id, { from: unit.from + shift, to: unit.to + shift, tight: false })
      return shift
    }
    if (!unit.editable) throw new TextEditError('locked')

    const change = findDifference(unit.chars, next)
    const { from, to } = change
    // Fake bold and shadows draw the same words twice, almost on top of each other.
    const twins = text.units.filter(
      (other) =>
        other !== unit &&
        other.text === unit.text &&
        Math.abs(other.from - unit.from) < unit.em * 0.2 &&
        Math.abs(other.line - unit.line) < unit.em * 0.2,
    )
    for (const twin of [unit, ...twins]) cutOut(twin.chars.slice(from, to))

    /** Where letter `i` starts, or for a space that is only a gap, where the letter before it ends. */
    const spot = (i: number): number => {
      const here = unit.chars[i]?.glyph
      if (here) return glyphSpan(unit, here)[0]
      const before = unit.chars.slice(0, i).findLast((char) => char.glyph)?.glyph
      return before ? glyphSpan(unit, before)[1] : unit.from
    }
    const start = spot(from)
    const before = (to < unit.chars.length ? spot(to) : unit.to) - start
    let after = 0
    if (change.text) {
      const { run } = unit.chars.slice(from).find((char) => char.glyph)?.glyph ?? unit.chars[0].glyph!
      const made = await lettering(change.text, run)
      const [a, b, c, d] = run.matrix
      after = Math.abs(made.width * run.stretch) * Math.hypot(a, b)
      const u = start + shift
      const { direction: way } = unit
      const position = [u * way.x - unit.line * way.y, u * way.y + unit.line * way.x]
      draws.push(
        [
          'q',
          run.opacity < 1 ? `/${opacityState(out, page, run.opacity)} gs` : '',
          'BT',
          `${colourOf(run.colour)} rg ${run.mode} Tr 0 Ts 0 Tw`,
          run.mode ? `${colourOf(run.outline.colour)} RG ${pdfNumber(run.outline.width)} w` : '',
          `${pdfNumber(run.charSpacing)} Tc ${pdfNumber(run.stretch * 100)} Tz`,
          `/${made.font} ${pdfNumber(run.size)} Tf`,
          `${[a, b, c, d, ...position].map(pdfNumber).join(' ')} Tm`,
          made.show,
          'ET Q',
        ]
          .filter(Boolean)
          .join('\n'),
      )
    }
    const grown = after - before
    move(unit.chars.slice(0, from), shift)
    move(unit.chars.slice(to), shift + grown)
    spans.set(unit.id, { from: unit.from + shift, to: unit.to + shift + grown, tight: false })
    return shift + grown
  }

  for (const unit of text.units) {
    if (unit.after !== null) continue
    let shift = 0
    let last: TextUnit | undefined
    for (let part: TextUnit | undefined = unit; part; part = followers.get(part.id)) {
      shift = await rewrite(part, shift)
      last = part
    }
    if (shift > 0 && last) markTight(text.units, last, shift, spans)
  }

  const rewrites = new Map<number, (Uint8Array | number)[]>()
  for (const [op, fate] of fates) {
    const size = bytesPerLetter(scan.shows[op], text.letters.get(op) ?? 0)
    if (!size) throw new TextEditError('locked')
    rewrites.set(op, newItems(scan.shows[op], fate, size))
  }

  const properties = page.node.Resources()?.lookupMaybe(PDFName.of('Properties'), PDFDict)
  const hasWording = (props: string) => {
    if (!props.startsWith('/')) return /\/(?:ActualText|Alt|E)\b/.test(props)
    return properties?.lookupMaybe(PDFName.of(props.slice(1)), PDFDict)?.has(PDFName.of('ActualText')) ?? false
  }
  const patched = rewriteContent(bytes, scan, rewrites, hasWording)
  const opening = 'q\n'.repeat(1 + scan.deficit)
  const closing = 'Q\n'.repeat(Math.max(0, 1 + scan.deficit + scan.open))
  const encoder = new TextEncoder()
  const whole = joinBytes([encoder.encode(opening), patched, encoder.encode(closing + draws.join('\n'))])
  page.node.set(PDFName.of('Contents'), out.context.obj([out.context.register(out.context.flateStream(whole))]))
  // A saved preview, or a second copy of the page some drawing programs keep, would still show the old words.
  for (const key of ['Thumb', 'PieceInfo']) page.node.delete(PDFName.of(key))
  return { old, spans }
}

function joinBytes(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length + 1, 0))
  let at = 0
  for (const part of parts) {
    out.set(part, at)
    at += part.length
    out[at++] = 10
  }
  return out
}

function colourOf(hex: string | null): string {
  const value = parseInt((hex ?? '#000000').slice(1), 16) || 0
  return [16, 8, 0].map((bits) => pdfNumber(((value >> bits) & 255) / 255)).join(' ')
}

function opacityState(out: PDFDocument, page: PDFPage, opacity: number): string {
  const state = out.context.obj({ Type: 'ExtGState', ca: opacity, CA: opacity })
  return page.node.newExtGState('Edit', state).asString().slice(1)
}

/** Notes when a line that grew now runs into the next words beside it. */
function markTight(units: TextUnit[], last: TextUnit, shift: number, spans: Map<number, NewSpan>): void {
  const span = spans.get(last.id)
  if (!span) return
  const hit = units.some(
    (other) =>
      other.id !== last.id &&
      Math.abs(other.line - last.line) < last.em * 0.5 &&
      Math.abs(other.direction.x - last.direction.x) < 0.01 &&
      other.from >= last.to - last.em * 0.1 &&
      other.from < last.to + shift,
  )
  if (hit) span.tight = true
}

// --- the whole file ---

/** Pages with changed words, each made once however often it appears, as a file of their own to draw from. */
export type EditedPages = {
  bytes: Uint8Array
  /** Page number in that file, by the list of changes it was made with. */
  index: Map<readonly TextEdit[], number>
  spans: Map<readonly TextEdit[], Map<number, NewSpan>>
}

/**
 * Null when no page has changed words. A change that cannot be made throws,
 * or is left out and passed to `onProblem` when that is given.
 */
export async function buildEditedPages(
  source: Uint8Array,
  doc: PDFDocumentProxy,
  pages: readonly PageState[],
  onProblem?: (edits: readonly TextEdit[], error: TextEditError) => void,
): Promise<EditedPages | null> {
  const wanted = new Map<readonly TextEdit[], PageState>()
  for (const page of pages) if (page.edits?.length) wanted.set(page.edits, { ...page, rotation: 0, annotations: [] })
  const { exportPdf } = await import('./pdfEdit')
  while (wanted.size) {
    const spans = new Map<readonly TextEdit[], Map<number, NewSpan>>()
    let current: readonly TextEdit[] = []
    try {
      const bytes = await exportPdf(source, [...wanted.values()], undefined, async (out, page, state) => {
        current = state.edits!
        const made = await rewritePage(out, page, doc, state.sourceIndex, current)
        spans.set(current, made.spans)
        return made.old
      })
      return { bytes, index: new Map([...wanted.keys()].map((edits, i) => [edits, i])), spans }
    } catch (err) {
      if (!onProblem || !(err instanceof TextEditError)) throw err
      onProblem(current, err)
      wanted.delete(current)
    }
  }
  return null
}

// --- find and replace ---

export type ReplaceOptions = { matchCase: boolean; wholeWords: boolean }

export function wordPattern(words: string, { matchCase, wholeWords }: ReplaceOptions): RegExp | null {
  const parts = words.trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return null
  const body = parts.map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+')
  const edge = '[\\p{L}\\p{M}\\p{N}_]'
  return new RegExp(wholeWords ? `(?<!${edge})${body}(?!${edge})` : body, matchCase ? 'gu' : 'giu')
}

/** Replaces words on one page. `left` counts matches in text that cannot be changed. */
export function replaceOnPage(
  units: readonly TextUnit[],
  edits: readonly TextEdit[] | undefined,
  pattern: RegExp,
  replacement: string,
): { edits: TextEdit[]; count: number; left: number } {
  let next = [...(edits ?? [])]
  let count = 0
  let left = 0
  for (const unit of units) {
    const now = textAfter(unit, edits)
    const hits = [...now.matchAll(pattern)].length
    if (!hits) continue
    if (!unit.editable) {
      left += hits
      continue
    }
    next = withEdit(
      next,
      unit,
      now.replace(pattern, () => replacement),
    )
    count += hits
  }
  return { edits: next, count, left }
}
