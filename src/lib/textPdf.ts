/**
 * Plain text into a paginated PDF.
 *
 * The fonts built into every PDF reader add nothing to the file, but cover
 * Latin letters only. Lines that need more are drawn with a font from
 * pdfFonts.ts, so text in any script stays text that can be selected and copied.
 */
import type { PDFDocument, PDFFont } from '@cantoo/pdf-lib'
import { PAGE_SIZES } from './pageLayout'
import { loadPdfLib } from './pdfLib'
import { embedUnicodeFont, needsUnicodeFont, startsFromRight, wrapToWidth } from './pdfFonts'
import { dropControls } from './winAnsi'

export type TextFont = 'helvetica' | 'times' | 'courier'
export type TextPaper = 'a4' | 'letter' | 'legal' | 'a3' | 'a5'

const FONT_NAMES: Record<TextFont, 'Helvetica' | 'TimesRoman' | 'Courier'> = {
  helvetica: 'Helvetica',
  times: 'TimesRoman',
  courier: 'Courier',
}

/** Tabs become spaces up to the next tab stop, column by column. */
export function expandTabs(line: string, tabSize = 4): string {
  if (!line.includes('\t')) return line
  let out = ''
  for (const ch of line) {
    if (ch === '\t') out += ' '.repeat(tabSize - (out.length % tabSize))
    else out += ch
  }
  return out
}

/** Normalises line endings and drops control characters the fonts would choke on. */
export function cleanText(text: string, tabSize = 4): string[] {
  return dropControls(text.replace(/\r\n?/g, '\n'))
    .split('\n')
    .map((line) => expandTabs(line, tabSize).trimEnd())
}

/**
 * Word-wraps one line to `maxWidth`. Breaks at spaces, keeps leading
 * indentation on the first visual line, and hard-wraps any word too long to
 * fit on a line by itself (a URL, a hash) rather than letting it run off the page.
 */
export function wrapLine(line: string, maxWidth: number, measure: (s: string) => number): string[] {
  if (!line) return ['']
  if (measure(line) <= maxWidth) return [line]
  const tokens = line.match(/\s+|\S+/g) ?? []
  const out: string[] = []
  let current = ''

  const hardBreak = (word: string) => {
    let piece = ''
    for (const ch of word) {
      if (piece && measure(piece + ch) > maxWidth) {
        out.push(piece)
        piece = ch
      } else piece += ch
    }
    return piece
  }

  for (const token of tokens) {
    const isSpace = /^\s/.test(token)
    if (measure(current + token) <= maxWidth) {
      current += token
      continue
    }
    if (isSpace) {
      // A wrap point: the spaces themselves are dropped.
      if (current) out.push(current)
      current = ''
      continue
    }
    if (current.trim()) out.push(current.replace(/\s+$/, ''))
    current = measure(token) > maxWidth ? hardBreak(token) : token
  }
  if (current.trim() || !out.length) out.push(current.replace(/\s+$/, ''))
  return out
}

export function wrapText(lines: string[], maxWidth: number, measure: (s: string) => number): string[] {
  const font = { widthOfTextAtSize: measure }
  return lines.flatMap((line) =>
    needsUnicodeFont(line) ? wrapToWidth(font, line, 1, maxWidth) : wrapLine(line, maxWidth, measure),
  )
}

export function paginate<T>(lines: T[], perPage: number): T[][] {
  const size = Math.max(1, Math.floor(perPage))
  const pages: T[][] = []
  for (let i = 0; i < lines.length; i += size) pages.push(lines.slice(i, i + size))
  return pages.length ? pages : [[]]
}

export type TextPdfOptions = {
  paper: TextPaper
  landscape: boolean
  marginMm: number
  font: TextFont
  fontSize: number
  /** Line height as a multiple of the font size. */
  lineHeight: number
  tabSize: number
  header: string
  pageNumbers: boolean
  title?: string
}

export type TextLayout = {
  pageWidth: number
  pageHeight: number
  margin: number
  lineStep: number
  linesPerPage: number
  pages: string[][]
}

type Fonts = {
  /** The font a line is drawn with. */
  of: (line: string) => PDFFont
  /** Header and page numbers. */
  small: PDFFont
}

/**
 * Picks the fonts for a text. Text in two scripts looks calmer in one font, so
 * one foreign letter changes all of it. Courier is chosen for columns that line
 * up, so there only the lines that need another font get one.
 */
