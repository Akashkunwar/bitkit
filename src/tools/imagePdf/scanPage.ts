/** The browser side of scanning paper: photos in, flat pages out. */
import { decodeImage } from '../../lib/image/compress'
import { FINE_SIZE, LOOK_SIZE, findPaper, refinePaper, type Quad } from '../../lib/paperEdges'
import { cleanPaper, flatSize, flatten, type Look } from '../../lib/paperFlat'

/** What a scanned page was made from, so that it can be corrected later. */
export type ScanSource = {
  photo: File
  /** Null when nobody has looked for the sheet yet. */
  quad: Quad | null
  look: Look
}

export const WHOLE: Quad = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
]

/** More pixels than this do not make the page sharper, but can end the tab on a phone. */
const MOST = 4096

type Drawable = CanvasImageSource & { width: number; height: number }

function context(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('Canvas is unavailable.')
  return ctx
}

export function shrunk(source: CanvasImageSource, width: number, height: number, most: number): HTMLCanvasElement {
  const scale = Math.min(1, most / Math.max(width, height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width * scale))
  canvas.height = Math.max(1, Math.round(height * scale))
  const ctx = context(canvas)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height)
  return canvas
}

const pixelsOf = (canvas: HTMLCanvasElement) => context(canvas).getImageData(0, 0, canvas.width, canvas.height)

/** The photo the right way up. */
export async function openPhoto(photo: File): Promise<HTMLCanvasElement> {
  const image = await decodeImage(photo)
  try {
    const { width, height } =
      'naturalWidth' in image
        ? { width: image.naturalWidth, height: image.naturalHeight }
        : { width: image.width, height: image.height }
    if (!width || !height) throw new Error('Could not decode this image.')
    return shrunk(image as Drawable, width, height, MOST)
  } finally {
    if ('close' in image) image.close()
  }
}

/** Fast enough for a moving picture. */
export function glance(source: CanvasImageSource, width: number, height: number): Quad | null {
  return findPaper(pixelsOf(shrunk(source, width, height, LOOK_SIZE)))
}

export function findOnPhoto(photo: HTMLCanvasElement): Quad | null {
  // In two steps: a big jump down in one go leaves grain that looks like edges.
  const fine = shrunk(photo, photo.width, photo.height, FINE_SIZE)
  const rough = glance(fine, fine.width, fine.height)
  return rough && refinePaper(pixelsOf(fine), rough)
}

/** `most` limits the longer side, for a quick look. */
export async function flatPage(
  photo: HTMLCanvasElement,
  quad: Quad,
  look: Look,
  most?: number,
): Promise<HTMLCanvasElement> {
  const full = flatSize(quad, photo.width, photo.height)
  const source = most ? shrunk(photo, photo.width, photo.height, most * 1.6) : photo
  const scale = most ? Math.min(1, most / Math.max(full.width, full.height)) : 1
  const page = await flatten(pixelsOf(source), quad, {
    width: Math.max(8, Math.round(full.width * scale)),
    height: Math.max(8, Math.round(full.height * scale)),
  })
  await cleanPaper(page, look)
  const canvas = document.createElement('canvas')
  canvas.width = page.width
  canvas.height = page.height
  context(canvas).putImageData(
    new ImageData(page.data as Uint8ClampedArray<ArrayBuffer>, page.width, page.height),
    0,
    0,
  )
  return canvas
}

export async function pageFile(photo: HTMLCanvasElement, { photo: from, quad, look }: ScanSource): Promise<File> {
  const canvas = await flatPage(photo, quad ?? WHOLE, look)
  // Two colours pack best without loss.
  const type = look === 'ink' ? 'image/png' : 'image/jpeg'
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.9))
  canvas.width = 0
  if (!blob) throw new Error('Image encode failed.')
  const base = from.name.replace(/\.[^.]+$/, '') || 'scan'
  return new File([blob], `${base}.${look === 'ink' ? 'png' : 'jpg'}`, { type, lastModified: from.lastModified })
}

type StillCamera = { takePhoto: () => Promise<Blob> }

/** The best still the camera gives: its own photo where the browser allows that, otherwise the moving picture. */
export async function takeStill(video: HTMLVideoElement, track: MediaStreamTrack, name: string): Promise<File> {
  const Capture = (window as { ImageCapture?: new (track: MediaStreamTrack) => StillCamera }).ImageCapture
  if (Capture) {
    const photo = await Promise.race([
      new Capture(track).takePhoto().catch(() => null),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 4000)),
    ])
    if (photo?.size) return new File([photo], `${name}.jpg`, { type: photo.type || 'image/jpeg' })
  }
  if (!video.videoWidth) throw new Error('The camera gave no picture.')
  const canvas = shrunk(video, video.videoWidth, video.videoHeight, MOST)
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.95))
  if (!blob) throw new Error('Image encode failed.')
  return new File([blob], `${name}.jpg`, { type: 'image/jpeg' })
}
