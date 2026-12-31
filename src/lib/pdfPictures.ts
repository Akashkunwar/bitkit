/** The pages of one PDF as picture files: one for each page, one long picture, or one TIFF with all pages. */
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { canvasRoom } from './canvasRoom'
import { destroyPdfJs, openPdf } from './pdfJs'
import { isPageDrawError } from './pdfPageCheck'
import {
  encodeCanvas,
  pageFileName,
  PICTURE_EXT,
  renderPageCanvas,
  renderPageImage,
  type PictureFormat,
} from './pdfRaster'
import type * as TiffWrite from './tiffWrite'
import type { TiffInk, TiffPage } from './tiffWrite'

/** `book` is one file with every page in it, which only TIFF can be. */
export type Layout = 'pages' | 'long' | 'book'

export type PictureOptions = {
  format: PictureFormat
  layout: Layout
  dpi: number
  /** From 0 to 1, for JPEG and WebP. */
  quality: number
  ink: TiffInk
}

export type PictureResult = {
  files: File[]
  /** Left out, because a picture on them could not be read. */
  unreadable: number[]
  /** Pages that an SVG could only hold as a picture. */
  asPicture: number[]
  /** Set when one long picture had to be drawn less sharply than asked. */
  lowered?: number
}

type Size = { width: number; height: number }

/** The longest side each kind of file can have. */
const LONGEST: Partial<Record<PictureFormat, number>> = { jpeg: 65_500, webp: 16_383 }
/** More dots than this and the tab of a phone, or the reader of the picture, gives up. */
const MOST_DOTS = 100_000_000
const MOST_DOTS_PHONE = 40_000_000

/**
 * How many dots a point gets when pages are put under each other, or less than
 * asked when the picture would be larger than the browser or the file can hold.
 */
export function longScale(
  sizes: Size[],
  dpi: number,
  format: PictureFormat,
  most: number = MOST_DOTS,
  room: (width: number, height: number) => number = canvasRoom,
): number {
  const wide = Math.max(...sizes.map((size) => size.width))
  const tall = sizes.reduce((sum, size) => sum + size.height, 0)
  const wanted = dpi / 72
  let scale = Math.min(wanted, Math.sqrt(most / (wide * tall)), (LONGEST[format] ?? 100_000) / Math.max(wide, tall))
  // Asked in steps, since a browser only says yes or no.
  for (let tries = 0; tries < 12; tries += 1) {
    if (room(wide * scale, tall * scale) === 1) return scale
    scale *= 0.85
  }
  return scale * room(wide * scale, tall * scale)
}

const wrap = (parts: BlobPart[], name: string, type: string) => new File(parts, name, { type })

function tiffOf(canvas: HTMLCanvasElement, dpi: number, ink: TiffInk, write: typeof TiffWrite): TiffPage {
  const { width, height } = canvas
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas is unavailable.')
  const { data } = ctx.getImageData(0, 0, width, height)
  canvas.width = 0
  canvas.height = 0
  return write.tiffPage(data, width, height, dpi, ink)
}

async function longPicture(
  doc: PDFDocumentProxy,
  pages: { page: number; size: Size }[],
  scale: number,
  drawn: (page: number, err?: unknown) => void,
): Promise<HTMLCanvasElement | null> {
  const long = document.createElement('canvas')
  const wide = Math.max(...pages.map(({ size }) => size.width))
  long.width = Math.max(1, Math.round(wide * scale))
  long.height = Math.max(1, Math.round(pages.reduce((sum, { size }) => sum + size.height, 0) * scale))
  const ctx = long.getContext('2d')
  if (!ctx) throw new Error('Canvas is unavailable.')
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, long.width, long.height)
  let top = 0
  for (const { page, size } of pages) {
    try {
      const { canvas } = await renderPageCanvas(doc, page, scale * 72, { verify: true })
      const [w, h] = [size.width * scale, size.height * scale]
      ctx.drawImage(canvas, Math.round((long.width - w) / 2), Math.round(top), Math.round(w), Math.ceil(h))
      canvas.width = 0
      canvas.height = 0
      top += h
      drawn(page)
    } catch (err) {
      drawn(page, err)
    }
  }
  if (top > 0 && Math.round(top) < long.height) {
    // A page was left out, so the empty foot goes.
    const kept = ctx.getImageData(0, 0, long.width, Math.round(top))
    long.height = Math.round(top)
    ctx.putImageData(kept, 0, 0)
  }
  return top > 0 ? long : null
}

