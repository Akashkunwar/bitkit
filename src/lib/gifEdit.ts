/** Changes a finished GIF: trim, crop, resize, speed, direction and size. No canvas, so it runs in a worker. */
import { createGifPaletteBuilder, type GifEncodeOptions } from './gif'
import { compositeGif, effectiveDelayMs, type ParsedGif } from './gifDecode'
import { GifDeltaWriter } from './gifDelta'

export type GifCrop = { x: number; y: number; width: number; height: number }
export const DIRECTIONS = ['forward', 'backward', 'both'] as const
export type GifDirection = (typeof DIRECTIONS)[number]

export type GifEdit = {
  /** First and last frame to keep, counted from 0. */
  start: number
  end: number
  crop: GifCrop | null
  /** Width of the result. The height follows from the crop. */
  width: number
  /** 2 is twice as fast. */
  speed: number
  direction: GifDirection
  /** 2 keeps every second frame. The time of the others is added to the ones that stay. */
  keepEvery: number
  colors: number
  dither: boolean
  /** How far a colour may be off before a pixel is drawn again, 0 to 40. */
  tolerance: number
  /** Enlarge without blurring, for pixel art. */
  hardEdges: boolean
  /** 0 is forever. */
  plays: number
}

export type GifJob = { bytes: Uint8Array; width: number; height: number; frames: number; ms: number }

export const MAX_OUTPUT_EDGE = 2000

export function editedSize(source: { width: number; height: number }, edit: Pick<GifEdit, 'crop' | 'width'>) {
  const from = edit.crop ?? source
  const width = Math.max(1, Math.min(MAX_OUTPUT_EDGE, Math.round(edit.width)))
  return { width, height: Math.max(1, Math.min(MAX_OUTPUT_EDGE, Math.round((width * from.height) / from.width))) }
}

export type Beat = { index: number; delayCs: number }

/**
 * Which frame shows when. Delays are whole hundredths of a second and browsers
 * slow down anything under two, so at high speed some frames are left out. What
 * is rounded off is carried on, so the total time stays right.
 */
export function timeline(delaysMs: number[], edit: GifEdit): Beat[] {
  const start = Math.max(0, Math.min(edit.start, delaysMs.length - 1))
  const end = Math.max(start, Math.min(edit.end, delaysMs.length - 1))
  let order = Array.from({ length: end - start + 1 }, (_, at) => start + at)
  if (edit.direction === 'backward') order.reverse()
  if (edit.direction === 'both' && order.length > 2) order = [...order, ...order.slice(1, -1).reverse()]
  const step = Math.max(1, Math.round(edit.keepEvery))
  const speed = Math.max(0.05, edit.speed)
  const beats: Beat[] = []
  let due = 0
  let written = 0
  let waiting = -1
  order.forEach((index, at) => {
    if (at % step === 0 && waiting < 0) waiting = index
    due += delaysMs[index] / speed / 10
    const last = at === order.length - 1
    // The frame is written once the next one that is kept comes up.
    if (!last && (at + 1) % step !== 0) return
    const delay = Math.round(due) - written
    if (waiting < 0 || (delay < 2 && !last)) return
    if (delay < 2 && beats.length) {
      beats[beats.length - 1].delayCs += delay
      written += delay
      return
    }
    beats.push({ index: waiting, delayCs: Math.max(2, delay) })
    written += Math.max(2, delay)
    waiting = -1
  })
  return beats
}

