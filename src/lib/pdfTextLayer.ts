/**
 * An invisible text layer for pages that are pictures.
 *
 * When a page is drawn as an image, its words can no longer be selected,
 * searched or read aloud. This writes the same words over the picture with a
 * font whose letters paint nothing, in any script. The font needs no font
 * file: every distinct character gets a code, an empty shape, and
 * an entry in the table PDF readers use to turn codes back into text.
 */
import {
  PDFHexString,
  PDFName,
  beginText,
  endText,
  popGraphicsState,
  pushGraphicsState,
  setCharacterSqueeze,
  setFontAndSize,
  setTextMatrix,
  showText,
  type PDFDocument,
  type PDFPage,
  type PDFRef,
} from '@cantoo/pdf-lib'

/** One word, in PDF points measured from the top left of the page. */
export type LayerWord = {
  text: string
  x: number
  y: number
  width: number
  height: number
  /** Whether a space follows the word. */
  space?: boolean
}

export type TextLayer = {
  draw: (page: PDFPage, words: LayerWord[]) => void
  /** Writes the fonts. Call once, after the last page and before saving. */
  finish: () => void
}

/**
 * One font holds the codes 32 to 255. Past that, another font is started. Code
 * 32 is always the space, because some readers treat it as one whatever the
 * font says.
 */
const FIRST_CODE = 32
const CODES_PER_FONT = 256 - FIRST_CODE
/** Every empty letter is half an em wide, then squeezed so the word covers its picture. */
const GLYPH_WIDTH = 500

const RTL = /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}]/u
/** Accents, vowel signs above or below, joiners: they sit on the letter before them and take no room. */
const NO_WIDTH = /^[\p{Mn}\p{Cf}]$/u

type Segmenter = { segment: (text: string) => Iterable<{ segment: string }> }

function makeSegmenter(): Segmenter | null {
  const Ctor = (Intl as unknown as { Segmenter?: new (locale?: string, options?: object) => Segmenter }).Segmenter
  return Ctor ? new Ctor(undefined, { granularity: 'grapheme' }) : null
}

const segmenter = makeSegmenter()

/** Splits text into what a reader sees as single letters, so "क्षि" stays whole. */
export function clusters(text: string): string[] {
  return segmenter ? [...segmenter.segment(text)].map((part) => part.segment) : [...text]
}

/**
 * The characters of a word in the order they sit on the page, left to right.
 * PDF readers expect right-to-left words that way round and turn them back
 * when copying. Marks stay behind the letter they belong to.
 */
export function visualOrder(text: string): string[] {
  return RTL.test(text)
    ? clusters(text)
        .reverse()
        .flatMap((part) => [...part])
    : [...text]
}

/** Words of one line from left to right, which is also how a line with Arabic or Hebrew is stored. */
export function byLine(words: LayerWord[]): LayerWord[][] {
  const lines: LayerWord[][] = []
  for (const word of words) {
    const line = lines[lines.length - 1]
    if (line && Math.abs(line[0].y - word.y) < word.height / 2) line.push(word)
    else lines.push([word])
  }
  return lines.map((line) => (line.some((word) => RTL.test(word.text)) ? line.sort((a, b) => a.x - b.x) : line))
}

function utf16Hex(text: string): string {
  let out = ''
  for (let i = 0; i < text.length; i += 1) out += text.charCodeAt(i).toString(16).padStart(4, '0')
  return out.toUpperCase()
}

const byteHex = (code: number) => code.toString(16).padStart(2, '0').toUpperCase()

function toUnicodeMap(entries: string[]): string {
  const lines = entries.map((text, i) => `<${byteHex(FIRST_CODE + i)}> <${utf16Hex(text)}>`)
  const groups: string[] = []
  // A CMap section holds at most 100 entries.
  for (let i = 0; i < lines.length; i += 100) {
    const part = lines.slice(i, i + 100)
    groups.push(`${part.length} beginbfchar\n${part.join('\n')}\nendbfchar`)
  }
  return [
    '/CIDInit /ProcSet findresource begin',
    '12 dict begin',
    'begincmap',
    '/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def',
    '/CMapName /Adobe-Identity-UCS def',
    '/CMapType 2 def',
    '1 begincodespacerange\n<00> <FF>\nendcodespacerange',
    ...groups,
    'endcmap',
    'CMapName currentdict /CMap defineresource pop',
    'end',
    'end',
  ].join('\n')
}

