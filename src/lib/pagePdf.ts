/**
 * Pages that the browser has laid out, as a PDF.
 *
 * Each page is drawn as a picture, one at a time so that a long document stays
 * within the canvas size phones allow. Then its words are written over it
 * invisibly (pdfTextLayer.ts) and its links are put in place, so the PDF can
 * still be searched, selected, copied from and pressed.
 */
import {
  PDFDocument,
  PDFHexString,
  concatTransformationMatrix,
  drawObject,
  popGraphicsState,
  pushGraphicsState,
  type PDFImage,
  type PDFPage,
} from '@cantoo/pdf-lib'
import { pumpBytes } from './byteStream'
import { safeHref } from './docBlocks'
import { canvasToBlob, rasterizeHtml } from './domRaster'
import { addLink } from './pdfLink'
import { clusters, createTextLayer, type LayerWord } from './pdfTextLayer'

/** `head` is the height of the column names that are written again when a page starts with this piece. */
export type Span = { top: number; bottom: number; keepWithNext?: boolean; head?: number }
/** One page: which stretch of the laid-out document it shows. */
export type PageCut = { top: number; bottom: number; head?: number }

/**
 * Cuts a tall layout into pages without going through a line of text or a
 * table row. `spans` are the pieces that must stay whole, in order. A heading
 * is never left alone at the foot of a page, and a piece taller than a page is
 * the only thing that gets split.
 */
export function cutPages(spans: Span[], height: number): PageCut[] {
  const pages: PageCut[] = []
  let first = 0
  while (first < spans.length) {
    const { top, head = 0 } = spans[first]
    const more = head ? { head } : {}
    const room = height - head
    let next = first
    while (next < spans.length && spans[next].bottom - top <= room) next += 1
    if (next === first) {
      for (let y = top; y < spans[first].bottom - 0.5; y += room) {
        pages.push({ top: y, bottom: Math.min(spans[first].bottom, y + room), ...more })
      }
      first += 1
      continue
    }
    if (next < spans.length) {
      let cut = next
      while (cut > first + 1 && spans[cut - 1].keepWithNext) cut -= 1
      if (!spans[cut - 1].keepWithNext) next = cut
    }
    pages.push({ top, bottom: spans[next - 1].bottom, ...more })
    first = next
  }
  return pages
}

function textNodes(root: Node): Text[] {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const out: Text[] = []
  while (walker.nextNode()) out.push(walker.currentNode as Text)
  return out
}

/** The lines of text inside an element, each as tall as its line height. */
export function lineSpans(root: HTMLElement, origin: number): Span[] {
  const out: Span[] = []
  for (const node of textNodes(root)) {
    const parent = node.parentElement
    if (!parent) continue
    const style = getComputedStyle(parent)
    const half = (parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.5) / 2
    const range = document.createRange()
    range.selectNodeContents(node)
    for (const rect of range.getClientRects()) {
      // Glyph boxes can be taller than the line, so take the middle and measure out from it.
      const middle = (rect.top + rect.bottom) / 2 - origin
      out.push({ top: middle - half, bottom: middle + half })
    }
  }
  return mergeSpans(out)
}

export function mergeSpans(spans: Span[]): Span[] {
  const sorted = [...spans].sort((a, b) => a.top - b.top)
  const out: Span[] = []
  for (const span of sorted) {
    const last = out[out.length - 1]
    if (last && span.top < last.bottom - 2) last.bottom = Math.max(last.bottom, span.bottom)
    else out.push({ ...span })
  }
  return out
}

/**
 * Every visible word on a laid-out page and where it sits, in CSS pixels from
 * the page's corner. `holders` are the elements whose last word stands apart
 * from the next. Words in a `.body` count only inside `clip`.
 */
