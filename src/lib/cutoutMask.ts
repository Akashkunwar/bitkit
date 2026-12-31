/** The sums behind a background cutout: what the object model is fed, and how its answer becomes transparency. */

/** The object model looks at every photo as a square this many pixels wide. */
export const OBJECT_SIZE = 320

export type Mask = { data: Float32Array; width: number; height: number }

const MEAN = [0.485, 0.456, 0.406]
const SPREAD = [0.229, 0.224, 0.225]

/** RGBA pixels to the planar, normalised input U2-Net was trained on. Colours are scaled by the brightest value. */
export function objectInput(rgba: Uint8ClampedArray): Float32Array {
  const count = rgba.length / 4
  let peak = 1
  for (let i = 0; i < rgba.length; i += 1) if (i % 4 !== 3 && rgba[i] > peak) peak = rgba[i]
  const input = new Float32Array(count * 3)
  for (let i = 0; i < count; i += 1) {
    for (let c = 0; c < 3; c += 1) input[c * count + i] = (rgba[i * 4 + c] / peak - MEAN[c]) / SPREAD[c]
  }
  return input
}

/**
 * Stretches the raw scores to fill 0 to 1, the step the model expects afterwards. Returns null when nothing stands
 * out: stretching near-zero scores would turn noise into a confident, wrong shape.
 */
export function objectMask(scores: Float32Array, size = OBJECT_SIZE): Mask | null {
  let low = Infinity
  let high = -Infinity
  for (const score of scores) {
    if (score < low) low = score
    if (score > high) high = score
  }
  if (!(high >= 0.35) || high - low < 0.1) return null
  return { data: scores.map((score) => (score - low) / (high - low)), width: size, height: size }
}

/** How far each side of the edge setting the fade runs. Narrow, so the background never lingers as a ghost. */
const FADE = 0.12

export function scoreAlpha(score: number, edge: number): number {
  const alpha = (score - edge + FADE) / (FADE * 2)
  return alpha <= 0 ? 0 : alpha >= 1 ? 1 : alpha
}

/** Fades out everything the mask leaves out, in place. What was already see-through stays that way. */
export function applyMask(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  mask: Mask,
  edge: number,
  invert: boolean,
): void {
  const { data, width: mw, height: mh } = mask
  const left = new Uint16Array(width)
  const right = new Uint16Array(width)
  const mix = new Float32Array(width)
  for (let x = 0; x < width; x += 1) {
    const at = Math.min(mw - 1, Math.max(0, ((x + 0.5) / width) * mw - 0.5))
    left[x] = Math.floor(at)
    right[x] = Math.min(mw - 1, left[x] + 1)
    mix[x] = at - left[x]
  }
  for (let y = 0; y < height; y += 1) {
    const at = Math.min(mh - 1, Math.max(0, ((y + 0.5) / height) * mh - 0.5))
    const top = Math.floor(at)
    const above = top * mw
    const below = Math.min(mh - 1, top + 1) * mw
    const down = at - top
    for (let x = 0; x < width; x += 1) {
      const a = left[x]
      const b = right[x]
      const upper = data[above + a] + (data[above + b] - data[above + a]) * mix[x]
      const lower = data[below + a] + (data[below + b] - data[below + a]) * mix[x]
      const score = upper + (lower - upper) * down
      rgba[(y * width + x) * 4 + 3] *= scoreAlpha(invert ? 1 - score : score, edge)
    }
  }
}

/** The part of the picture, 0 to 1, that a mask keeps at this edge setting. */
export function keptShare(mask: Mask, edge: number, invert: boolean): number {
  let kept = 0
  for (const score of mask.data) kept += scoreAlpha(invert ? 1 - score : score, edge)
  return mask.data.length ? kept / mask.data.length : 0
}
