/**
 * A page as a picture, with its words kept as invisible text on top, for the
 * tools that cannot keep a page as it is but should not make it unsearchable.
 */
import type { PDFPage } from '@cantoo/pdf-lib'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import type { LayerWord, TextLayer } from './pdfTextLayer'
import { loadPdfLib } from './pdfLib'
import { startAfresh } from './pdfObjects'
import { renderPageCanvas } from './pdfRaster'

export type PagePicture = {
  jpeg: Uint8Array
  /** In points, the way a reader shows the page. */
  width: number
  height: number
  words: LayerWord[]
}

export type PictureOptions = {
  dpi: number
  /** JPEG quality, 0 to 1. */
  quality: number
  /** Changes the drawn page before it is saved. */
  paint?: (canvas: HTMLCanvasElement) => void
  /** Accept a page with a gap where a picture could not be read. */
  lenient?: boolean
}

type TextItem = { str: string; transform: number[]; width: number; height: number; hasEOL?: boolean }

/** The words of a page and where they stand, from the top left, turned the way the page is shown. */
export async function wordsOf(doc: PDFDocumentProxy, pageNumber: number): Promise<LayerWord[]> {
  const page = await doc.getPage(pageNumber)
  const [a, b, c, d, e, f] = page.getViewport({ scale: 1 }).transform as number[]
  const { items } = await page.getTextContent()
  return items.flatMap((item): LayerWord[] => {
    if (!('str' in item) || !item.str.trim()) return []
    const { str, transform, width, height, hasEOL } = item as TextItem
    const [ta, tb, tc, td, x, y] = transform
    const length = Math.hypot(ta, tb) || 1
    const rise = Math.hypot(tc, td) || 1
    const size = height || rise
    // The corners of the word: along its line, and up from it.
    const along = [(ta / length) * width, (tb / length) * width]
    const up = [(tc / rise) * size, (td / rise) * size]
    const corners = [
      [x, y],
      [x + along[0], y + along[1]],
      [x + up[0], y + up[1]],
      [x + along[0] + up[0], y + along[1] + up[1]],
    ].map(([px, py]) => [a * px + c * py + e, b * px + d * py + f])
    const xs = corners.map(([px]) => px)
    const ys = corners.map(([, py]) => py)
    const left = Math.min(...xs)
    const top = Math.min(...ys)
    return [{ text: str, x: left, y: top, width: Math.max(...xs) - left, height: Math.max(...ys) - top, space: hasEOL }]
  })
}

export async function pageAsPicture(
  doc: PDFDocumentProxy,
  pageNumber: number,
  { dpi, quality, paint, lenient }: PictureOptions,
): Promise<PagePicture> {
  const words = await wordsOf(doc, pageNumber).catch(() => [])
  const { canvas } = await renderPageCanvas(doc, pageNumber, dpi, { verify: !lenient })
  const { width, height } = (await doc.getPage(pageNumber)).getViewport({ scale: 1 })
  paint?.(canvas)
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality))
  canvas.width = 0
  canvas.height = 0
  if (!blob) throw new Error('Could not draw a page.')
  return { jpeg: new Uint8Array(await blob.arrayBuffer()), width, height, words }
}

/**
 * Puts the picture in the place of what was on the page. The page keeps its
 * size, its turn, its links and its place in the bookmarks. Call
 * `layer.finish()` after the last one.
 */
export async function replaceWithPicture(
  page: PDFPage,
  layer: TextLayer,
  { jpeg, width, height, words }: PagePicture,
): Promise<void> {
  const { PDFName, concatTransformationMatrix, drawObject, popGraphicsState, pushGraphicsState } = await loadPdfLib()
  const { doc, node } = page
  const image = await doc.embedJpg(jpeg)
  const box = page.getCropBox()
  const turn = (((page.getRotation().angle % 360) + 360) % 360) / 90
  const [x2, y2] = [box.x + box.width, box.y + box.height]
  // From the page as it is shown, counted from its lower left corner, to the page as it is stored.
  const k = (turn % 2 ? box.height : box.width) / width
  const upright = [
    [k, 0, 0, k, box.x, box.y],
    [0, k, -k, 0, x2, box.y],
    [-k, 0, 0, -k, x2, y2],
    [0, -k, k, 0, box.x, y2],
  ][turn] as [number, number, number, number, number, number]

  // pdf-lib looks for these three once it has touched a page, and stops when they are missing.
  node.set(PDFName.of('Resources'), doc.context.obj({ Font: {}, XObject: {}, ExtGState: {} }))
  node.set(PDFName.of('Contents'), doc.context.obj([]))
  node.delete(PDFName.of('Group'))
  startAfresh(page)
  page.pushOperators(
    pushGraphicsState(),
    concatTransformationMatrix(...upright),
    pushGraphicsState(),
    concatTransformationMatrix(width, 0, 0, height, 0, 0),
    drawObject(node.newXObject('Page', image.ref)),
    popGraphicsState(),
  )
  // The layer measures down from the top of the stored page, which can differ from the height shown.
  const drop = page.getHeight() - height
  if (words.length)
    layer.draw(
      page,
      words.map((word) => ({ ...word, y: word.y + drop })),
    )
  page.pushOperators(popGraphicsState())
}