export function wordsOn(page: HTMLElement, holders: string, clip?: DOMRect): LayerWord[] {
  const origin = page.getBoundingClientRect()
  const out: LayerWord[] = []
  const range = document.createRange()
  const push = (text: string, rect: DOMRect, space: boolean, inBody: boolean) => {
    const middle = (rect.top + rect.bottom) / 2
    if (clip && inBody && (middle < clip.top || middle > clip.bottom)) return
    if (rect.width <= 0) return
    out.push({
      text,
      x: rect.left - origin.left,
      y: rect.top - origin.top,
      width: rect.width,
      height: rect.height,
      space,
    })
  }
  const nodes = textNodes(page)
  const holder = (node?: Text) => node?.parentElement?.closest(holders)
  nodes.forEach((node, index) => {
    const inBody = Boolean(node.parentElement?.closest('.body'))
    const following = nodes[index + 1]
    // The last word of a cell, a marker or a block stands apart from whatever comes next.
    const apart = holder(node) !== holder(following) || /^\s/.test(following?.data ?? '')
    for (const match of node.data.matchAll(/\S+/g)) {
      const word = match[0]
      const start = match.index
      const after = node.data[start + word.length]
      const space = after === undefined ? apart : true
      range.setStart(node, start)
      range.setEnd(node, start + word.length)
      const rects = [...range.getClientRects()].filter((rect) => rect.width > 0)
      if (rects.length === 1) {
        push(word, rects[0], space, inBody)
        continue
      }
      // A word broken over lines, or a script written without spaces: one piece per line.
      let piece = ''
      let box: DOMRect | null = null
      let at = start
      for (const cluster of clusters(word)) {
        range.setStart(node, at)
        range.setEnd(node, at + cluster.length)
        at += cluster.length
        const rect = range.getBoundingClientRect()
        if (box && Math.abs(rect.top - box.top) < rect.height / 2) {
          const left = Math.min(box.left, rect.left)
          box = new DOMRect(left, box.top, Math.max(box.right, rect.right) - left, box.height)
          piece += cluster
          continue
        }
        if (box) push(piece, box, false, inBody)
        piece = cluster
        box = rect
      }
      if (box) push(piece, box, space, inBody)
    }
  })
  return out
}

/** Links on a page, with their places in CSS pixels. */
function linksOn(
  page: HTMLElement,
  clip?: DOMRect,
): { href: string; x: number; y: number; width: number; height: number }[] {
  const origin = page.getBoundingClientRect()
  return [...page.querySelectorAll('a[href]')].flatMap((link) => {
    const href = safeHref(link.getAttribute('href'))
    if (!href) return []
    return [...link.getClientRects()].flatMap((rect) => {
      const middle = (rect.top + rect.bottom) / 2
      if (rect.width < 1 || (clip && (middle < clip.top || middle > clip.bottom))) return []
      return [{ href, x: rect.left - origin.left, y: rect.top - origin.top, width: rect.width, height: rect.height }]
    })
  })
}

/** Packs a page with no colour into 16 greys, which is a fraction of the size of a photo format. */
export function packGrey(rgba: Uint8ClampedArray, width: number, height: number): Uint8Array | null {
  const stride = Math.ceil(width / 2)
  const out = new Uint8Array(stride * height)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4
      const r = rgba[i]
      if (Math.abs(r - rgba[i + 1]) > 6 || Math.abs(r - rgba[i + 2]) > 6) return null
      const grey = Math.round(r / 17)
      out[y * stride + (x >> 1)] |= x & 1 ? grey : grey << 4
    }
  }
  return out
}

/** Puts a drawn page on a PDF page: lossless when it is black and grey, JPEG when it has colour. */
async function placeCanvas(pdf: PDFDocument, page: PDFPage, canvas: HTMLCanvasElement): Promise<void> {
  const { width, height } = page.getSize()
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  const grey =
    ctx && typeof CompressionStream !== 'undefined'
      ? packGrey(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height)
      : null
  if (!grey) {
    const blob = await canvasToBlob(canvas, 'image/jpeg', 0.92)
    const jpeg = await pdf.embedJpg(new Uint8Array(await blob.arrayBuffer()))
    page.drawImage(jpeg, { x: 0, y: 0, width, height })
    return
  }
  const image = pdf.context.stream(await pumpBytes(grey, new CompressionStream('deflate')), {
    Type: 'XObject',
    Subtype: 'Image',
    Width: canvas.width,
    Height: canvas.height,
    ColorSpace: 'DeviceGray',
    BitsPerComponent: 4,
    Filter: 'FlateDecode',
  })
  const name = page.node.newXObject('Page', pdf.context.register(image))
  page.pushOperators(
    pushGraphicsState(),
    concatTransformationMatrix(width, 0, 0, height, 0, 0),
    drawObject(name),
    popGraphicsState(),
  )
}

