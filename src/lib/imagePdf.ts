import { decodeImage } from './image/compress'
import { CANVAS_SAFE_MAX } from './image/limits'
import {
  MARGINS,
  placeImage,
  rotatedSize,
  targetPixels,
  type ImageFit,
  type Margin,
  type Orientation,
  type PageSize,
  type Rotation,
} from './pageLayout'
import { loadPdfLib } from './pdfLib'
import { cardCell, groupSheets, sheetFor, type PerPage } from './pictureSheets'

export type PdfImageInput = { file: Blob; rotation?: Rotation }
/** A whole PDF between the pictures. `pages`, counted from 0, takes only some of it. */
export type PdfFileInput = { pdf: Uint8Array; rotation?: Rotation; name?: string; pages?: number[] }

export type ImagesToPdfOptions = {
  pageSize: PageSize
  orientation: Orientation
  fit: ImageFit
  margin: Margin
  /** Page colour behind the image, as #rrggbb. */
  background: string
  /** JPEG quality 0–1 for photos. PNG sources stay lossless. */
  quality: number
  /** Cap embedded resolution; null keeps every source pixel. */
  dpi: number | null
  /** Pictures on one page. */
  perPage: PerPage
  /** Shows every picture as large as an ID card. */
  card: boolean
  /** Keeps JPEG files byte for byte where nothing has to be cut off them. */
  keep: boolean
  title?: string
  onProgress?: (done: number, total: number) => void
}

export const DEFAULT_IMAGE_PDF: ImagesToPdfOptions = {
  pageSize: 'a4',
  orientation: 'auto',
  fit: 'contain',
  margin: 'small',
  background: '#ffffff',
  quality: 0.9,
  dpi: 300,
  perPage: 1,
  card: false,
  keep: false,
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
  const n = m ? parseInt(m[1], 16) : 0xffffff
  return { r: ((n >> 16) & 255) / 255, g: ((n >> 8) & 255) / 255, b: (n & 255) / 255 }
}

function sourceSize(source: ImageBitmap | HTMLImageElement): { width: number; height: number } {
  const width = 'naturalWidth' in source && source.naturalWidth ? source.naturalWidth : source.width
  const height = 'naturalHeight' in source && source.naturalHeight ? source.naturalHeight : source.height
  return { width, height }
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Image encode failed.'))), type, quality)
  })
}

/**
 * Draws the rotated source, cropped to `crop` (in rotated pixel space), onto a
 * canvas of `out` size. Rotation is baked in here so pdf-lib never needs to
 * rotate a page, which some viewers handle inconsistently.
 */
function renderRotated(
  source: CanvasImageSource,
  natural: { width: number; height: number },
  rotation: Rotation,
  crop: { x: number; y: number; width: number; height: number },
  out: { width: number; height: number },
  opaque: string | null,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = out.width
  canvas.height = out.height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas is unavailable.')
  if (opaque) {
    ctx.fillStyle = opaque
    ctx.fillRect(0, 0, out.width, out.height)
  }
  ctx.imageSmoothingQuality = 'high'
  const scale = out.width / crop.width
  ctx.scale(scale, out.height / crop.height)
  ctx.translate(-crop.x, -crop.y)
  const rotated = rotatedSize(natural.width, natural.height, rotation)
  ctx.translate(rotated.width / 2, rotated.height / 2)
  ctx.rotate((rotation * Math.PI) / 180)
  ctx.drawImage(source, -natural.width / 2, -natural.height / 2)
  return canvas
}

/**
 * Builds one PDF from pictures and PDF files, in the order given.
 *
 * A JPEG goes in with its own bytes when `keep` is set, or when drawing it
 * afresh would only make the file bigger. Everything else is decoded, turned,
 * cropped for cover, made no larger than the chosen DPI and encoded again.
 * Screenshots (PNG) stay PNG so text in them stays crisp.
 */
