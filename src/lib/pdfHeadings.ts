/** Finds the headings of a PDF by the size of their letters, or by their numbers when every line is the same size. */
import type { PDFDocumentProxy } from 'pdfjs-dist'
import type { Bookmark } from './pdfOutline'

export type TextLine = {
  text: string
  /** From the bottom of the page, in points. */
  y: number
  x: number
  size: number
}

type Item = { str: string; transform: number[]; width: number }

export async function readLines(
  doc: PDFDocumentProxy,
  options: { signal?: AbortSignal; progress?: (done: number, total: number) => void } = {},
): Promise<TextLine[][]> {
  const pages: TextLine[][] = []
  for (let n = 1; n <= doc.numPages; n += 1) {
    options.signal?.throwIfAborted()
    const page = await doc.getPage(n)
    const { items } = await page.getTextContent()
    const turn = ((page.rotate % 360) + 360) % 360
    const lines: (TextLine & { end: number })[] = []
    for (const item of items) {
      if (!('str' in item) || !item.str) continue
      const { str, transform, width } = item as Item
      const [a, b, c, d, e, f] = transform
      // Only words that run the way the page is read. The rest is a stamp or a note on the edge.
      const angle = (Math.round(Math.atan2(b, a) / (Math.PI / 2)) * 90 + 360) % 360
      if (angle !== turn || (Math.abs(a) > 0.01 && Math.abs(b) > 0.01)) continue
      const size = Math.hypot(c, d)
      const [x, y] = turn === 90 ? [f, -e] : turn === 180 ? [-e, -f] : turn === 270 ? [-f, e] : [e, f]
      const line = lines[lines.length - 1]
      if (line && Math.abs(line.y - y) < Math.max(line.size, size) * 0.4 && x > line.end - size * 2) {
        const gap = x - line.end > size * 0.15 && !/\s$/.test(line.text) && !/^\s/.test(str)
        line.text += (gap ? ' ' : '') + str
        line.end = x + width
        if (str.trim()) line.size = Math.max(line.size, size)
      } else if (str.trim()) lines.push({ text: str, x, y, size, end: x + width })
    }
    pages.push(lines.map(({ text, x, y, size }) => ({ text: text.replace(/\s+/g, ' ').trim(), x, y, size })))
    page.cleanup()
    options.progress?.(n, doc.numPages)
  }
  return pages
}

const LETTER = /\p{L}/u
/** "3.2 Results", "Chapter 4", "अध्याय 2". */
const NUMBERED =
  /^(?:(\p{Nd}{1,3}(?:\.\p{Nd}{1,3}){0,4})\.?\s+\p{Lu}|(?:chapter|part|section|appendix|annexure|schedule|अध्याय|भाग|खंड|परिशिष्ट)\s+[\p{Nd}ivxlc]+(?![\p{L}\p{N}]))/iu
const LEVELS = 4

/** "2 Results 12" and "Results .... 12" belong to a list of contents. "Chapter 4" does not. */
const isContentsLine = (text: string) => /\.{4}/.test(text) || /\s\S+\s\p{Nd}+$/u.test(text)

const round = (size: number) => Math.round(size * 2) / 2

/** The size most letters have. */
function bodySize(pages: TextLine[][]): number {
  const letters = new Map<number, number>()
  for (const line of pages.flat())
    letters.set(round(line.size), (letters.get(round(line.size)) ?? 0) + line.text.length)
  return [...letters].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0
}

/** Lines that come back on many pages are headers and footers. */
function repeated(pages: TextLine[][]): Set<string> {
  const seen = new Map<string, number>()
  for (const lines of pages)
    for (const text of new Set(lines.map((line) => line.text.replace(/\p{Nd}+/gu, '#'))))
      seen.set(text, (seen.get(text) ?? 0) + 1)
  const many = Math.max(3, pages.length * 0.3)
  return new Set([...seen].filter(([, count]) => count >= many).map(([text]) => text))
}

export function findHeadings(pages: TextLine[][]): Bookmark[] {
  const body = bodySize(pages)
  const heads = repeated(pages)
  type Head = { text: string; page: number; top: number; size: number; bottom: number }
  const large: Head[] = []
  pages.forEach((lines, page) => {
    let last: Head | null = null
    for (const line of lines) {
      const size = round(line.size)
      const isHead =
        size >= body * 1.12 &&
        size - body >= 1 &&
        LETTER.test(line.text) &&
        !heads.has(line.text.replace(/\p{Nd}+/gu, '#'))
      if (!isHead) {
        last = null
        continue
      }
      // A long heading runs over several lines.
      if (last && last.size === size && last.bottom - line.y < size * 1.6 && last.bottom > line.y) {
        last.text += ` ${line.text}`
        last.bottom = line.y
      } else large.push((last = { text: line.text, page, top: line.y + line.size, size, bottom: line.y }))
    }
  })
  const short = large.filter(({ text }) => text.length <= 160 && (text.length > 1 || large.length < 60))
  let found: { text: string; page: number; top: number; level: number }[] = []
  if (short.length > 1) {
    const sizes = [...new Set(short.map(({ size }) => size))].sort((a, b) => b - a).slice(0, LEVELS)
    // Sizes that hardly differ mean the same level.
    const steps = sizes.filter((size, i) => !i || sizes[i - 1] - size >= 0.75)
    found = short
      .filter(({ size }) => size >= sizes[sizes.length - 1])
      .map((head) => ({ ...head, level: Math.max(0, steps.filter((step) => step >= head.size).length - 1) }))
  } else {
    pages.forEach((lines, page) => {
      for (const { text, y, size } of lines) {
        const match =
          text.length <= 120 &&
          !isContentsLine(text) &&
          !heads.has(text.replace(/\p{Nd}+/gu, '#')) &&
          NUMBERED.exec(text)
        if (match) found.push({ text, page, top: y + size, level: match[1] ? match[1].split('.').length - 1 : 0 })
      }
    })
  }

  const top: Bookmark[] = []
  const path: { level: number; children: Bookmark[] }[] = [{ level: -1, children: top }]
  for (const { text, page, top: height, level } of found) {
    while (path[path.length - 1].level >= level) path.pop()
    const mark: Bookmark = {
      title: text,
      page,
      view: ['XYZ', null, Math.round(height), null],
      open: false,
      children: [],
    }
    path[path.length - 1].children.push(mark)
    path.push({ level, children: mark.children })
  }
  return top
}
