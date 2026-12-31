/** Sizing and timing for the GIF maker. Pure, so it can be tested without a canvas. */

export type GifShape = 'first' | '1:1' | '4:3' | '3:4' | '16:9' | '9:16'
export type GifFit = 'fit' | 'fill'

export type Size = { width: number; height: number }
export type Rect = { x: number; y: number; width: number; height: number }

const SHAPES: Record<Exclude<GifShape, 'first'>, number> = {
  '1:1': 1,
  '4:3': 4 / 3,
  '3:4': 3 / 4,
  '16:9': 16 / 9,
  '9:16': 9 / 16,
}

export const GIF_MAX_EDGE = 1600

/** Output size from a width and a shape. The first picture sets the shape when asked. */
export function gifOutputSize(first: Size, width: number, shape: GifShape): Size {
  const w = Math.max(16, Math.min(GIF_MAX_EDGE, Math.round(width) || 16))
  const ratio = shape === 'first' ? (first.width || 1) / (first.height || 1) : SHAPES[shape]
  let h = Math.round(w / ratio)
  let outW = w
  if (h > GIF_MAX_EDGE) {
    h = GIF_MAX_EDGE
    outW = Math.max(16, Math.round(h * ratio))
  }
  return { width: outW, height: Math.max(16, h) }
}

/** Where a picture lands inside the frame: fit shows all of it, fill crops to cover. */
export function placeImage(source: Size, frame: Size, fit: GifFit): Rect {
  const sw = source.width || 1
  const sh = source.height || 1
  const scale =
    fit === 'fill' ? Math.max(frame.width / sw, frame.height / sh) : Math.min(frame.width / sw, frame.height / sh)
  const width = sw * scale
  const height = sh * scale
  return { x: (frame.width - width) / 2, y: (frame.height - height) / 2, width, height }
}

/** GIF stores delays in hundredths of a second; under 2 browsers play at 10. */
export function msToCs(ms: number): number {
  return Math.max(2, Math.min(65535, Math.round((Number.isFinite(ms) ? ms : 100) / 10)))
}

/**
 * File size from a few encoded sample frames. The palette and header add
 * about 800 bytes; frame data scales with the frame count.
 */
export function estimateGifBytes(sampleFrameBytes: number[], frameCount: number): number {
  if (!sampleFrameBytes.length || frameCount < 1) return 0
  const mean = sampleFrameBytes.reduce((sum, n) => sum + n, 0) / sampleFrameBytes.length
  return Math.round(800 + mean * frameCount)
}

/** Text for a play count: 0 is forever. */
export function playsLabel(plays: number, language = 'en'): string {
  if (language === 'hi') return plays === 0 ? 'लगातार चलता है' : `${plays} बार चलता है`
  if (plays === 0) return 'Loops forever'
  return plays === 1 ? 'Plays once' : `Plays ${plays} times`
}

export const PLAY_ORDERS = ['forward', 'backward', 'both'] as const
export type PlayOrder = (typeof PLAY_ORDERS)[number]

/** What is shown at one moment: a frame, or a frame on its way to the next one. */
export type Beat = { at: number; to: number; mix: number; ms: number }

/** Fades are left out or made of fewer steps past this many moments. */
export const MOST_BEATS = 1500
const FADE_STEP_MS = 50

/**
 * The moments of the animation, in order. A fade is added after each frame's own
 * time, and from the last frame back to the first when the animation repeats.
 */
export function animationBeats(
  delaysMs: number[],
  { order, fadeMs, repeats }: { order: PlayOrder; fadeMs: number; repeats: boolean },
): Beat[] {
  let frames = delaysMs.map((_, at) => at)
  if (order === 'backward') frames.reverse()
  if (order === 'both' && frames.length > 2) frames = [...frames, ...frames.slice(1, -1).reverse()]
  const fades = frames.length < 2 ? 0 : repeats ? frames.length : frames.length - 1
  const room = fades ? Math.floor((MOST_BEATS - frames.length) / fades) : 0
  const steps = fadeMs > 0 ? Math.max(0, Math.min(room, Math.max(1, Math.round(fadeMs / FADE_STEP_MS)))) : 0
  return frames.flatMap((at, i) => {
    const beats: Beat[] = [{ at, to: at, mix: 0, ms: delaysMs[at] }]
    if (i >= fades) return beats
    const to = frames[(i + 1) % frames.length]
    for (let step = 1; step <= steps; step += 1) beats.push({ at, to, mix: step / (steps + 1), ms: fadeMs / steps })
    return beats
  })
}

export const CAPTION_PLACES = ['top', 'middle', 'bottom'] as const
export type CaptionPlace = (typeof CAPTION_PLACES)[number]
/** Words on some of the frames. `from` and `to` are frame numbers, counted from 1. */
export type Caption = { id: string; text: string; from: number; to: number; place: CaptionPlace }

/** The words on one frame, by place. Two captions in the same place go one under the other. */
export function captionsAt(captions: Caption[], frame: number): { place: CaptionPlace; text: string }[] {
  return CAPTION_PLACES.flatMap((place) => {
    const text = captions
      .filter((one) => one.place === place && one.text.trim() && frame + 1 >= one.from && frame + 1 <= one.to)
      .map((one) => one.text.trim())
      .join('\n')
    return text ? [{ place, text }] : []
  })
}

/** Which frames to make for an honest guess at the size: the first two, two in the middle and the last two. */
export function sampleBeats(count: number): number[] {
  if (count <= 6) return Array.from({ length: count }, (_, i) => i)
  const middle = Math.floor(count / 2)
  return [0, 1, middle, middle + 1, count - 2, count - 1]
}