export function createTextLayer(pdf: PDFDocument): TextLayer {
  const { context } = pdf
  const codes = new Map<string, { font: number; code: number }>()
  const fonts: { ref: PDFRef; entries: string[] }[] = []

  const codeFor = (ch: string, inFont: number) => {
    if (ch === ' ' && inFont >= 0) return { font: inFont, code: FIRST_CODE }
    const known = codes.get(ch)
    if (known) return known
    let font = fonts.length - 1
    if (font < 0 || fonts[font].entries.length >= CODES_PER_FONT) {
      fonts.push({ ref: context.nextRef(), entries: [' '] })
      font = fonts.length - 1
    }
    const made = { font, code: FIRST_CODE - 1 + fonts[font].entries.push(ch) }
    codes.set(ch, made)
    return made
  }

  const draw = (page: PDFPage, words: LayerWord[]) => {
    const names = new Map<number, PDFName>()
    const nameOf = (font: number) => {
      let name = names.get(font)
      if (!name) {
        name = page.node.newFontDictionary('Txt', fonts[font].ref)
        names.set(font, name)
      }
      return name
    }
    const pageHeight = page.getHeight()

    const write = (text: string, x: number, baseline: number, width: number, size: number) => {
      const chars = visualOrder(text)
      const wide = chars.filter((ch) => !NO_WIDTH.test(ch)).length
      if (!wide || width <= 0) return
      const squeeze = (width / ((wide * GLYPH_WIDTH * size) / 1000)) * 100
      const ops = [setCharacterSqueeze(squeeze), setTextMatrix(1, 0, 0, 1, x, baseline)]
      let current = -1
      let hex = ''
      const flush = () => {
        if (hex) ops.push(showText(PDFHexString.of(hex)))
        hex = ''
      }
      for (const ch of chars) {
        const { font, code } = codeFor(ch, current)
        if (font !== current) {
          flush()
          ops.push(setFontAndSize(nameOf(font), size))
          current = font
        }
        hex += byteHex(code)
      }
      flush()
      page.pushOperators(...ops)
    }

    page.pushOperators(pushGraphicsState(), beginText())
    for (const line of byLine(words)) {
      line.forEach((word, i) => {
        const size = word.height
        if (size <= 0) return
        const baseline = pageHeight - word.y - size * 0.8
        const right = word.x + word.width
        write(word.text, word.x, baseline, word.width, size)
        const next = line[i + 1]
        if (next && next.x - right > size * 0.08) write(' ', right, baseline, next.x - right, size)
        else if (!next && word.space) write(' ', right, baseline, size * 0.25, size)
      })
    }
    page.pushOperators(endText(), popGraphicsState())
  }

  const finish = () => {
    // "d1" declares the width and box of a letter; nothing after it means nothing is painted.
    const empty = context.register(context.stream(`${GLYPH_WIDTH} 0 0 -200 ${GLYPH_WIDTH} 800 d1`))
    // Optional by the standard, but Preview and Safari find no text without it.
    const descriptor = context.register(
      context.obj({
        Type: 'FontDescriptor',
        FontName: 'TextLayer',
        Flags: 4,
        FontBBox: [0, -200, GLYPH_WIDTH, 800],
        ItalicAngle: 0,
        Ascent: 800,
        Descent: -200,
        CapHeight: 700,
        StemV: 80,
      }),
    )
    for (const { ref, entries } of fonts) {
      const glyphs = entries.map((_, i) => `g${i + 1}`)
      const procs = context.obj({})
      for (const glyph of glyphs) procs.set(PDFName.of(glyph), empty)
      context.assign(
        ref,
        context.obj({
          Type: 'Font',
          Subtype: 'Type3',
          Name: 'TextLayer',
          FontBBox: [0, -200, GLYPH_WIDTH, 800],
          FontMatrix: [0.001, 0, 0, 0.001, 0, 0],
          Resources: {},
          CharProcs: procs,
          FontDescriptor: descriptor,
          Encoding: context.obj({
            Type: 'Encoding',
            Differences: [FIRST_CODE, ...glyphs.map((glyph) => PDFName.of(glyph))],
          }),
          FirstChar: FIRST_CODE,
          LastChar: FIRST_CODE + entries.length - 1,
          Widths: entries.map((ch) => (NO_WIDTH.test(ch) ? 0 : GLYPH_WIDTH)),
          ToUnicode: context.register(context.flateStream(toUnicodeMap(entries))),
        }),
      )
    }
  }

  return { draw, finish }
}
