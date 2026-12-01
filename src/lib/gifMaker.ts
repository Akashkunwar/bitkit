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
export function playsLabel(plays: number): string {
  if (plays === 0) return 'Loops forever'
  return plays === 1 ? 'Plays once' : `Plays ${plays} times`
}
