/**
 * Canvas glue shared by the pixel tools (Photo editor, Photo filters, Remove
 * white or green background, Sprite & grid): decode a file to a capped canvas,
 * read and write RGBA buffers, and encode. The maths itself lives in
 * photoFilters, colorKey, and sheets.
 */
import { decodeImage } from './image/compress'
import { CANVAS_SAFE_MAX, stageDownscale } from './image/limits'
import { zipStore, type ZipEntry } from './zip'

export type Pixels = { data: Uint8ClampedArray; width: number; height: number }

export type Decoded = {
  canvas: HTMLCanvasElement
  width: number
  height: number
  /** Size of the file before any downscale. */
  fullWidth: number
  fullHeight: number
  /** True when the file was larger than the browser's safe canvas size. */
  capped: boolean
}

function context(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('Canvas is unavailable in this browser.')
  return ctx
}

/** Decodes a file onto a canvas no larger than `maxSide` on its long side. */
export async function decodeToCanvas(file: Blob, maxSide = CANVAS_SAFE_MAX): Promise<Decoded> {
  const source = await decodeImage(file)
  try {
    const fullWidth = 'naturalWidth' in source && source.naturalWidth ? source.naturalWidth : source.width
    const fullHeight = 'naturalHeight' in source && source.naturalHeight ? source.naturalHeight : source.height
    if (!fullWidth || !fullHeight) throw new Error('This image has no pixels to work with.')
    const size = stageDownscale(fullWidth, fullHeight, Math.min(maxSide, CANVAS_SAFE_MAX))
    const canvas = document.createElement('canvas')
    canvas.width = size.width
    canvas.height = size.height
    const ctx = context(canvas)
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(source as CanvasImageSource, 0, 0, size.width, size.height)
    return {
      canvas,
      width: size.width,
      height: size.height,
      fullWidth,
      fullHeight,
      capped: Math.max(fullWidth, fullHeight) > CANVAS_SAFE_MAX,
    }
  } finally {
    if ('close' in source) source.close()
  }
}

export function canvasPixels(canvas: HTMLCanvasElement): Pixels {
  const image = context(canvas).getImageData(0, 0, canvas.width, canvas.height)
  return { data: image.data, width: canvas.width, height: canvas.height }
}

/** Draws pixels onto `target` (resized to fit) or a new canvas. */
export function pixelsToCanvas(pixels: Pixels, target?: HTMLCanvasElement): HTMLCanvasElement {
  const canvas = target ?? document.createElement('canvas')
  canvas.width = pixels.width
  canvas.height = pixels.height
  const copy = new Uint8ClampedArray(pixels.data.length)
  copy.set(pixels.data)
  context(canvas).putImageData(new ImageData(copy, pixels.width, pixels.height), 0, 0)
  return canvas
}

export type OutMime = 'image/png' | 'image/jpeg' | 'image/webp'

/**
 * Encodes a canvas. JPEG has no alpha, so transparent areas go on `matte`
 * (white by default) instead of turning black.
 */
export function encodeCanvas(
  canvas: HTMLCanvasElement,
  mime: OutMime,
  quality = 0.92,
  matte = '#ffffff',
): Promise<Blob> {
  let source = canvas
  if (mime === 'image/jpeg') {
    source = document.createElement('canvas')
    source.width = canvas.width
    source.height = canvas.height
    const ctx = context(source)
    ctx.fillStyle = matte
    ctx.fillRect(0, 0, source.width, source.height)
    ctx.drawImage(canvas, 0, 0)
  }
  return new Promise<Blob>((resolve, reject) => {
    source.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('The browser could not encode this image.'))),
      mime,
      mime === 'image/png' ? undefined : quality,
    )
  })
}

export function pixelsToBlob(pixels: Pixels, mime: OutMime = 'image/png', quality = 0.92): Promise<Blob> {
  return encodeCanvas(pixelsToCanvas(pixels), mime, quality)
}

/** Lets the browser paint between heavy steps. */
export function nextFrame(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0))
}

/** A stored (uncompressed) ZIP; images are already compressed. */
export function zipBlob(entries: ZipEntry[]): Blob {
  const zip = zipStore(entries)
  return new Blob([zip.slice().buffer as ArrayBuffer], { type: 'application/zip' })
}

export async function blobBytes(blob: Blob): Promise<Uint8Array> {
  return new Uint8Array(await blob.arrayBuffer())
}
