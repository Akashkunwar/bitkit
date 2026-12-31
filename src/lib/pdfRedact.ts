/**
 * Permanent PDF redaction.
 *
 * A rectangle drawn on top of text can be deleted, and the words copied out
 * from underneath. So every page with a redact box becomes a picture of
 * itself, boxes and other marks included, and its text layer is gone. Pages
 * without a box are copied unchanged and stay selectable.
 */
import type { PDFDocumentProxy } from 'pdfjs-dist'
import {
  exportPdf,
  hasRedaction,
  lettersBeyondLatin,
  type Annotation,
  type ImageAnnotation,
  type PagePicture,
  type PageState,
} from './pdfEdit'
import { destroyPdfJs, openPdf } from './pdfJs'
import { arrowHead } from './pdfMarks'
import { textShapes, type TextShape } from './pdfFonts'
import { assertPageDrawn, isPageDrawError, PageDrawError } from './pdfPageCheck'
import { scaleForDpi } from './pdfRaster'
import { buildEditedPages, rewritePage } from './pdfTextEdit'

export type RedactRect = { x: number; y: number; w: number; h: number }

export function rectsOverlap(a: RedactRect, b: RedactRect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y
}

/** Sharp enough to print, and an A4 page stays under 4 megapixels. */
const FLATTEN_DPI = 200
/** Safari hands back an empty canvas above this many pixels. */
const MAX_PIXELS = 16_000_000
/** Above this a page is likely a photo or scan, where JPEG is far smaller. */
const PNG_LIMIT = 1_500_000

type Pictures = ReadonlyMap<string, CanvasImageSource>
/** Lines of text Helvetica cannot draw, as shapes: the same ones a page that stays text gets. */
type Shapes = ReadonlyMap<string, TextShape[]>

/**
 * Paints marks in the order they were drawn, exactly as the editor shows them.
 * Boxes grow to whole pixels, so no soft edge lets the letters through.
 */
export function paintAnnotations(
  ctx: CanvasRenderingContext2D,
  annotations: Annotation[],
  scale: number,
  pictures: Pictures,
  shapes: Shapes = new Map(),
): void {
  for (const ann of annotations) {
    // These are not ink. They are put on the picture afterwards, so they still open.
    if (ann.kind === 'link' || ann.kind === 'note') continue
    ctx.save()
    if (ann.kind === 'redact') {
      const left = Math.floor(ann.x * scale)
      const top = Math.floor(ann.y * scale)
      ctx.fillStyle = '#000000'
      ctx.fillRect(left, top, Math.ceil((ann.x + ann.w) * scale) - left, Math.ceil((ann.y + ann.h) * scale) - top)
    } else if (ann.kind === 'whiteout' || ann.kind === 'highlight') {
      ctx.globalAlpha = ann.opacity
      ctx.fillStyle = ann.color
      ctx.fillRect(ann.x * scale, ann.y * scale, ann.w * scale, ann.h * scale)
    } else if (ann.kind === 'pen') {
      ctx.strokeStyle = ann.color
      ctx.lineWidth = ann.width * scale
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.beginPath()
      ann.points.forEach((p, i) => (i ? ctx.lineTo(p.x * scale, p.y * scale) : ctx.moveTo(p.x * scale, p.y * scale)))
      ctx.stroke()
    } else if (ann.kind === 'shape') {
      const area = [ann.x * scale, ann.y * scale, ann.w * scale, ann.h * scale] as const
      ctx.beginPath()
      if (ann.shape === 'box') ctx.rect(...area)
      else ctx.ellipse(area[0] + area[2] / 2, area[1] + area[3] / 2, area[2] / 2, area[3] / 2, 0, 0, Math.PI * 2)
      if (ann.fill) {
        ctx.fillStyle = ann.fill
        ctx.fill()
      }
      ctx.strokeStyle = ann.color
      ctx.lineWidth = ann.width * scale
      ctx.stroke()
    } else if (ann.kind === 'line') {
      ctx.strokeStyle = ann.color
      ctx.fillStyle = ann.color
      ctx.lineWidth = ann.width * scale
      ctx.lineCap = ann.style === 'line' || ann.style === 'arrow' ? 'round' : 'butt'
      for (const [from, to] of ann.lines) {
        const head = ann.style === 'arrow' ? arrowHead(from, to, ann.width) : null
        const end = head ? head.neck : to
        ctx.beginPath()
        ctx.moveTo(from.x * scale, from.y * scale)
        ctx.lineTo(end.x * scale, end.y * scale)
        ctx.stroke()
        if (!head) continue
        ctx.beginPath()
        for (const p of head.points) ctx.lineTo(p.x * scale, p.y * scale)
        ctx.fill()
      }
    } else {
      ctx.translate(ann.x * scale, ann.y * scale)
      ctx.rotate(((ann.turn ?? 0) * Math.PI) / 180)
      if (ann.kind === 'text') {
        ctx.fillStyle = ann.color
        const lines = shapes.get(ann.text)
        if (lines) {
          ctx.scale((ann.size * scale) / 1000, (ann.size * scale) / 1000)
          for (const [i, { path }] of lines.entries()) {
            ctx.translate(0, i ? 1250 : 1000)
            ctx.fill(new Path2D(path))
          }
        } else {
          ctx.font = `${ann.size * scale}px Helvetica, Arial, sans-serif`
          ann.text.split('\n').forEach((line, i) => ctx.fillText(line, 0, ann.size * (1 + i * 1.25) * scale))
        }
      } else {
        const picture = pictures.get(ann.dataUrl)
        if (!picture) throw new Error('A picture or signature could not be drawn. Remove it and place it again.')
        ctx.drawImage(picture, 0, 0, ann.w * scale, ann.h * scale)
      }
    }
    ctx.restore()
  }
}

