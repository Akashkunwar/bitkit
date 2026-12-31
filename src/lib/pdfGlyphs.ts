/**
 * Every letter on a PDF page with the exact place it is drawn at.
 *
 * pdf.js can list the words of a page, but only says where a whole piece of
 * text starts and ends. Guessing the letters in between is not good enough to
 * black out a card number or to change one word, so this follows the page's
 * own drawing instructions and adds up the width of every letter.
 */
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist'
import type { Point } from './pdfEdit'
import { pdfOpenedWith } from './pdfJs'

type Matrix = [number, number, number, number, number, number]

export type PageFont = {
  id: string
  name: string
  bold: boolean
  italic: boolean
  family: 'serif' | 'sans' | 'mono'
  /** Letters drawn as little pictures, or from top to bottom. Their text can be found but not changed. */
  special: boolean
  /** Room above and below the line, in letter sizes. */
  ascent: number
  descent: number
}

/** What one instruction shows, with the settings in force. */
export type TextRun = {
  /** Its number among the page's own text instructions. Null inside a drawing or a form field. */
  op: number | null
  font: PageFont
  size: number
  colour: string | null
  opacity: number
  charSpacing: number
  /** Horizontal scale, 1 for normal. */
  stretch: number
  /** From text space to the page, without the pen position. */
  matrix: Matrix
  /** 0 fills the letters, 1 draws their outline, 2 does both, as programs do to fake a bold font. */
  mode: number
  outline: { colour: string | null; width: number }
  visible: boolean
}

export type PageGlyph = {
  run: TextRun
  /** Its number among the letters of the instruction. */
  index: number
  text: string
  code: number
  /** Letter width in thousandths of the size, as the font gives it. */
  width: number
  /** How far the pen moves, in text space. */
  advance: number
  start: Point
  end: Point
}

/** `glyph` is null for a space that is only a gap on the page. */
export type UnitChar = { text: string; glyph: PageGlyph | null }

/** A stretch of text in one style on one line: what the editor changes as a whole. */
export type TextUnit = {
  id: number
  chars: UnitChar[]
  text: string
  run: TextRun
  /** Letter height on the page, in points. */
  em: number
  /** Which way the line runs. */
  direction: Point
  /** Where it starts and ends along the line, and where the line is. */
  from: number
  to: number
  line: number
  /** Comes straight after the unit with this id on the same line. */
  after: number | null
  editable: boolean
}

export type PageText = {
  units: TextUnit[]
  /** How many text instructions the page itself has. */
  ops: number
  /** How many letters each of them shows, by its number. */
  letters: Map<number, number>
  /** Letters the file gives no reading for. A search cannot see them, so whoever hides words has to know. */
  unread: UnreadLetter[]
}

/** The place of a letter, measured like a `TextUnit`. */
export type UnreadLetter = Pick<TextUnit, 'em' | 'direction' | 'from' | 'to' | 'line'>

const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0]

/** `a` first, then `b`. */
const multiply = (a: ArrayLike<number>, b: ArrayLike<number>): Matrix => [
  a[0] * b[0] + a[1] * b[2],
  a[0] * b[1] + a[1] * b[3],
  a[2] * b[0] + a[3] * b[2],
  a[2] * b[1] + a[3] * b[3],
  a[4] * b[0] + a[5] * b[2] + b[4],
  a[4] * b[1] + a[5] * b[3] + b[5],
]

const apply = (m: Matrix, x: number, y: number): Point => ({
  x: x * m[0] + y * m[2] + m[4],
  y: x * m[1] + y * m[3] + m[5],
})

const RTL = /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}]/u
const LIGATURES = /[\ufb00-\ufb06]/g

