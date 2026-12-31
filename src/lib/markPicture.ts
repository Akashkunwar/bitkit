/** A logo or a photo made ready to be drawn into a PDF. */
import { decodeImage } from './image/compress'
import { stripJpeg } from './exifStrip'
import { fitsAsItIs } from './picturePage'
import type { MarkPicture } from './stamp'

/** Sharp enough for a mark across a whole A4 page. */
const MOST = 2000

export type OpenedMark = MarkPicture & { name: string; width: number; height: number }

/** See-through parts stay see-through. A JPEG goes in as it is, without its hidden details. */
export async function openMarkPicture(file: File): Promise<OpenedMark> {
  const image = await decodeImage(file)
  try {
    const natural =
      'naturalWidth' in image
        ? { width: image.naturalWidth, height: image.naturalHeight }
        : { width: image.width, height: image.height }
    // An SVG without a size of its own.
    const width = natural.width || 600
    const height = natural.height || 600
    const bytes = new Uint8Array(await file.arrayBuffer())
    if (Math.max(width, height) <= MOST && fitsAsItIs(bytes))
      return { name: file.name, width, height, kind: 'jpg', bytes: stripJpeg(bytes) }
    const vector = /svg/i.test(file.type) || /\.svg$/i.test(file.name)
    const scale = vector ? MOST / 2 / Math.max(width, height) : Math.min(1, MOST / Math.max(width, height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(width * scale))
    canvas.height = Math.max(1, Math.round(height * scale))
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas is unavailable.')
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
    canvas.width = 0
    canvas.height = 0
    if (!blob) throw new Error('Image encode failed.')
    return { name: file.name, width, height, kind: 'png', bytes: new Uint8Array(await blob.arrayBuffer()) }
  } finally {
    if ('close' in image) image.close()
  }
}
