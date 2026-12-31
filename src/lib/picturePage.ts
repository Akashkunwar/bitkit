/** A photo or a scan as a PDF of one page, for joining it with other PDFs. */
import { CANVAS_SAFE_MAX } from './image/limits'
import { decodeImage } from './image/compress'
import { findTiff, parseTiff } from './exifTiff'
import { isExifSegment, stripJpeg, walkJpeg } from './exifStrip'
import { loadPdfLib } from './pdfLib'
import { pageForPicture } from './pdfInsert'

export type PageSize = { w: number; h: number }
export const A4: PageSize = { w: 595.28, h: 841.89 }

const sizeOf = (image: ImageBitmap | HTMLImageElement) =>
  'naturalWidth' in image
    ? { width: image.naturalWidth, height: image.naturalHeight }
    : { width: image.width, height: image.height }

function draw(image: ImageBitmap | HTMLImageElement, most: number): HTMLCanvasElement {
  const { width, height } = sizeOf(image)
  const scale = Math.min(1, most / Math.max(width, height, 1))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width * scale))
  canvas.height = Math.max(1, Math.round(height * scale))
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas is unavailable.')
  // Paper is white; see-through parts of a PNG would turn black.
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
  return canvas
}

const jpegOf = (canvas: HTMLCanvasElement, quality: number) =>
  new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Image encode failed.'))), 'image/jpeg', quality),
  )

/** The size of a picture the right way up, and a small copy to show. Throws when it cannot be read. */
export async function lookAtPicture(file: File): Promise<{ size: PageSize; thumb: Blob }> {
  const image = await decodeImage(file)
  try {
    const { width, height } = sizeOf(image)
    if (!width || !height) throw new Error('Could not decode this image.')
    return { size: { w: width, h: height }, thumb: await jpegOf(draw(image, 480), 0.8) }
  } finally {
    if ('close' in image) image.close()
  }
}

/**
 * How a JPEG that a PDF can hold just as it is lies (the EXIF number from 1 to
 * 8), or null for one that has to be drawn afresh, such as one with print colours.
 */
export function jpegLie(bytes: Uint8Array): number | null {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null
  const { segments, complete } = walkJpeg(bytes)
  if (!complete) return null
  const frame = segments.find(({ marker }) => marker >= 0xc0 && marker <= 0xc2)
  if (!frame || ![1, 3].includes(bytes[frame.payload + 5])) return null
  const exif = segments.find((segment) => isExifSegment(bytes, segment))
  if (!exif) return 1
  const block = bytes.subarray(exif.payload, exif.end)
  return parseTiff(block, findTiff(block))?.orientation ?? 1
}

/** True for a JPEG a PDF can hold just as it is: upright, and with the colours of a screen. */
export function fitsAsItIs(bytes: Uint8Array): boolean {
  return jpegLie(bytes) === 1
}

/** `page` is the paper to fit it on. Left out, the page gets the shape of the picture and the length of A4. */
export async function pictureToPdf(file: File, page?: PageSize): Promise<Uint8Array> {
  const { PDFDocument } = await loadPdfLib()
  const bytes = new Uint8Array(await file.arrayBuffer())
  const doc = await PDFDocument.create()
  let picture
  if (fitsAsItIs(bytes)) {
    // Without its hidden details, such as the place it was taken.
    picture = await doc.embedJpg(stripJpeg(bytes)).catch(() => undefined)
  }
  if (!picture) {
    const image = await decodeImage(file)
    try {
      const canvas = draw(image, CANVAS_SAFE_MAX / 2)
      picture = await doc.embedJpg(await (await jpegOf(canvas, 0.92)).arrayBuffer())
      canvas.width = 0
      canvas.height = 0
    } finally {
      if ('close' in image) image.close()
    }
  }
  const { width, height } = picture
  const scale = A4.h / Math.max(width, height)
  const { w, h, ...place } = page
    ? pageForPicture(page, picture)
    : { w: width * scale, h: height * scale, x: 0, y: 0, width: width * scale, height: height * scale }
  doc.addPage([w, h]).drawImage(picture, place)
  return doc.save()
}