async function chooseFonts(doc: PDFDocument, lines: string[], font: TextFont, header = ''): Promise<Fonts> {
  const { StandardFonts } = await loadPdfLib()
  const plain = await doc.embedFont(StandardFonts[FONT_NAMES[font]])
  const foreign = lines.filter(needsUnicodeFont)
  const small = needsUnicodeFont(header)
    ? await embedUnicodeFont(doc, header)
    : font === 'courier'
      ? plain
      : await doc.embedFont(StandardFonts.Helvetica)
  if (!foreign.length) return { of: () => plain, small }
  const wide = await embedUnicodeFont(doc, font === 'courier' ? foreign : lines)
  return { of: (line) => (font === 'courier' && !needsUnicodeFont(line) ? plain : wide), small }
}

export function pageDims(paper: TextPaper, landscape: boolean): { width: number; height: number } {
  const [w, h] = PAGE_SIZES[paper]
  return landscape ? { width: h, height: w } : { width: w, height: h }
}

/** Lays out text into pages without drawing it, so the tool can show the page count live. */
export function layoutText(text: string, opts: TextPdfOptions, measure: (s: string) => number): TextLayout {
  const { width, height } = pageDims(opts.paper, opts.landscape)
  const margin = (opts.marginMm / 25.4) * 72
  const usableWidth = width - margin * 2
  const usableHeight = height - margin * 2
  if (usableWidth < opts.fontSize * 2 || usableHeight < opts.fontSize * 2) {
    throw new Error('Those margins leave no room for text.')
  }
  const lineStep = opts.fontSize * opts.lineHeight
  const linesPerPage = Math.max(1, Math.floor((usableHeight - opts.fontSize) / lineStep) + 1)
  const wrapped = wrapText(cleanText(text, opts.tabSize), usableWidth, measure)
  // Trailing blank lines would only add empty pages.
  while (wrapped.length > 1 && !wrapped[wrapped.length - 1]) wrapped.pop()
  return {
    pageWidth: width,
    pageHeight: height,
    margin,
    lineStep,
    linesPerPage,
    pages: paginate(wrapped, linesPerPage),
  }
}

export function pageLabel(n: number, total: number): string {
  return `${n} / ${total}`
}

/** The same layout the PDF will have, for showing the pages while somebody types. */
export async function previewText(text: string, opts: TextPdfOptions): Promise<TextLayout> {
  const { PDFDocument } = await loadPdfLib()
  const fonts = await chooseFonts(await PDFDocument.create(), cleanText(text, opts.tabSize), opts.font)
  return layoutText(text, opts, (line) => fonts.of(line).widthOfTextAtSize(line, opts.fontSize))
}

export async function buildTextPdf(text: string, opts: TextPdfOptions): Promise<{ bytes: Uint8Array; pages: number }> {
  const { PDFDocument, rgb } = await loadPdfLib()
  const doc: PDFDocument = await PDFDocument.create()
  const header = dropControls(opts.header.replace(/\s+/g, ' ')).trim()
  const { of, small } = await chooseFonts(doc, cleanText(text, opts.tabSize), opts.font, header)
  const layout = layoutText(text, opts, (line) => of(line).widthOfTextAtSize(line, opts.fontSize))
  if (opts.title) doc.setTitle(opts.title)
  doc.setCreator('BitKit')
  const total = layout.pages.length
  const metaSize = Math.min(9, opts.fontSize)
  const grey = rgb(0.42, 0.45, 0.5)

  layout.pages.forEach((lines, index) => {
    const page = doc.addPage([layout.pageWidth, layout.pageHeight])
    // First baseline sits one font size below the top margin.
    let y = layout.pageHeight - layout.margin - opts.fontSize
    for (const line of lines) {
      if (line) {
        const font = of(line)
        const room = layout.pageWidth - layout.margin * 2 - font.widthOfTextAtSize(line, opts.fontSize)
        const x = layout.margin + (startsFromRight(line) ? Math.max(0, room) : 0)
        page.drawText(line, { x, y, size: opts.fontSize, font })
      }
      y -= layout.lineStep
    }
    const band = Math.max(metaSize, layout.margin / 2)
    if (header) {
      page.drawText(header, {
        x: layout.margin,
        y: layout.pageHeight - band - metaSize / 2,
        size: metaSize,
        font: small,
        color: grey,
        maxWidth: layout.pageWidth - layout.margin * 2,
      })
    }
    if (opts.pageNumbers) {
      const label = pageLabel(index + 1, total)
      const w = small.widthOfTextAtSize(label, metaSize)
      page.drawText(label, {
        x: (layout.pageWidth - w) / 2,
        y: band - metaSize / 2,
        size: metaSize,
        font: small,
        color: grey,
      })
    }
  })
  return { bytes: await doc.save(), pages: total }
}
