import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist'
import { CANVAS_SAFE_MAX } from './image/limits'
import { assertPageDrawn } from './pdfPageCheck'

export type RasterFormat = 'png' | 'jpeg' | 'webp'

export const RASTER_MIME: Record<RasterFormat, string> = {
  png: 'image/png',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
}

/** What PDF to images can save. TIFF and SVG are written by our own code, not by the browser. */
export type PictureFormat = RasterFormat | 'tiff' | 'svg'

export const PICTURE_EXT: Record<PictureFormat, string> = {
  png: 'png',
  jpeg: 'jpg',
  webp: 'webp',
  tiff: 'tif',
  svg: 'svg',
}

/**
 * Render scale for a target DPI. PDF user space is 72 units per inch, so 150
 * DPI is a scale of 150/72. The result is capped so neither side exceeds the
 * canvas limit browsers enforce — an A0 poster at 300 DPI would not fit.
 */
export function scaleForDpi(pageWidthPt: number, pageHeightPt: number, dpi: number): number {
  const scale = dpi / 72
  const longest = Math.max(pageWidthPt, pageHeightPt) * scale
  return longest > CANVAS_SAFE_MAX ? CANVAS_SAFE_MAX / Math.max(pageWidthPt, pageHeightPt) : scale
}

/** Output file name for a page, zero-padded so files sort in page order. */
export function pageFileName(base: string, pageNumber: number, pageCount: number, format: PictureFormat): string {
  const width = Math.max(2, String(pageCount).length)
  return `${base}-page-${String(pageNumber).padStart(width, '0')}.${PICTURE_EXT[format]}`
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Image encode failed.'))), type, quality)
  })
}

/** The browser has no way to write this kind of picture. */
export class CannotSave extends Error {
  constructor(readonly format: RasterFormat) {
    super(`This browser cannot save ${format.toUpperCase()} images. Pick PNG or JPEG instead.`)
    this.name = 'CannotSave'
  }
}

/** Saves a canvas as a picture and empties it, because Safari holds on to the memory until then. */
export async function encodeCanvas(canvas: HTMLCanvasElement, format: RasterFormat, quality: number): Promise<Blob> {
  try {
    const mime = RASTER_MIME[format]
    const blob = await canvasToBlob(canvas, mime, format === 'png' ? undefined : quality)
    // Safari silently falls back to PNG when it cannot encode WebP.
    if (blob.type && blob.type !== mime) throw new CannotSave(format)
    return blob
  } finally {
    canvas.width = 0
    canvas.height = 0
  }
}

/**
 * Drawings under way per page. A preview and an export can draw the same page
 * at once, and cleaning up after one throws away what the other still checks.
 */
const drawing = new WeakMap<PDFPageProxy, number>()

type DrawOptions = {
  /** Reject with a PageDrawError when a picture on the page could not be decoded. For anything that gets saved. */
  verify?: boolean
}

async function renderToCanvas(
  doc: PDFDocumentProxy,
  pageNumber: number,
  scale: number,
  { verify = false }: DrawOptions = {},
): Promise<HTMLCanvasElement> {
  const page = await doc.getPage(pageNumber)
  drawing.set(page, (drawing.get(page) ?? 0) + 1)
  try {
    const viewport = page.getViewport({ scale })
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.floor(viewport.width))
    canvas.height = Math.max(1, Math.floor(viewport.height))
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas is unavailable.')
    // Paper is white; without this, transparent PDFs become black JPEGs.
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    await page.render({ canvas, canvasContext: ctx, viewport }).promise
    if (verify) await assertPageDrawn(doc, page)
    return canvas
  } finally {
    const left = (drawing.get(page) ?? 1) - 1
    drawing.set(page, left)
    if (!left) page.cleanup()
  }
}

/** Renders one page as an image file at the given DPI. Rejects with a PageDrawError rather than return a page with a gap. */
export async function renderPageImage(
  doc: PDFDocumentProxy,
  pageNumber: number,
  options: { format: RasterFormat; dpi: number; quality: number },
): Promise<Blob> {
  const page = await doc.getPage(pageNumber)
  const base = page.getViewport({ scale: 1 })
  const scale = scaleForDpi(base.width, base.height, options.dpi)
  const canvas = await renderToCanvas(doc, pageNumber, scale, { verify: true })
  return encodeCanvas(canvas, options.format, options.quality)
}

/** The rendered page plus the PDF-point → pixel scale, so overlays can be painted on it. */
export async function renderPageCanvas(
  doc: PDFDocumentProxy,
  pageNumber: number,
  dpi: number,
  options?: DrawOptions,
): Promise<{ canvas: HTMLCanvasElement; scale: number }> {
  const page = await doc.getPage(pageNumber)
  const base = page.getViewport({ scale: 1 })
  const scale = scaleForDpi(base.width, base.height, dpi)
  return { canvas: await renderToCanvas(doc, pageNumber, scale, options), scale }
}

/** A small preview of one page, as an object URL the caller must revoke. */
export async function renderPageThumb(doc: PDFDocumentProxy, pageNumber: number, width = 220): Promise<string> {
  const page = await doc.getPage(pageNumber)
  const base = page.getViewport({ scale: 1 })
  const canvas = await renderToCanvas(doc, pageNumber, (width * (window.devicePixelRatio > 1 ? 1.5 : 1)) / base.width)
  const blob = await canvasToBlob(canvas, 'image/jpeg', 0.8)
  return URL.createObjectURL(blob)
}