export type Sheet = {
  element: HTMLElement
  /** The part with the running text, when the rest of a longer one is hidden behind its edges. */
  body?: HTMLElement
  /** In CSS pixels. */
  width: number
  height: number
}

/** Room off the page in which elements have real sizes. Its shadow root keeps the site's own styles away. */
export function layoutRoom(css: string): { root: ShadowRoot; close: () => void } {
  const host = document.createElement('div')
  host.setAttribute('aria-hidden', 'true')
  host.style.cssText = 'position:fixed;left:-100000px;top:0;pointer-events:none;contain:layout style'
  const root = host.attachShadow({ mode: 'open' })
  const style = document.createElement('style')
  style.textContent = css
  root.append(style)
  document.body.append(host)
  return { root, close: () => host.remove() }
}

/** Pages of any size, one after the other, in one PDF. */
export async function sheetsToPdf(
  count: number,
  /** Makes a page and leaves it laid out in the document. It is removed after it has been drawn. */
  sheetAt: (index: number) => Sheet,
  options: {
    css: string
    /** Canvas pixels for each CSS pixel. */
    scale: number
    title?: string
    /** Elements whose last word stands apart from what follows. */
    holders: string
    /** Called before each page. An error thrown here stops the work. */
    onProgress?: (page: number, total: number) => void
    /** Puts pictures into the PDF as they are, and not as a part of the page's own picture. They have to be PNG or JPEG. */
    picturesApart?: boolean
  },
): Promise<Blob> {
  const { css, scale, title, holders, picturesApart, onProgress } = options
  const pdf = await PDFDocument.create()
  pdf.setCreator('BitKit')
  if (title) pdf.setTitle(title)
  const layer = createTextLayer(pdf)
  const toPt = 0.75
  const embedded = new Map<string, PDFImage | null>()
  const embed = async (src: string) => {
    if (!embedded.has(src)) {
      const made = src.startsWith('data:image/png') ? pdf.embedPng(src) : pdf.embedJpg(src)
      embedded.set(src, await made.catch(() => null))
    }
    return embedded.get(src)
  }
  for (let n = 0; n < count; n += 1) {
    onProgress?.(n + 1, count)
    const { element, body, width, height } = sheetAt(n)
    const clip = body?.getBoundingClientRect()
    const words = wordsOn(element, holders, clip)
    const links = linksOn(element, clip)
    const origin = element.getBoundingClientRect()
    const pictures = (picturesApart ? [...element.querySelectorAll('img')] : []).map((image) => {
      const rect = image.getBoundingClientRect()
      image.style.visibility = 'hidden'
      const { src } = image
      // Its room stays, but it need not travel through the drawing.
      image.removeAttribute('src')
      return { src, x: rect.left - origin.left, y: rect.top - origin.top, width: rect.width, height: rect.height }
    })
    const canvas = await rasterizeHtml(element, { css, width, height, scale, background: '#ffffff' }).finally(() =>
      element.remove(),
    )
    const page = pdf.addPage([width * toPt, height * toPt])
    await placeCanvas(pdf, page, canvas)
    canvas.width = 0
    canvas.height = 0
    const inPoints = <T extends { x: number; y: number; width: number; height: number }>(one: T): T => ({
      ...one,
      x: one.x * toPt,
      y: one.y * toPt,
      width: one.width * toPt,
      height: one.height * toPt,
    })
    for (const { src, ...place } of pictures) {
      const image = await embed(src)
      const { x, y, width: wide, height: high } = inPoints(place)
      if (image) page.drawImage(image, { x, y: height * toPt - y - high, width: wide, height: high })
    }
    layer.draw(page, words.map(inPoints))
    for (const link of links.map(inPoints)) addLink({ PDFHexString }, page, link.href, link)
  }
  layer.finish()
  const bytes = await pdf.save()
  return new Blob([bytes.slice().buffer as ArrayBuffer], { type: 'application/pdf' })
}