/** Cuts and scales one picture. Making it smaller averages, making it larger blends, unless edges stay hard. */
export function scaler(
  source: { width: number; height: number },
  crop: GifCrop | null,
  size: { width: number; height: number },
  hardEdges: boolean,
): (rgba: Uint8ClampedArray) => Uint8ClampedArray {
  const area = crop ?? { x: 0, y: 0, ...source }
  const left = Math.max(0, Math.min(source.width - 1, Math.round(area.x)))
  const top = Math.max(0, Math.min(source.height - 1, Math.round(area.y)))
  const width = Math.max(1, Math.min(source.width - left, Math.round(area.width)))
  const height = Math.max(1, Math.min(source.height - top, Math.round(area.height)))
  const out = size.width * size.height * 4

  if ((width === size.width && height === size.height) || hardEdges) {
    const columns = Array.from({ length: size.width }, (_, x) => left + Math.floor(((x + 0.5) * width) / size.width))
    return (rgba) => {
      const next = new Uint8ClampedArray(out)
      for (let y = 0, to = 0; y < size.height; y += 1) {
        const row = (top + Math.floor(((y + 0.5) * height) / size.height)) * source.width
        for (let x = 0; x < size.width; x += 1, to += 4) {
          const from = (row + columns[x]) * 4
          next[to] = rgba[from]
          next[to + 1] = rgba[from + 1]
          next[to + 2] = rgba[from + 2]
          next[to + 3] = rgba[from + 3]
        }
      }
      return next
    }
  }

  /** The source pixels behind each result pixel, and how much each one counts. */
  const shares = (from: number, to: number) => {
    const ratio = from / to
    return Array.from({ length: to }, (_, at) => {
      if (ratio <= 1) {
        const middle = (at + 0.5) * ratio - 0.5
        const first = Math.floor(middle)
        const part = middle - first
        const hold = (value: number) => Math.max(0, Math.min(from - 1, value))
        return { first: hold(first), weights: hold(first) === hold(first + 1) ? [1] : [1 - part, part] }
      }
      const [a, b] = [at * ratio, (at + 1) * ratio]
      const first = Math.floor(a)
      const last = Math.min(from, Math.ceil(b - 1e-9))
      return {
        first,
        weights: Array.from({ length: last - first }, (_, i) => Math.min(b, first + i + 1) - Math.max(a, first + i)),
      }
    })
  }
  const across = shares(width, size.width)
  const down = shares(height, size.height)
  return (rgba) => {
    // Colours are weighted by how solid they are, so see-through edges do not turn dark.
    const half = new Float32Array(size.width * height * 4)
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < size.width; x += 1) {
        const { first, weights } = across[x]
        let [r, g, b, a, sum] = [0, 0, 0, 0, 0]
        for (let i = 0; i < weights.length; i += 1) {
          const from = ((top + y) * source.width + left + first + i) * 4
          const alpha = weights[i] * rgba[from + 3]
          r += rgba[from] * alpha
          g += rgba[from + 1] * alpha
          b += rgba[from + 2] * alpha
          a += alpha
          sum += weights[i]
        }
        const to = (y * size.width + x) * 4
        half[to] = r / sum
        half[to + 1] = g / sum
        half[to + 2] = b / sum
        half[to + 3] = a / sum
      }
    }
    const next = new Uint8ClampedArray(out)
    for (let y = 0; y < size.height; y += 1) {
      const { first, weights } = down[y]
      for (let x = 0; x < size.width; x += 1) {
        let [r, g, b, a, sum] = [0, 0, 0, 0, 0]
        for (let i = 0; i < weights.length; i += 1) {
          const from = ((first + i) * size.width + x) * 4
          r += half[from] * weights[i]
          g += half[from + 1] * weights[i]
          b += half[from + 2] * weights[i]
          a += half[from + 3] * weights[i]
          sum += weights[i]
        }
        const to = (y * size.width + x) * 4
        if (a) {
          next[to] = r / a
          next[to + 1] = g / a
          next[to + 2] = b / a
        }
        next[to + 3] = a / sum
      }
    }
    return next
  }
}

const HELD_BYTES = 160_000_000

/** Gives the frames in the order asked for. Going backwards replays the GIF in parts, so memory stays small. */
export function* framesInOrder(
  gif: ParsedGif,
  order: number[],
  make: (rgba: Uint8ClampedArray) => Uint8ClampedArray,
  frameBytes: number,
): Generator<Uint8ClampedArray, void, void> {
  const most = Math.max(1, Math.floor(HELD_BYTES / frameBytes))
  let at = 0
  while (at < order.length) {
    let to = at + 1
    if (order[to] > order[at]) {
      while (to < order.length && order[to] > order[to - 1]) to += 1
      let index = 0
      let next = at
      for (const rgba of compositeGif(gif)) {
        if (index === order[next]) {
          yield make(rgba)
          next += 1
          if (next === to) break
        }
        index += 1
      }
    } else {
      while (to < order.length && to - at < most && order[to] < order[to - 1]) to += 1
      const wanted = new Set(order.slice(at, to))
      const held = new Map<number, Uint8ClampedArray>()
      let index = 0
      for (const rgba of compositeGif(gif)) {
        if (wanted.has(index)) held.set(index, make(rgba))
        if (index === order[at]) break
        index += 1
      }
      for (const wantedIndex of order.slice(at, to)) yield held.get(wantedIndex)!
    }
    at = to
  }
}

export function editGif(gif: ParsedGif, edit: GifEdit, onProgress: (done: number) => void = () => undefined): GifJob {
  const size = editedSize(gif, edit)
  const { width, height } = size
  const beats = timeline(
    gif.frames.map((frame) => effectiveDelayMs(frame.delayCs)),
    edit,
  )
  const order = beats.map((beat) => beat.index)
  const make = scaler(gif, edit.crop, size, edit.hardEdges)
  const frameBytes = width * height * 4
  const options: GifEncodeOptions = {
    colors: edit.colors,
    dither: edit.dither,
    transparent: true,
    plays: edit.plays,
  }

  // The colours are the same in any order, so this pass always runs forwards.
  const builder = createGifPaletteBuilder(options, beats.length * width * height)
  const kinds = [...new Set(order)].sort((a, b) => a - b)
  let read = 0
  for (const rgba of framesInOrder(gif, kinds, make, frameBytes)) {
    builder.add(rgba)
    read += 1
    onProgress((read / kinds.length) * 0.35)
  }
  const palette = builder.finish()
  // When one list of colours is not enough, a frame may bring its own, so nothing has to be rounded.
  const mayOwn = !palette.complete && edit.colors >= 256
  const hadOwn = gif.frames.some((frame) => frame.palette !== gif.globalPalette)

  const writer = new GifDeltaWriter(width, height, palette, options, {
    tolerance: edit.tolerance,
    own: mayOwn ? (colours) => !!colours.complete || hadOwn : undefined,
  })
  let at = 0
  for (const rgba of framesInOrder(gif, order, make, frameBytes)) {
    writer.add(rgba, beats[at].delayCs)
    at += 1
    onProgress(0.35 + (at / beats.length) * 0.65)
  }
  const made = writer.finish()
  return {
    bytes: made.bytes,
    width,
    height,
    frames: made.frames,
    ms: beats.reduce((sum, beat) => sum + beat.delayCs * 10, 0),
  }
}