export async function imagesToPdf(
  inputs: (Blob | PdfImageInput | PdfFileInput)[],
  options: Partial<ImagesToPdfOptions> = {},
): Promise<Uint8Array> {
  const opts = { ...DEFAULT_IMAGE_PDF, ...options }
  const items = inputs.map((input) => (input instanceof Blob ? { file: input } : input))
  if (!items.length) throw new Error('Add at least one image.')

  const [{ PDFDocument, rgb }, { drawJpeg, holdJpeg }] = await Promise.all([loadPdfLib(), import('./pdfJpeg')])
  const out = await PDFDocument.create()
  if (opts.title) out.setTitle(opts.title)
  out.setCreator('BitKit')
  out.setProducer('BitKit (pdf-lib)')
  const margin = MARGINS[opts.margin]
  const background = hexToRgb(opts.background)
  const whitePage = opts.background.toLowerCase() === '#ffffff'
  const files = items.some((item) => 'pdf' in item)
    ? await Promise.all([import('./pdfCarry'), import('./pdfArrange'), import('./pdfLoad')]).then(
        ([{ carryInto }, { applyLook }, { loadPdf }]) => ({ carry: carryInto(out), applyLook, loadPdf }),
      )
    : null

  let done = 0
  for (const group of groupSheets(items, (item) => 'file' in item, opts.perPage)) {
    const [first] = group
    if ('pdf' in first) {
      if (!files) continue
      const { doc } = await files.loadPdf(first.pdf)
      const wanted = first.pages ?? doc.getPageIndices()
      for (const page of await files.carry.copy(doc, wanted, { heading: first.name })) {
        out.addPage(page)
        await files.applyLook(page, { turn: (first.rotation ?? 0) / 90 })
      }
      done += 1
      opts.onProgress?.(done, items.length)
      continue
    }

    const pictures = group.flatMap((item) => ('file' in item ? [item] : []))
    // The page is chosen by the shape of all its pictures, so those are looked at first.
    const shapes: { width: number; height: number }[] = []
    if (pictures.length > 1) {
      for (const { file, rotation = 0 } of pictures) {
        const source = await decodeImage(file)
        const { width, height } = sourceSize(source)
        if ('close' in source) source.close()
        shapes.push(rotatedSize(width, height, rotation))
      }
    }
    let pdfPage: ReturnType<typeof out.addPage> | null = null
    let sheet: ReturnType<typeof sheetFor> | null = null

    for (const [slot, { file, rotation = 0 }] of pictures.entries()) {
      const source = await decodeImage(file)
      try {
        const natural = sourceSize(source)
        const rotated = rotatedSize(natural.width, natural.height, rotation)
        sheet ??= sheetFor(shapes.length ? shapes : [rotated], { ...opts, margin })
        if (!pdfPage) {
          pdfPage = out.addPage([sheet.width, sheet.height])
          if (!whitePage) {
            pdfPage.drawRectangle({
              x: 0,
              y: 0,
              width: sheet.width,
              height: sheet.height,
              color: rgb(background.r, background.g, background.b),
            })
          }
        }
        const cell = opts.card ? cardCell(sheet.cells[slot], rotated) : sheet.cells[slot]
        const { dest: inCell, crop } = placeImage(rotated.width, rotated.height, cell.width, cell.height, 0, opts.fit)
        const dest = { ...inCell, x: inCell.x + cell.x, y: inCell.y + cell.y }

        const whole = crop.width >= rotated.width - 0.5 && crop.height >= rotated.height - 0.5
        const own = whole ? new Uint8Array(await file.arrayBuffer()) : null
        if (own && opts.keep) {
          const held = await holdJpeg(out, own)
          if (held) {
            await drawJpeg(pdfPage, held, rotation, dest)
            continue
          }
        }

        let pixels = targetPixels(crop, dest, opts.pageSize === 'fit' && opts.perPage === 1 ? null : opts.dpi)
        const cap = Math.min(1, CANVAS_SAFE_MAX / Math.max(pixels.width, pixels.height))
        pixels = {
          width: Math.max(1, Math.round(pixels.width * cap)),
          height: Math.max(1, Math.round(pixels.height * cap)),
        }

        const lossless = file.type === 'image/png' || file.type === 'image/gif'
        const canvas = renderRotated(
          source as CanvasImageSource,
          natural,
          rotation,
          crop,
          pixels,
          lossless ? null : opts.background,
        )
        const encoded = await toBlob(canvas, lossless ? 'image/png' : 'image/jpeg', opts.quality)
        canvas.width = 0
        canvas.height = 0
        const held = own && own.length <= encoded.size ? await holdJpeg(out, own) : null
        if (held) {
          await drawJpeg(pdfPage, held, rotation, dest)
          continue
        }
        const bytes = new Uint8Array(await encoded.arrayBuffer())
        pdfPage.drawImage(lossless ? await out.embedPng(bytes) : await out.embedJpg(bytes), dest)
      } finally {
        if ('close' in source) source.close()
        done += 1
        opts.onProgress?.(done, items.length)
      }
    }
  }
  files?.carry.finish()
  return out.save()
}
