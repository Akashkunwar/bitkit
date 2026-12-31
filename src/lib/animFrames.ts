/** Opens an animated GIF, WebP or PNG as separate pictures, each as the browser would show it. */
import { readApng } from './apng'
import type { AnimatedPart } from './animParts'
import { readAnimatedWebp } from './animWebp'
import { canvasToBlob } from './canvasPaint'
import { compositeGif, effectiveDelayMs, playsFromLoopCount } from './gifDecode'
import { openGif } from './gifJobs'
import { decodeImage } from './image/compress'

export type OpenedAnimation = {
  /** One PNG for each frame. */
  files: File[]
  delays: number[]
  /** Frames in the file, which may be more than were taken. */
  total: number
  plays: number
  width: number
  height: number
  /** Some of the first frame can be seen through. */
  seeThrough: boolean
}

const LARGEST = 4096 * 4096

/** Could this file move? By its name or type, without reading it. */
export const mayMove = (file: File): boolean =>
  /^image\/(gif|webp|png|apng)$/.test(file.type) || /\.(gif|webp|png|apng)$/i.test(file.name)

type Shown = { canvas: HTMLCanvasElement; ms: number }

function stage(width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('')
  return { canvas, ctx }
}

async function* playParts(width: number, height: number, frames: AnimatedPart[]): AsyncGenerator<Shown> {
  const { canvas, ctx } = stage(width, height)
  for (const [at, { still, left, top, width: w, height: h, over, after, ms }] of frames.entries()) {
    const saved = after === 'back' && at ? ctx.getImageData(0, 0, width, height) : null
    const image = await decodeImage(still)
    if (!over) ctx.clearRect(left, top, w, h)
    ctx.drawImage(image, left, top)
    if ('close' in image) image.close()
    yield { canvas, ms: ms < 20 ? 100 : ms }
    if (saved) ctx.putImageData(saved, 0, 0)
    else if (after !== 'keep') ctx.clearRect(left, top, w, h)
  }
}

/** Null when the picture does not move, or cannot be read as one that does. */
export async function openAnimation(
  file: File,
  most: number,
  signal?: AbortSignal,
  onProgress?: (done: number) => void,
): Promise<OpenedAnimation | null> {
  const buffer = await file.arrayBuffer()
  const bytes = new Uint8Array(buffer)
  let source: { width: number; height: number; plays: number; total: number; shown: AsyncGenerator<Shown> }
  if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) {
    const gif = await openGif(buffer, signal)
    if (gif.frames.length < 2) return null
    source = {
      width: gif.width,
      height: gif.height,
      plays: playsFromLoopCount(gif.loopCount),
      total: gif.frames.length,
      shown: (async function* () {
        const { canvas, ctx } = stage(gif.width, gif.height)
        const image = ctx.createImageData(gif.width, gif.height)
        let at = 0
        for (const rgba of compositeGif(gif)) {
          image.data.set(rgba)
          ctx.putImageData(image, 0, 0)
          yield { canvas, ms: effectiveDelayMs(gif.frames[at].delayCs) }
          at += 1
        }
      })(),
    }
  } else {
    const parts = readAnimatedWebp(bytes) ?? readApng(bytes)
    if (!parts || parts.frames.length < 2) return null
    source = {
      width: parts.width,
      height: parts.height,
      plays: parts.plays,
      total: parts.frames.length,
      shown: playParts(parts.width, parts.height, parts.frames),
    }
  }
  const { width, height, plays, total } = source
  if (width * height > LARGEST) throw new Error('')
  const take = Math.min(most, total)
  const base = file.name.replace(/\.[^.]+$/, '') || 'frame'
  const digits = Math.max(2, String(total).length)
  const files: File[] = []
  const delays: number[] = []
  let seeThrough = false
  for await (const { canvas, ms } of source.shown) {
    if (!files.length) {
      const pixels = canvas.getContext('2d')!.getImageData(0, 0, width, height).data
      for (let p = 3; p < pixels.length && !seeThrough; p += 4) seeThrough = pixels[p] < 128
    }
    const name = `${base} ${String(files.length + 1).padStart(digits, '0')}.png`
    files.push(new File([await canvasToBlob(canvas)], name, { type: 'image/png' }))
    delays.push(ms)
    onProgress?.(files.length / take)
    if (signal?.aborted) throw new DOMException('Stopped', 'AbortError')
    if (files.length >= take) break
  }
  return { files, delays, total, plays, width, height, seeThrough }
}
