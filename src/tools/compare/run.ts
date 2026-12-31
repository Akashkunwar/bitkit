/** Compares two open PDFs: which pages belong together, what looks different, and which words changed. */
import type { PDFDocumentProxy } from 'pdfjs-dist'
import {
  countWords,
  diffWords,
  hasWords,
  matchPages,
  wordChanges,
  wordsOf,
  type PageLook,
  type WordChange,
} from '../../lib/pdfCompare'
import { isPageDrawError } from '../../lib/pdfPageCheck'
import { renderPageCanvas } from '../../lib/pdfRaster'
import { diffPixels } from '../../lib/pixels'

export type Picture = { blob: Blob; url: string; width: number; height: number }

export type PageDiff = {
  /** Counted from 1. Null when the page is in the other file only. */
  a: number | null
  b: number | null
  /** Share of the page that looks different, from 0 to 1. */
  changed: number
  /** The second page was scaled to the size of the first. */
  scaled?: boolean
  /** A picture could not be read, so "no change" is not known for this page. */
  unsure?: boolean
  left: Picture | null
  right: Picture | null
  marked: Picture | null
}

export type Comparison = {
  pages: PageDiff[]
  words: { changes: WordChange[]; added: number; removed: number }
  /** Whether each file has any words at all. */
  hasText: { a: boolean; b: boolean }
}

export type Step = { doing: 'read' | 'draw'; done: number; total: number }

const DPI = 96
/** Small enough to blur away a scanner's noise, large enough to tell pages of print apart. */
const LOOK = { width: 40, height: 56 }

function context(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('Canvas is unavailable.')
  return ctx
}

function sheet(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}

async function picture(canvas: HTMLCanvasElement): Promise<Picture> {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (!blob) throw new Error('Could not draw a page.')
  return { blob, url: URL.createObjectURL(blob), width: canvas.width, height: canvas.height }
}

export function forget(pages: readonly PageDiff[]): void {
  const pictures = pages.flatMap(({ left, right, marked }) => [left, right, marked])
  for (const url of new Set(pictures.flatMap((one) => (one ? [one.url] : [])))) URL.revokeObjectURL(url)
}

/** Two pages with the same gap look alike, so a page with a picture missing is never taken for equal. */
async function draw(doc: PDFDocumentProxy, page: number): Promise<{ canvas: HTMLCanvasElement; whole: boolean }> {
  try {
    return { canvas: (await renderPageCanvas(doc, page, DPI, { verify: true })).canvas, whole: true }
  } catch (err) {
    if (!isPageDrawError(err) || err.problem !== 'unreadable') throw err
    return { canvas: (await renderPageCanvas(doc, page, DPI)).canvas, whole: false }
  }
}

async function words(doc: PDFDocumentProxy, number: number): Promise<string[]> {
  const page = await doc.getPage(number)
  const { items } = await page.getTextContent()
  return wordsOf(items.map((item) => ('str' in item ? item.str + (item.hasEOL ? '\n' : '') : '')).join(''))
}

async function look(doc: PDFDocumentProxy, number: number): Promise<Pick<PageLook, 'look' | 'blank'>> {
  const { canvas } = await renderPageCanvas(doc, number, 24)
  const small = sheet(LOOK.width, LOOK.height)
  const ctx = context(small)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(canvas, 0, 0, LOOK.width, LOOK.height)
  const { data } = ctx.getImageData(0, 0, LOOK.width, LOOK.height)
  const grey = new Uint8Array(LOOK.width * LOOK.height)
  let least = 255
  let most = 0
  for (let i = 0; i < grey.length; i += 1) {
    grey[i] = data[i * 4] * 0.3 + data[i * 4 + 1] * 0.59 + data[i * 4 + 2] * 0.11
    least = Math.min(least, grey[i])
    most = Math.max(most, grey[i])
  }
  return { look: grey, blank: most - least < 6 }
}

export async function comparePdfs(
  docA: PDFDocumentProxy,
  docB: PDFDocumentProxy,
  signal: AbortSignal,
  progress: (step: Step) => void,
): Promise<Comparison> {
  const pages: PageDiff[] = []
  try {
    const docs = [docA, docB]
    const total = docA.numPages + docB.numPages
    let done = 0
    const texts: string[][][] = [[], []]
    for (const [side, doc] of docs.entries()) {
      for (let number = 1; number <= doc.numPages; number += 1) {
        progress({ doing: 'read', done, total })
        texts[side].push(await words(doc, number))
        signal.throwIfAborted()
        done += 1
      }
    }

    const wordless = texts.map((side) => side.filter((page) => !hasWords({ words: page })).length > side.length / 2)
    const looks: PageLook[][] = [[], []]
    for (const [side, doc] of docs.entries()) {
      for (const [index, page] of texts[side].entries()) {
        // When the other file is a scan, its pages can only be told by their looks.
        const needed = !hasWords({ words: page }) || wordless[1 - side]
        const seen = needed ? await look(doc, index + 1) : {}
        looks[side].push({ words: page, ...seen, blank: Boolean(seen.blank) && !page.length })
        signal.throwIfAborted()
      }
    }

    const pairs = matchPages(looks[0], looks[1])
    for (const [at, { a, b }] of pairs.entries()) {
      progress({ doing: 'draw', done: at, total: pairs.length })
      if (a === null || b === null) {
        const { canvas, whole } = await draw(a === null ? docB : docA, (a ?? b)! + 1)
        const only = await picture(canvas)
        const place = a === null ? { a: null, b: b! + 1 } : { a: a + 1, b: null }
        pages.push({
          ...place,
          changed: 1,
          unsure: !whole,
          left: a === null ? null : only,
          right: a === null ? only : null,
          marked: null,
        })
      } else {
        const left = await draw(docA, a + 1)
        const right = await draw(docB, b + 1)
        const { width, height } = left.canvas
        const scaled = width !== right.canvas.width || height !== right.canvas.height
        let second = right.canvas
        if (scaled) {
          second = sheet(width, height)
          context(second).drawImage(right.canvas, 0, 0, width, height)
        }
        const diff = diffPixels(
          context(left.canvas).getImageData(0, 0, width, height).data,
          context(second).getImageData(0, 0, width, height).data,
        )
        const first = await picture(left.canvas)
        // Equal pages share one picture. In a long file most pages are equal.
        const row = {
          a: a + 1,
          b: b + 1,
          changed: diff.changed / diff.total,
          scaled,
          unsure: !left.whole || !right.whole,
        }
        if (diff.changed) {
          const marks = sheet(width, height)
          context(marks).putImageData(new ImageData(Uint8ClampedArray.from(diff.overlay), width, height), 0, 0)
          pages.push({ ...row, left: first, right: null, marked: null })
          pages[pages.length - 1].right = await picture(second)
          pages[pages.length - 1].marked = await picture(marks)
        } else pages.push({ ...row, left: first, right: first, marked: first })
      }
      signal.throwIfAborted()
    }

    const starts = texts.map((side) => {
      let at = 0
      return side.map((page) => (at += page.length) - page.length)
    })
    const runs = diffWords(texts[0].flat(), texts[1].flat())
    return {
      pages,
      words: { changes: wordChanges(runs, starts[0], starts[1]), ...countWords(runs) },
      hasText: { a: texts[0].some((page) => page.length), b: texts[1].some((page) => page.length) },
    }
  } catch (err) {
    forget(pages)
    throw err
  }
}