/** Several drawings under each other, as one. Each keeps its own names, so nothing gets mixed up. */
export function stackSvg(drawings: { text: string; size: Size }[]): string {
  const wide = Math.max(...drawings.map(({ size }) => size.width))
  let top = 0
  const parts = drawings.map(({ text, size }) => {
    const inner = text.trim().replace(/^<svg [^>]*?viewBox="([^"]*)">/, (_, box: string) => {
      const at = `x="${(wide - size.width) / 2}" y="${top}"`
      return `<svg ${at} width="${size.width}" height="${size.height}" viewBox="${box}">`
    })
    top += size.height
    return inner
  })
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${wide}pt" height="${top}pt" viewBox="0 0 ${wide} ${top}">${parts.join('')}</svg>\n`
}

export async function pdfPictures(
  source: { bytes: Uint8Array; password?: string; base: string },
  pages: number[],
  options: PictureOptions,
  { signal, onProgress }: { signal?: AbortSignal; onProgress?: (done: number, total: number) => void } = {},
): Promise<PictureResult> {
  const { format, dpi, quality, ink } = options
  const layout = options.layout === 'book' && format !== 'tiff' ? 'pages' : options.layout
  const { bytes, password, base } = source
  const doc = await openPdf(bytes, password)
  let shapes: PDFDocumentProxy | null = null
  const result: PictureResult = { files: [], unreadable: [], asPicture: [] }
  let done = 0
  /** Counts a page. One that cannot be read is left out, and anything else stops the work. */
  const drawn = (page: number, err?: unknown) => {
    signal?.throwIfAborted()
    if (err !== undefined) {
      if (!isPageDrawError(err) || err.problem === 'offline') throw err
      result.unreadable.push(page)
    }
    done += 1
    onProgress?.(done, pages.length)
  }
  try {
    signal?.throwIfAborted()
    const nameOf = (page: number) => pageFileName(base, page, doc.numPages, format)
    const ending = PICTURE_EXT[format]
    const whole = pages.length === 1 ? nameOf(pages[0]) : `${base}.${ending}`
    const sizeOf = async (page: number): Promise<Size> => {
      const { width, height } = (await doc.getPage(page)).getViewport({ scale: 1 })
      return { width, height }
    }

    if (format === 'svg') {
      const [{ openForSvg }, { pageSvg }] = await Promise.all([import('./pdfSvg'), import('./pdfSvgCheck')])
      shapes = await openForSvg(bytes, password)
      const drawings: { text: string; size: Size }[] = []
      for (const page of pages) {
        try {
          const { text, picture } = await pageSvg(doc, shapes, page)
          if (picture) result.asPicture.push(page)
          if (layout === 'long') drawings.push({ text, size: await sizeOf(page) })
          else result.files.push(wrap([text], nameOf(page), 'image/svg+xml'))
          drawn(page)
        } catch (err) {
          drawn(page, err)
        }
      }
      if (drawings.length) result.files.push(wrap([stackSvg(drawings)], whole, 'image/svg+xml'))
      return result
    }

    const tiff = format === 'tiff' ? await import('./tiffWrite') : null
    if (layout === 'long') {
      const sized: { page: number; size: Size }[] = []
      for (const page of pages) sized.push({ page, size: await sizeOf(page) })
      const phone = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
      const scale = longScale(
        sized.map(({ size }) => size),
        dpi,
        format,
        phone ? MOST_DOTS_PHONE : MOST_DOTS,
      )
      if (scale < (dpi / 72) * 0.99) result.lowered = Math.round(scale * 72)
      const canvas = await longPicture(doc, sized, scale, drawn)
      if (!canvas) return result
      if (tiff) {
        const page = tiffOf(canvas, scale * 72, ink, tiff)
        result.files.push(wrap(tiff.writeTiff([page]), whole, 'image/tiff'))
      } else if (format !== 'tiff') {
        const blob = await encodeCanvas(canvas, format, quality)
        result.files.push(wrap([blob], whole, blob.type))
      }
      signal?.throwIfAborted()
      return result
    }

    const book: TiffPage[] = []
    for (const page of pages) {
      try {
        if (tiff) {
          const { canvas, scale } = await renderPageCanvas(doc, page, dpi, { verify: true })
          const packed = tiffOf(canvas, scale * 72, ink, tiff)
          if (layout === 'book') book.push(packed)
          else result.files.push(wrap(tiff.writeTiff([packed]), nameOf(page), 'image/tiff'))
        } else if (format !== 'tiff') {
          const blob = await renderPageImage(doc, page, { format, dpi, quality })
          result.files.push(wrap([blob], nameOf(page), blob.type))
        }
        drawn(page)
      } catch (err) {
        drawn(page, err)
      }
    }
    if (tiff && book.length) result.files.push(wrap(tiff.writeTiff(book), whole, 'image/tiff'))
    return result
  } finally {
    await destroyPdfJs(doc)
    await destroyPdfJs(shapes)
  }
}
