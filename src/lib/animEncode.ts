/** Makes a GIF, an animated WebP or an animated PNG from frames it asks for one by one. Runs in a worker. */
import { ApngWriter, type ApngFrame } from './apng'
import { WebpWriter } from './animWebp'
import { createGifPaletteBuilder, type GifEncodeOptions } from './gif'
import { GifDeltaWriter } from './gifDelta'

export const ANIM_KINDS = ['gif', 'webp', 'apng'] as const
export type AnimKind = (typeof ANIM_KINDS)[number]

export type AnimJob = {
  kind: AnimKind
  width: number
  height: number
  /** How long each frame stays, in milliseconds. */
  delays: number[]
  /** 0 is forever. */
  plays: number
  /** GIF only. */
  colors: number
  dither: boolean
  transparent: boolean
  /** How much detail a GIF may lose to be smaller, 0 to 100. */
  lossy: number
  /** WebP only, 0 to 1. */
  quality: number
}

export type AnimMade = {
  bytes: Uint8Array
  /** Frames in the file. Ones that look like the last are not written again. */
  frames: number
  /** Bytes for each frame that was asked for. */
  sizes: number[]
}

/** A frame, whole. It must be a new buffer each time. */
export type FrameAt = (index: number) => Promise<Uint8ClampedArray>
export type StillWebp = (rgba: Uint8ClampedArray, width: number, height: number, quality: number) => Promise<Uint8Array>

/** More frames than this are sampled to choose the shared colours. */
const COLOUR_FRAMES = 60

/** GIF counts in hundredths of a second and browsers slow down anything under two. What is rounded off is carried on. */
export function gifDelays(ms: number[]): number[] {
  let due = 0
  let written = 0
  return ms.map((one) => {
    due += one / 10
    const delay = Math.max(2, Math.round(due) - written)
    written += delay
    return delay
  })
}

type Box = { left: number; top: number; width: number; height: number }

/** The smallest box around everything that differs. Null when nothing does. */
export function changedBox(
  next: Uint8ClampedArray,
  last: Uint8ClampedArray,
  width: number,
  height: number,
): Box | null {
  const a = new Uint32Array(next.buffer, next.byteOffset, width * height)
  const b = new Uint32Array(last.buffer, last.byteOffset, width * height)
  let [x0, y0, x1, y1] = [width, height, -1, -1]
  for (let y = 0, i = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1, i += 1) {
      if (a[i] === b[i]) continue
      if (x < x0) x0 = x
      if (x > x1) x1 = x
      if (y < y0) y0 = y
      y1 = y
    }
  }
  return x1 < 0 ? null : { left: x0, top: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 }
}

function cut(rgba: Uint8ClampedArray, width: number, box: Box): Uint8ClampedArray {
  if (box.width === width && box.height * width * 4 === rgba.length) return rgba
  const out = new Uint8ClampedArray(box.width * box.height * 4)
  for (let y = 0; y < box.height; y += 1) {
    const from = ((box.top + y) * width + box.left) * 4
    out.set(rgba.subarray(from, from + box.width * 4), y * box.width * 4)
  }
  return out
}

/** Pixels that stay the same become see-through, if every one that changes is solid. */
function overLast(next: Uint8ClampedArray, last: Uint8ClampedArray, width: number, box: Box) {
  const part = cut(next, width, box).slice()
  const before = cut(last, width, box)
  const a = new Uint32Array(part.buffer)
  const b = new Uint32Array(before.slice().buffer)
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] === b[i]) a[i] = 0
    else if (part[i * 4 + 3] !== 255) return null
  }
  return part
}

async function makeGif(job: AnimJob, frameAt: FrameAt, onProgress: (done: number) => void): Promise<AnimMade> {
  const { width, height, delays } = job
  const count = delays.length
  const options: GifEncodeOptions = {
    plays: job.plays,
    colors: job.colors,
    dither: job.dither,
    transparent: true,
  }
  const looks = Math.min(count, COLOUR_FRAMES)
  const builder = createGifPaletteBuilder(options, width * height * looks)
  for (let i = 0; i < looks; i += 1) {
    builder.add(await frameAt(Math.floor((i * count) / looks)))
    onProgress(((i + 1) / looks) * 0.25)
  }
  const writer = new GifDeltaWriter(width, height, builder.finish(), options, {
    lossy: job.lossy,
    tolerance: job.lossy * 0.12,
    own: () => true,
  })
  const waits = gifDelays(delays)
  for (let i = 0; i < count; i += 1) {
    writer.add(await frameAt(i), waits[i])
    onProgress(0.25 + ((i + 1) / count) * 0.75)
  }
  return { ...writer.finish(), sizes: writer.sizes }
}

export async function encodeAnimation(
  job: AnimJob,
  frameAt: FrameAt,
  stillWebp: StillWebp,
  onProgress: (done: number) => void = () => undefined,
): Promise<AnimMade> {
  if (!job.delays.length) throw new Error('An animation needs at least one frame.')
  if (job.kind === 'gif') return makeGif(job, frameAt, onProgress)
  const { width, height, delays, plays } = job
  const whole: Box = { left: 0, top: 0, width, height }
  const sizes: number[] = []
  const webp = job.kind === 'webp' ? new WebpWriter(width, height, plays) : null
  const apng = job.kind === 'apng' ? new ApngWriter(width, height, plays) : null
  let last: Uint8ClampedArray | null = null
  // A PNG frame waits for the next one, to know how long it stays.
  let waiting: (ApngFrame & { at: number }) | null = null
  let frames = 0
  const flush = async () => {
    if (waiting && apng) sizes[waiting.at] = await apng.add(waiting)
    waiting = null
  }
  for (let i = 0; i < delays.length; i += 1) {
    const rgba = await frameAt(i)
    let box: Box | null = last ? changedBox(rgba, last, width, height) : whole
    sizes[i] = 0
    if (!box) {
      webp?.hold(delays[i])
      if (waiting) (waiting as ApngFrame).ms += delays[i]
    } else {
      frames += 1
      if (webp) {
        // WebP can only begin a part at an even place.
        const [left, top] = [box.left & ~1, box.top & ~1]
        box = { left, top, width: box.width + box.left - left, height: box.height + box.top - top }
        const still = await stillWebp(cut(rgba, width, box), box.width, box.height, job.quality)
        sizes[i] = webp.add(still, box, delays[i])
      } else {
        await flush()
        const over = last ? overLast(rgba, last, width, box) : null
        waiting = { ...box, rgba: over ?? cut(rgba, width, box), ms: delays[i], over: !!over, at: i }
      }
      last = rgba
    }
    onProgress((i + 1) / delays.length)
  }
  await flush()
  return { bytes: (webp ?? apng)!.finish(), frames, sizes }
}

/**
 * The size of the whole file from a few frames made for real: the first two,
 * two from the middle and the last two (see `sampleBeats`). The jumps between
 * those pairs say nothing about the real steps, so they are left out.
 */
export function sizeFromSample(sizes: number[], count: number): number {
  if (sizes.length >= count) return Math.round(800 + sizes.reduce((sum, one) => sum + one, 0))
  const steps = sizes.filter((_, i) => i % 2 === 1)
  const mean = steps.reduce((sum, one) => sum + one, 0) / Math.max(1, steps.length)
  return Math.round(800 + sizes[0] + mean * (count - 1))
}
