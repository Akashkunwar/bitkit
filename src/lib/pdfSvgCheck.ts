/**
 * Page to SVG with a second look: the drawing is compared with the page as
 * pdf.js shows it. Where they differ, or where SVG has no way to say what the
 * page does, the SVG holds a sharp picture of the page instead of a wrong one.
 */
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { pageToSvg, svgFile } from './pdfSvg'
import { renderPageCanvas } from './pdfRaster'

/** Both are looked at this small, so that the edges of letters do not count. */
const LOOK = 160

/** How far two pictures of the same size are apart: the share of clearly different places. */
export function difference(one: ArrayLike<number>, two: ArrayLike<number>): number {
  let off = 0
  const places = Math.max(1, one.length / 4)
  for (let i = 0; i < one.length; i += 4) {
    const gap = Math.max(
      Math.abs(one[i] - two[i]),
      Math.abs(one[i + 1] - two[i + 1]),
      Math.abs(one[i + 2] - two[i + 2]),
    )
    if (gap > 40) off += 1
  }
  return off / places
}

/** More than this, and the drawing is not the page. */
export const TOO_DIFFERENT = 0.01

function smallView(source: CanvasImageSource, width: number, height: number): Uint8ClampedArray {
  const scale = LOOK / Math.max(width, height)
  const [w, h] = [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))]
  // In steps of a half, so that every dot has its say.
  let canvas = document.createElement('canvas')
  canvas.width = w * 4
  canvas.height = h * 4
  canvas.getContext('2d')!.drawImage(source, 0, 0, w * 4, h * 4)
  for (const step of [2, 1]) {
    const next = document.createElement('canvas')
    next.width = w * step
    next.height = h * step
    next.getContext('2d')!.drawImage(canvas, 0, 0, w * step, h * step)
    canvas = next
  }
  return canvas.getContext('2d')!.getImageData(0, 0, w, h).data
}

async function drawSvg(text: string): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' }))
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    return image
  } finally {
    URL.revokeObjectURL(url)
  }
}

export type SvgPage = {
  text: string
  /** True when the page is inside as a picture. */
  picture: boolean
}

/** `doc` draws the page, `shapes` is the same file opened with openForSvg. */
export async function pageSvg(doc: PDFDocumentProxy, shapes: PDFDocumentProxy, pageNumber: number): Promise<SvgPage> {
  // Rejects when a picture on the page cannot be read, in the words the tool already knows.
  const { width: w, height: h } = (await doc.getPage(pageNumber)).getViewport({ scale: 1 })
  const { canvas } = await renderPageCanvas(doc, pageNumber, Math.max(96, (LOOK * 4 * 72) / Math.max(w, h)), {
    verify: true,
  })
  const { width, height } = canvas
  try {
    const text = await pageToSvg(shapes, pageNumber)
    const image = await drawSvg(text)
    if (difference(smallView(canvas, width, height), smallView(image, width, height)) <= TOO_DIFFERENT)
      return { text, picture: false }
  } catch (err) {
    console.warn(`Page ${pageNumber} cannot be drawn as an SVG`, err)
  } finally {
    canvas.width = 0
    canvas.height = 0
  }
  const { canvas: sharp } = await renderPageCanvas(doc, pageNumber, 200, { verify: true })
  const url = sharp.toDataURL('image/png')
  sharp.width = 0
  sharp.height = 0
  return {
    text: svgFile(w, h, `<image width="${w}" height="${h}" preserveAspectRatio="none" href="${url}"/>`),
    picture: true,
  }
}
