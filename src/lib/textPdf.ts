/**
 * Plain text into a paginated PDF with the PDF standard fonts.
 *
 * Standard fonts carry text as real, selectable glyphs and add nothing to the
 * file, but they only cover the WinAnsi character set (Latin-1 plus a few
 * typographic marks). `unsupportedChars` finds anything outside it so the tool
 * can switch to the exact-look route instead of printing question marks.
 */
import { PDFDocument, StandardFonts, rgb, type PDFFont } from 'pdf-lib'
import { PAGE_SIZES } from './pageLayout'

export type TextFont = 'helvetica' | 'times' | 'courier'
export type TextPaper = 'a4' | 'letter' | 'legal' | 'a3' | 'a5'

const FONT_NAMES: Record<TextFont, StandardFonts> = {
  helvetica: StandardFonts.Helvetica,
  times: StandardFonts.TimesRoman,
  courier: StandardFonts.Courier,
}

/** The 0x80–0x9F block of WinAnsi, which differs from Latin-1. */
const WIN_ANSI_EXTRA = new Set('€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ')

export function isWinAnsi(ch: string): boolean {
  const code = ch.codePointAt(0) ?? 0
  if (ch === '\n' || ch === '\t' || ch === '\r') return true
  if (code >= 0x20 && code <= 0x7e) return true
  if (code >= 0xa0 && code <= 0xff) return true
  return WIN_ANSI_EXTRA.has(ch)
}

/** Distinct characters the standard fonts cannot draw, in order of first use. */
export function unsupportedChars(text: string): string[] {
  const seen = new Set<string>()
  for (const ch of text) {
    if (!isWinAnsi(ch)) seen.add(ch)
  }
  return [...seen]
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
  return (
    text
      .replace(/\r\n?/g, '\n')
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
      .split('\n')
      .map((line) => expandTabs(line, tabSize).replace(/\s+$/, ''))
  )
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
  return lines.flatMap((line) => wrapLine(line, maxWidth, measure))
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

/** Text measured in a standard font, without building a document. */
export async function standardMeasure(font: TextFont, size: number): Promise<(s: string) => number> {
  const doc = await PDFDocument.create()
  const embedded = await doc.embedFont(FONT_NAMES[font])
  return (s: string) => embedded.widthOfTextAtSize(s, size)
}

function safeText(text: string): string {
  return [...text].map((ch) => (isWinAnsi(ch) ? ch : '?')).join('')
}

export async function buildTextPdf(text: string, opts: TextPdfOptions): Promise<{ bytes: Uint8Array; pages: number }> {
  const doc = await PDFDocument.create()
  const font: PDFFont = await doc.embedFont(FONT_NAMES[opts.font])
  const small = opts.font === 'courier' ? font : await doc.embedFont(StandardFonts.Helvetica)
  const measure = (s: string) => font.widthOfTextAtSize(s, opts.fontSize)
  const layout = layoutText(text, opts, measure)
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
      if (line) page.drawText(safeText(line), { x: layout.margin, y, size: opts.fontSize, font })
      y -= layout.lineStep
    }
    const band = Math.max(metaSize, layout.margin / 2)
    if (opts.header.trim()) {
      page.drawText(safeText(opts.header.trim()), {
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