async function loadPictures(annotations: Annotation[]): Promise<Pictures> {
  const urls = new Set(annotations.filter((a): a is ImageAnnotation => a.kind === 'image').map((a) => a.dataUrl))
  const loaded = new Map<string, CanvasImageSource>()
  for (const url of urls) {
    const image = new Image()
    image.src = url
    await image.decode()
    loaded.set(url, image)
  }
  return loaded
}

async function loadShapes(state: PageState): Promise<Shapes> {
  const texts = lettersBeyondLatin([state])
  return new Map(await Promise.all(texts.map(async (text) => [text, await textShapes(text)] as const)))
}

async function encode(canvas: HTMLCanvasElement, type: 'png' | 'jpeg'): Promise<Uint8Array> {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, `image/${type}`, 0.9))
  if (!blob) throw new Error('This page is too large for this device to redact.')
  return new Uint8Array(await blob.arrayBuffer())
}

/** Draws one page the way the editor shows it, turned by the visitor's rotation, with its marks burned in. */
export async function flattenPage(doc: PDFDocumentProxy, state: PageState): Promise<PagePicture> {
  const page = await doc.getPage(state.sourceIndex + 1)
  const rotation = (page.rotate + state.rotation) % 360
  const { width, height } = page.getViewport({ scale: 1, rotation })
  const scale = Math.min(scaleForDpi(width, height, FLATTEN_DPI), Math.sqrt(MAX_PIXELS / (width * height)))
  const viewport = page.getViewport({ scale, rotation })
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(viewport.width))
  canvas.height = Math.max(1, Math.round(viewport.height))
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas is unavailable.')
  try {
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    await page.render({ canvas, canvasContext: ctx, viewport }).promise
    await assertPageDrawn(doc, page)
    const [pictures, shapes] = await Promise.all([loadPictures(state.annotations), loadShapes(state)])
    paintAnnotations(ctx, state.annotations, scale, pictures, shapes)
    const png = await encode(canvas, 'png')
    if (png.length > PNG_LIMIT) {
      const jpeg = await encode(canvas, 'jpeg')
      if (jpeg.length < png.length / 2) return { bytes: jpeg, type: 'jpeg', width, height }
    }
    return { bytes: png, type: 'png', width, height }
  } finally {
    canvas.width = 0
    canvas.height = 0
  }
}

/** The edited file, with every page that has a redact box saved as a picture. `doc` is the same file, open in pdf.js. */
export async function exportEditedPdf(
  source: Uint8Array,
  pages: PageState[],
  doc: PDFDocumentProxy,
): Promise<Uint8Array> {
  // A page with changed words and a black box is drawn from a copy that already has the new words.
  const both = await buildEditedPages(source, doc, pages.filter(hasRedaction))
  const copy = both ? await openPdf(both.bytes) : null
  const flatten = async (page: PageState): Promise<PagePicture> => {
    const place = page.edits?.length ? both?.index.get(page.edits) : undefined
    if (!copy || place === undefined) return flattenPage(doc, page)
    try {
      return await flattenPage(copy, { ...page, sourceIndex: place })
    } catch (err) {
      throw isPageDrawError(err) ? new PageDrawError(err.problem, [page.sourceIndex + 1]) : err
    }
  }
  try {
    return await exportPdf(source, pages, flatten, async (out, page, state) => {
      return (await rewritePage(out, page, doc, state.sourceIndex, state.edits!)).old
    })
  } finally {
    void destroyPdfJs(copy)
  }
}