const cleanLetter = (text: unknown) =>
  (typeof text === 'string' ? text : '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f\u00ad]/g, '')
    .replace(LIGATURES, (sign) => sign.normalize('NFKC'))

type RawFont = {
  name?: string
  bold?: boolean
  black?: boolean
  italic?: boolean
  fallbackName?: string
  isType3Font?: boolean
  vertical?: boolean
  ascent?: number
  descent?: number
  fontMatrix?: number[]
  defaultVMetrics?: number[]
}

type RawGlyph = { unicode?: string; originalCharCode?: number; width?: number; isSpace?: boolean; vmetric?: number[] }

const within = (value: number | undefined, low: number, high: number, standard: number) =>
  value && Number.isFinite(value) ? Math.min(high, Math.max(low, Math.abs(value))) : standard

function describeFont(id: string, raw: RawFont | null): PageFont {
  const name = (raw?.name ?? '').replace(/^[A-Z]{6}\+/, '')
  const mono = raw?.fallbackName === 'monospace' || /courier|mono|consol|menlo/i.test(name)
  const serif =
    raw?.fallbackName === 'serif' ||
    /times|georgia|garamond|cambria|palatino|bookman|minion|serif(?!.*sans)|roman|CMR|SFRM/i.test(name)
  return {
    id,
    name,
    bold: Boolean(raw?.bold || raw?.black) || /bold|black|heavy|semibold|demi/i.test(name),
    italic: Boolean(raw?.italic) || /italic|oblique/i.test(name),
    family: mono ? 'mono' : serif && !/sans/i.test(name) ? 'serif' : 'sans',
    special: Boolean(raw?.isType3Font || raw?.vertical),
    ascent: within(raw?.ascent, 0.75, 1, 0.9),
    descent: within(raw?.descent, 0.2, 0.32, 0.25),
  }
}

function fontOf(page: PDFPageProxy, id: string): Promise<RawFont | null> {
  return new Promise((resolve) => {
    // Fonts arrive a moment after the instructions that use them.
    const objects = page.commonObjs as { get: (id: string, use: (font: RawFont | null) => void) => void }
    objects.get(id, resolve)
  })
}

type State = {
  ctm: Matrix
  text: Matrix
  x: number
  y: number
  lineX: number
  lineY: number
  leading: number
  rise: number
  font: string
  size: number
  charSpacing: number
  wordSpacing: number
  stretch: number
  mode: number
  colour: string | null
  opacity: number
  outlineColour: string | null
  outlineWidth: number
}

const START: State = {
  ctm: IDENTITY,
  text: IDENTITY,
  x: 0,
  y: 0,
  lineX: 0,
  lineY: 0,
  leading: 0,
  rise: 0,
  font: '',
  size: 0,
  charSpacing: 0,
  wordSpacing: 0,
  stretch: 1,
  mode: 0,
  colour: '#000000',
  opacity: 1,
  outlineColour: '#000000',
  outlineWidth: 1,
}

/** Reads the letters of one page. Form fields and comments are included, since they show words too. */
export async function readPageText(doc: PDFDocumentProxy, page: PDFPageProxy): Promise<PageText> {
  const ops = pdfOpenedWith(doc)?.pdfjs.OPS
  if (!ops) return { units: [], ops: 0, letters: new Map(), unread: [] }
  const { fnArray, argsArray } = await page.getOperatorList()
  const names = new Map(Object.entries(ops).map(([name, id]) => [id, name]))
  const ids = new Set<string>()
  fnArray.forEach((fn: number, i: number) => {
    if (fn === ops.setFont) ids.add(String(argsArray[i][0]))
  })
  const raws = new Map(await Promise.all([...ids].map(async (id) => [id, await fontOf(page, id)] as const)))
  const fonts = new Map([...raws].map(([id, raw]) => [id, describeFont(id, raw)]))

  let state: State = { ...START }
  const stack: State[] = []
  let nested = 0
  let count = 0
  const letters = new Map<number, number>()
  const glyphs: PageGlyph[] = []

  const nextLine = (x: number, y: number) => {
    state.x = state.lineX += x
    state.y = state.lineY += y
  }

  const show = (list: (RawGlyph | number)[]) => {
    const op = nested ? null : count++
    const font = fonts.get(state.font)
    const raw = raws.get(state.font)
    if (!font) return
    const { size, stretch } = state
    const run: TextRun = {
      op,
      font,
      size,
      colour: state.colour,
      opacity: state.opacity,
      charSpacing: state.charSpacing,
      stretch,
      matrix: multiply(state.text, state.ctm),
      mode: state.mode,
      outline: {
        colour: state.outlineColour,
        width: state.outlineWidth * Math.sqrt(Math.abs(state.ctm[0] * state.ctm[3] - state.ctm[1] * state.ctm[2])),
      },
      // 3 and 7 show nothing: the hidden words over a scan.
      visible: state.mode % 4 !== 3,
    }
    const widthUnit = raw?.fontMatrix?.[0] || 0.001
    let index = 0
    for (const item of list) {
      if (typeof item === 'number') {
        const moved = (-item * size) / 1000
        if (raw?.vertical) state.y += moved
        else state.x += moved * stretch
        continue
      }
      const spacing = state.charSpacing + (item.isSpace ? state.wordSpacing : 0)
      const start = apply(run.matrix, state.x, state.y + state.rise)
      const width = item.width ?? 0
      let advance: number
      if (raw?.vertical) {
        const metric = item.vmetric ?? raw.defaultVMetrics
        advance = (metric ? metric[0] : -1000) * widthUnit * size - spacing
        state.y += advance
      } else {
        advance = (width * widthUnit * size + spacing) * stretch
        state.x += advance
      }
      glyphs.push({
        run,
        index: index++,
        text: cleanLetter(item.unicode),
        code: item.originalCharCode ?? -1,
        width: width * widthUnit * 1000,
        advance,
        start,
        end: apply(run.matrix, state.x, state.y + state.rise),
      })
    }
    if (op !== null) letters.set(op, index)
  }

  const save = () => stack.push({ ...state })
  const restore = () => {
    state = stack.pop() ?? state
  }

  for (let i = 0; i < fnArray.length; i += 1) {
    const args = argsArray[i] ?? []
    switch (names.get(fnArray[i])) {
      case 'save':
      case 'beginGroup':
        save()
        break
      case 'restore':
      case 'endGroup':
        restore()
        break
      case 'transform':
        state.ctm = multiply(args, state.ctm)
        break
      case 'paintFormXObjectBegin':
        save()
        nested += 1
        if (args[0]) state.ctm = multiply(args[0], state.ctm)
        break
      case 'paintFormXObjectEnd':
        nested -= 1
        restore()
        break
      case 'beginAnnotation':
        save()
        nested += 1
        state = { ...START }
        if (args[2]) state.ctm = multiply(args[2], state.ctm)
        if (args[3]) state.ctm = multiply(args[3], state.ctm)
        break
      case 'endAnnotation':
        nested -= 1
        restore()
        break
      case 'beginText':
        state.text = IDENTITY
        state.x = state.y = state.lineX = state.lineY = 0
        break
      case 'setCharSpacing':
        state.charSpacing = args[0]
        break
      case 'setWordSpacing':
        state.wordSpacing = args[0]
        break
      case 'setHScale':
        state.stretch = args[0] / 100
        break
      case 'setLeading':
        state.leading = args[0]
        break
      case 'setFont':
        state.font = String(args[0])
        state.size = args[1]
        break
      case 'setTextRenderingMode':
        state.mode = args[0]
        break
      case 'setTextRise':
        state.rise = args[0]
        break
      case 'moveText':
        nextLine(args[0], args[1])
        break
      case 'setLeadingMoveText':
        state.leading = -args[1]
        nextLine(args[0], args[1])
        break
      case 'setTextMatrix': {
        const matrix = args.length === 1 ? args[0] : args
        state.text = [matrix[0], matrix[1], matrix[2], matrix[3], matrix[4], matrix[5]]
        state.x = state.y = state.lineX = state.lineY = 0
        break
      }
      case 'nextLine':
        nextLine(0, -state.leading)
        break
      case 'setFillRGBColor':
        state.colour = typeof args[0] === 'string' ? args[0] : null
        break
      case 'setStrokeRGBColor':
        state.outlineColour = typeof args[0] === 'string' ? args[0] : null
        break
      case 'setStrokeColorN':
      case 'setStrokeTransparent':
        state.outlineColour = null
        break
      case 'setLineWidth':
        state.outlineWidth = args[0]
        break
      case 'setFillColorN':
      case 'setFillTransparent':
        state.colour = null
        break
      case 'setGState':
        for (const [key, value] of args[0] ?? []) {
          if (key === 'ca') state.opacity = value
          if (key === 'LW') state.outlineWidth = value
          if (key === 'Font') [state.font, state.size] = [String(value[0]), value[1]]
        }
        break
      case 'showText':
        show(args[0])
        break
    }
  }
  return { units: groupLetters(glyphs), ops: count, letters, unread: unreadLetters(glyphs) }
}

type Placed = { glyph: PageGlyph; em: number; direction: Point; from: number; to: number; line: number }

function place(glyph: PageGlyph): Placed | null {
  const { run } = glyph
  const em = Math.hypot(run.matrix[2], run.matrix[3]) * Math.abs(run.size)
  if (!(em > 0.01) || ![glyph.start.x, glyph.start.y, glyph.end.x, glyph.end.y].every(Number.isFinite)) return null
  const sign = Math.sign(run.size * run.stretch) || 1
  // Rounded, so letters of one line count as running the same way.
  const angle = Math.atan2(run.matrix[1] * sign, run.matrix[0] * sign)
  const even = Math.abs(angle) < 0.003 ? 0 : angle
  const direction = { x: Math.cos(even), y: Math.sin(even) }
  const along = (p: Point) => p.x * direction.x + p.y * direction.y
  const [from, to] = [along(glyph.start), along(glyph.end)].sort((a, b) => a - b)
  return { glyph, em, direction, from, to, line: glyph.start.y * direction.x - glyph.start.x * direction.y }
}

function unreadLetters(glyphs: PageGlyph[]): UnreadLetter[] {
  return glyphs.flatMap((glyph) => {
    const placed = glyph.text || !glyph.run.visible ? null : place(glyph)
    if (!placed || placed.to - placed.from < placed.em * 0.05) return []
    const { em, direction, from, to, line } = placed
    return [{ em, direction, from, to, line }]
  })
}

const sameWay = (a: Point, b: Point) => Math.abs(a.x - b.x) < 0.01 && Math.abs(a.y - b.y) < 0.01
/** A gap this wide, in letter sizes, reads as a space, and past the second number as a new column. */
const SPACE_GAP = 0.17
const COLUMN_GAP = 0.75

function sameStyle(a: PageGlyph, b: PageGlyph): boolean {
  if (a.run === b.run) return true
  const [x, y] = [a.run, b.run]
  return (
    x.font.id === y.font.id &&
    x.colour === y.colour &&
    x.opacity === y.opacity &&
    x.mode === y.mode &&
    (!x.mode || (x.outline.colour === y.outline.colour && x.outline.width === y.outline.width)) &&
    (x.op === null) === (y.op === null)
  )
}

function groupLetters(glyphs: PageGlyph[]): TextUnit[] {
  const groups: Placed[][] = []
  for (const glyph of glyphs) {
    const placed = place(glyph)
    if (!placed) continue
    const group = groups[groups.length - 1]
    const before = group?.[group.length - 1]
    const gap = before ? placed.from - before.to : 0
    if (
      before &&
      sameStyle(before.glyph, glyph) &&
      Math.abs(before.em - placed.em) < 0.05 * placed.em &&
      sameWay(before.direction, placed.direction) &&
      Math.abs(before.line - placed.line) < 0.08 * placed.em &&
      gap > -0.35 * placed.em &&
      gap < COLUMN_GAP * placed.em
    ) {
      group.push(placed)
    } else groups.push([placed])
  }

  const units: TextUnit[] = []
  for (const group of groups) {
    const chars: UnitChar[] = []
    group.forEach((placed, i) => {
      const gap = i ? placed.from - group[i - 1].to : 0
      const last = chars[chars.length - 1]
      if (gap > SPACE_GAP * placed.em && last && !/\s$/.test(last.text) && !/^\s/.test(placed.glyph.text)) {
        chars.push({ text: ' ', glyph: null })
      }
      chars.push({ text: placed.glyph.text, glyph: placed.glyph })
    })
    // Spaces around the words are of no use to anyone, and boxes would stick out.
    while (chars.length && !chars[0].text.trim()) chars.shift()
    while (chars.length && !chars[chars.length - 1].text.trim()) chars.pop()
    const drawn = chars.flatMap(({ glyph }) => (glyph ? [glyph] : []))
    if (!drawn.length) continue
    const { run } = drawn[0]
    const [first, last] = [place(drawn[0])!, place(drawn[drawn.length - 1])!]
    const text = chars.map((char) => char.text).join('')
    units.push({
      id: units.length,
      chars,
      text,
      run,
      em: first.em,
      direction: first.direction,
      from: first.from,
      to: last.to,
      line: first.line,
      after: null,
      editable:
        run.op !== null &&
        run.mode < 3 &&
        run.colour !== null &&
        (!run.mode || run.outline.colour !== null) &&
        !run.font.special &&
        !RTL.test(text),
    })
  }
  chain(units)
  return units
}

/** Finds which unit follows which on a line, such as a bold word in the middle of a sentence. */
function chain(units: TextUnit[]): void {
  const sorted = [...units].sort((a, b) => a.line - b.line || a.from - b.from)
  const taken = new Set<number>()
  for (const unit of units) {
    // Lines are close together in the sorted list, so only the neighbours need a look.
    let best: TextUnit | null = null
    const at = lowerBound(sorted, unit.line - unit.em * 0.35)
    for (let i = at; i < sorted.length && sorted[i].line <= unit.line + unit.em * 0.35; i += 1) {
      const other = sorted[i]
      if (other === unit || taken.has(other.id) || !sameWay(other.direction, unit.direction)) continue
      const gap = unit.from - other.to
      const em = Math.max(unit.em, other.em)
      if (gap > -0.2 * em && gap < COLUMN_GAP * em && other.from < unit.from && (!best || other.to > best.to))
        best = other
    }
    if (best) {
      unit.after = best.id
      taken.add(best.id)
    }
  }
}

function lowerBound(sorted: TextUnit[], line: number): number {
  let [low, high] = [0, sorted.length]
  while (low < high) {
    const middle = (low + high) >> 1
    if (sorted[middle].line < line) low = middle + 1
    else high = middle
  }
  return low
}

/** The four corners, on the page, of part of a line. `from` and `to` are measured along it. */
export function lineCorners(unit: TextUnit, from = unit.from, to = unit.to): Point[] {
  const { direction: d, line, em } = unit
  const at = (u: number, v: number) => ({ x: u * d.x - v * d.y, y: u * d.y + v * d.x })
  const top = line + unit.run.font.ascent * em
  const bottom = line - unit.run.font.descent * em
  return [at(from, bottom), at(to, bottom), at(to, top), at(from, top)]
}

/** Where a letter starts and ends along its line. */
export function glyphSpan(unit: TextUnit, glyph: PageGlyph): [number, number] {
  const along = (p: Point) => p.x * unit.direction.x + p.y * unit.direction.y
  const [a, b] = [along(glyph.start), along(glyph.end)]
  return a < b ? [a, b] : [b, a]
}

const read = new WeakMap<PDFDocumentProxy, Map<number, Promise<PageText>>>()
/** Every letter is an object, so a long document would fill the memory of a phone. */
const PAGES_KEPT = 24

/** The letters of page `index`. The pages used last are kept while the document is open. */
export function pageText(doc: PDFDocumentProxy, index: number): Promise<PageText> {
  let pages = read.get(doc)
  if (!pages) read.set(doc, (pages = new Map()))
  const known = pages.get(index)
  const found = known ?? doc.getPage(index + 1).then((page) => readPageText(doc, page))
  // Written again, so the oldest is always first.
  pages.delete(index)
  pages.set(index, found)
  if (!known) found.catch(() => pages.delete(index))
  if (pages.size > PAGES_KEPT) pages.delete(pages.keys().next().value!)
  return found
}
