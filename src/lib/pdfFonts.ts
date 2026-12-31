/**
 * Text in any script for PDFs.
 *
 * The fonts built into every PDF reader know Latin letters only. Everything
 * else needs a font inside the file, and most scripts also need shaping, which
 * pdf-lib does not do. `embedTextFont` gives back an ordinary pdf-lib font that
 * does both, so `page.drawText`, `font.widthOfTextAtSize` and form fields work
 * as they always did, and the text can be selected, copied and searched.
 *
 *     const font = await embedTextFont(pdf, [title, name, address])
 *     page.drawText(name, { font, size: 12, x: 40, y: 700 })
 *
 * Give it every string the font will draw: that is how it knows which font
 * files to fetch. Plain Latin text still uses Helvetica and fetches nothing.
 */
import type { PDFDocument, PDFFont } from '@cantoo/pdf-lib'
import { clusters } from './pdfFont/clusters'
import type { FontWeight } from './pdfFont/notoFiles'
import { isRtlText, makeShaper, type Piece, type Shaper } from './pdfFont/shaping'
import { EM, outlineToPath, writeTrueType } from './pdfFont/trueType'
import { isWinAnsi } from './winAnsi'

export type TextFontOptions = {
  bold?: boolean
  /** Language tag such as "mr" or "ur", for the few letters that differ between languages sharing a script. */
  lang?: string
}

/** Room above and below the line in thousandths of the letter size, enough for Hindi vowel signs. */
const ASCENT = 900
const DESCENT = -270

/** Whether this text needs more than the fonts built into PDF readers. */
export function needsUnicodeFont(text: string): boolean {
  for (const ch of text) if (!isWinAnsi(ch)) return true
  return false
}

const listOf = (text: string | string[]) => (Array.isArray(text) ? text : [text])
const weightOf = ({ bold }: TextFontOptions): FontWeight => (bold ? 700 : 400)

const shaperFor = (text: string | string[], options: TextFontOptions): Promise<Shaper> =>
  makeShaper(listOf(text), weightOf(options), options.lang)

/** Helvetica when it has every letter, otherwise the font from `embedUnicodeFont`. */
export async function embedTextFont(
  pdf: PDFDocument,
  text: string | string[],
  options: TextFontOptions = {},
): Promise<PDFFont> {
  if (listOf(text).some(needsUnicodeFont)) return embedUnicodeFont(pdf, text, options)
  // The names as words, because the list of them would bring all of pdf-lib into the page at once.
  return pdf.embedFont(options.bold ? 'Helvetica-Bold' : 'Helvetica')
}

/**
 * A font with the shapes of whatever is drawn with it, from Noto Sans.
 *
 * pdf-lib asks a "fontkit" to lay text out and to write the font file. This one
 * answers with pieces from pdfFont/shaping.ts, each of them a glyph of its own.
 */
export async function embedUnicodeFont(
  pdf: PDFDocument,
  text: string | string[],
  options: TextFontOptions = {},
): Promise<PDFFont> {
  const shaper = await shaperFor(text, options)
  type Glyph = { id: number; codePoints: number[]; advanceWidth: number }
  const known = new Map<string, Glyph>()
  const pieces: Piece[] = []
  const used = new Map<number, number>()
  const written: Piece[] = []
  let saved = false

  const glyphOf = (made: Piece): Glyph => {
    let glyph = known.get(made.key)
    if (!glyph) {
      glyph = {
        id: pieces.push(made),
        codePoints: [...made.text].map((ch) => ch.codePointAt(0)!),
        advanceWidth: made.advance,
      }
      known.set(made.key, glyph)
    }
    return glyph
  }
  pdf.registerFontkit({
    create: () => ({
      postscriptName: options.bold ? 'NotoSans-Bold' : 'NotoSans-Regular',
      unitsPerEm: EM,
      ascent: ASCENT,
      descent: DESCENT,
      italicAngle: 0,
      capHeight: 714,
      xHeight: 536,
      bbox: { minX: -500, minY: -500, maxX: 2000, maxY: 1200, width: 2500, height: 1700 },
      characterSet: [],
      glyphForCodePoint: () => null,
      layout: (line: string) => ({ glyphs: shaper.layout(line).map(glyphOf) }),
      createSubset: () => ({
        includeGlyph: (glyph: number | { id: number }) => {
          const { id } = typeof glyph === 'number' ? { id: glyph } : glyph
          let place = used.get(id)
          if (!place) {
            if (saved) throw new Error('This font is already saved. Embed a new one to draw more text.')
            place = written.push(pieces[id - 1])
            used.set(id, place)
          }
          return place
        },
        encode: () => {
          saved = true
          return writeTrueType(written, { ascent: ASCENT, descent: DESCENT, bold: Boolean(options.bold) })
        },
      }),
    }),
  })
  return pdf.embedFont(new Uint8Array(), { subset: true })
}

/** One line of text as a shape: SVG path data for a letter size of 1000, y down, starting at 0 on the baseline. */
export type TextShape = { path: string; width: number }

/**
 * The same letters as shapes, for showing on screen exactly what the PDF will
 * hold, or for drawing on a canvas with `new Path2D(path)`. One entry per line.
 */
export async function textShapes(text: string, options: TextFontOptions = {}): Promise<TextShape[]> {
  const shaper = await shaperFor(text, options)
  return text.split(/\r\n?|\n/).map((line) => {
    let path = ''
    let width = 0
    for (const { parts, advance } of shaper.layout(line)) {
      for (const part of parts) path += outlineToPath(part.outline, width + part.x, -part.y)
      width += advance
    }
    return { path, width }
  })
}

/** Whether a line starts from the right, as in Urdu, Arabic and Hebrew. */
export const startsFromRight = isRtlText

/**
 * Breaks may fall after a space, after a hyphen inside a word (never after a
 * minus sign), and next to a Chinese or Japanese sign unless a closing mark follows.
 */
const BREAKS =
  /(?<=\s|\p{L}-)(?=\S)|(?:(?<=[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}。、，！？])|(?=\p{Script=Han}))(?<![（「『【《〈])(?![。、，．！？：；）」』】》〉ー\s])/u

/**
 * Breaks text into lines no wider than `width`, in PDF points. A word too long
 * for a line is split between letters, never inside one: "क्षि" stays whole.
 */
export function wrapToWidth(
  font: Pick<PDFFont, 'widthOfTextAtSize'>,
  text: string,
  size: number,
  width: number,
): string[] {
  const measure = (line: string) => font.widthOfTextAtSize(line.trimEnd(), size)
  return text.split(/\r\n?|\n/).flatMap((paragraph) => {
    const lines: string[] = []
    let line = ''
    for (const word of paragraph.split(BREAKS)) {
      if (measure(line + word) <= width) {
        line += word
        continue
      }
      if (line.trim()) lines.push(line.trimEnd())
      line = word
      if (measure(word) <= width) continue
      line = ''
      for (const letter of clusters(word)) {
        if (line && measure(line + letter) > width) {
          lines.push(line)
          line = ''
        }
        line += letter
      }
    }
    lines.push(line.trimEnd())
    return lines
  })
}
