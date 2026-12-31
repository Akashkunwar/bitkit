/** Finds the empty pages of a scan, such as the backs of single-sided sheets. */
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { isPageDrawError } from './pdfPageCheck'
import { renderPageCanvas } from './pdfRaster'

type Pixels = { data: Uint8ClampedArray; width: number; height: number }

/** Fine enough to see a page number, coarse enough for hundreds of pages. */
const DPI = 72
/** The side of the squares the page is looked at in, in pixels. */
const CELL = 8
/** This many dark dots in one square are a mark. Fewer are dust. */
const DOTS = 7
/** A spot of ink this long, in pixels, is a small sign such as a page number. A speck of dust is shorter. */
const SIGN = 5
/** Shadows and torn edges lie in the outer part of a scan. */
const EDGE = 0.035

/** How far from the shade of the paper a dot must be, out of 255: one for paper that shines through, one for print. */
const FAINT = 26
const DARK = 70
/** Above this a dot counts as ink. Thin letters are pale at this size, paper that shines through is paler. */
const PALE = 45

function brightness({ data }: Pixels, i: number): number {
  return data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114
}

/** The shade most of the page has. */
function paperShade(pixels: Pixels): number {
  const counts = new Uint32Array(32)
  for (let i = 0; i < pixels.data.length; i += 4) counts[Math.min(31, brightness(pixels, i) >> 3)] += 1
  return counts.indexOf(counts.reduce((most, n) => Math.max(most, n), 0)) * 8 + 4
}

/** Whether some spot of joined dots is long enough to be a letter, a digit or a stroke, however thin it is. */
function hasSign(pixels: Pixels, paper: number, x0: number, y0: number): boolean {
  const { width, height } = pixels
  const off = (at: number) => Math.abs(brightness(pixels, at * 4) - paper)
  const seen = new Uint8Array(width * height)
  for (let y = y0; y < height - y0; y += 1) {
    for (let x = x0; x < width - x0; x += 1) {
      const start = y * width + x
      if (seen[start] || off(start) <= DARK) continue
      seen[start] = 1
      const open = [start]
      let [left, right, top, bottom] = [x, x, y, y]
      for (let at = open.pop(); at !== undefined; at = open.pop()) {
        const [px, py] = [at % width, Math.floor(at / width)]
        left = Math.min(left, px)
        right = Math.max(right, px)
        top = Math.min(top, py)
        bottom = Math.max(bottom, py)
        if (right - left + 1 >= SIGN || bottom - top + 1 >= SIGN) return true
        for (let ny = Math.max(y0, py - 1); ny <= Math.min(height - y0 - 1, py + 1); ny += 1) {
          for (let nx = Math.max(x0, px - 1); nx <= Math.min(width - x0 - 1, px + 1); nx += 1) {
            const next = ny * width + nx
            if (seen[next] || off(next) <= PALE) continue
            seen[next] = 1
            open.push(next)
          }
        }
      }
    }
  }
  return false
}

/**
 * `clean`: nothing on it at all. `faint`: only stains, or print from the other
 * side shining through. `marks`: a few dark spots, which can be punched holes
 * but also a page number. Null when the page has more on it than that.
 */
export type BlankKind = 'clean' | 'faint' | 'marks'
export type Blankness = BlankKind | null

export function blankness(pixels: Pixels): Blankness {
  const { width, height } = pixels
  const paper = paperShade(pixels)
  // A dark page is a picture or a cover.
  if (paper < 128) return null
  const [x0, y0] = [Math.round(width * EDGE), Math.round(height * EDGE)]
  let faint = 0
  let dark = 0
  let cells = 0
  for (let top = y0; top + CELL <= height - y0; top += CELL) {
    for (let left = x0; left + CELL <= width - x0; left += CELL) {
      cells += 1
      let light = 0
      let strong = 0
      for (let y = top; y < top + CELL; y += 1) {
        for (let x = left; x < left + CELL; x += 1) {
          const off = Math.abs(brightness(pixels, (y * width + x) * 4) - paper)
          if (off > FAINT) light += 1
          if (off > DARK) strong += 1
        }
      }
      if (light >= DOTS) faint += 1
      if (strong >= DOTS) dark += 1
    }
  }
  if (!dark) return hasSign(pixels, paper, x0, y0) ? 'marks' : faint ? 'faint' : 'clean'
  // Two or four punched holes come to about twenty squares out of seven thousand.
  return dark / Math.max(1, cells) <= 0.004 ? 'marks' : null
}

export type BlankPage = {
  /** Counted from 0. */
  index: number
  kind: BlankKind
  /** The few words on it, when there is real text. */
  words: string
  thumb: string
}

export type BlankSearch = {
  pages: BlankPage[]
  /** Pages with a picture that could not be read, counted from 1. They are never taken for empty. */
  unread: number[]
}

/** The caller frees the thumbs. */
export async function findBlankPages(
  doc: PDFDocumentProxy,
  { signal, progress }: { signal: AbortSignal; progress: (done: number, total: number) => void },
): Promise<BlankSearch> {
  const found: BlankSearch = { pages: [], unread: [] }
  for (let index = 0; index < doc.numPages; index += 1) {
    if (signal.aborted) break
    progress(index, doc.numPages)
    try {
      const { canvas } = await renderPageCanvas(doc, index + 1, DPI, { verify: true })
      const ctx = canvas.getContext('2d', { willReadFrequently: true })
      if (!ctx) throw new Error('Canvas is unavailable.')
      const kind = blankness(ctx.getImageData(0, 0, canvas.width, canvas.height))
      if (kind) {
        const { items } = await (await doc.getPage(index + 1)).getTextContent()
        const words = items
          .map((item) => ('str' in item ? item.str : ''))
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim()
        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.7))
        if (blob) found.pages.push({ index, kind, words: words.slice(0, 80), thumb: URL.createObjectURL(blob) })
      }
      canvas.width = 0
      canvas.height = 0
    } catch (err) {
      if (!isPageDrawError(err)) throw err
      found.unread.push(index + 1)
    }
  }
  if (signal.aborted) {
    for (const { thumb } of found.pages) URL.revokeObjectURL(thumb)
    found.pages = []
  }
  return found
}
