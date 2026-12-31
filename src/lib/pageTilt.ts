/**
 * How far the lines of a page lean, and whether they run up the page instead
 * of across it.
 *
 * Rows of dark spots are counted along many directions. Along the lines of
 * text the counts jump between full rows and empty gaps; in any other
 * direction they blur. That works for every script and needs no engine.
 */

/** One byte for each pixel, 0 is black. */
export type Grey = { data: Uint8Array; width: number; height: number }

export type Tilt = {
  /** Degrees the lines lean clockwise, so turning by minus this puts them level. 0 when there is nothing to go by. */
  degrees: number
  /** The lines run up or down the page. */
  sideways: boolean
  /** False for a picture with no lines to measure. */
  sure: boolean
}

/** Beyond this it is more likely a picture than a page put down askew. */
const FURTHEST = 20
const MOST_SPOTS = 30_000

export function greyOf(rgba: Uint8ClampedArray, width: number, height: number): Grey {
  const data = new Uint8Array(width * height)
  for (let i = 0; i < data.length; i += 1) {
    const at = i * 4
    data[i] = (rgba[at] * 77 + rgba[at + 1] * 150 + rgba[at + 2] * 29) >> 8
  }
  return { data, width, height }
}

/** Places clearly darker than what is around them, so that a shadow across a photo does not count as ink. */
function inkSpots({ data, width, height }: Grey): Float32Array {
  const wide = width + 1
  const sums = new Float64Array(wide * (height + 1))
  for (let y = 0; y < height; y += 1) {
    let row = 0
    for (let x = 0; x < width; x += 1) {
      row += data[y * width + x]
      sums[(y + 1) * wide + x + 1] = sums[y * wide + x + 1] + row
    }
  }
  const reach = Math.max(6, Math.round(Math.max(width, height) / 40))
  const found: number[] = []
  for (let y = 0; y < height; y += 1) {
    const top = Math.max(0, y - reach)
    const bottom = Math.min(height, y + reach + 1)
    for (let x = 0; x < width; x += 1) {
      const left = Math.max(0, x - reach)
      const right = Math.min(width, x + reach + 1)
      const sum =
        sums[bottom * wide + right] - sums[top * wide + right] - sums[bottom * wide + left] + sums[top * wide + left]
      const mean = sum / ((bottom - top) * (right - left))
      if (data[y * width + x] < mean - 12 - mean * 0.1) found.push(x - width / 2, y - height / 2)
    }
  }
  const count = found.length / 2
  const step = Math.max(1, count / MOST_SPOTS)
  const out = new Float32Array(Math.min(count, Math.floor(count / step)) * 2)
  for (let i = 0; i < out.length / 2; i += 1) {
    const from = Math.floor(i * step) * 2
    out[i * 2] = found[from]
    out[i * 2 + 1] = found[from + 1]
  }
  return out
}

/** How sharply full and empty rows alternate when the page is looked at from this angle. */
function sharpness(spots: Float32Array, degrees: number, sideways: boolean, rows: Float64Array): number {
  const angle = (degrees * Math.PI) / 180
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const middle = rows.length / 2
  rows.fill(0)
  for (let i = 0; i < spots.length; i += 2) {
    const [x, y] = [spots[i], spots[i + 1]]
    // Lines that run down the page are level lines of a page turned a quarter.
    const place = (sideways ? x * cos + y * sin : y * cos - x * sin) + middle
    // Shared between two rows, or the grid of pixels itself would favour an angle of 0.
    const row = Math.floor(place)
    const part = place - row
    rows[row] += 1 - part
    rows[row + 1] += part
  }
  let score = 0
  for (let i = 1; i < rows.length; i += 1) score += (rows[i] - rows[i - 1]) ** 2
  return score
}

export function findTilt(grey: Grey): Tilt {
  const nothing: Tilt = { degrees: 0, sideways: false, sure: false }
  const spots = inkSpots(grey)
  if (spots.length < 400) return nothing
  const rows = new Float64Array(Math.ceil(Math.hypot(grey.width, grey.height)) + 4)

  const search = (sideways: boolean) => {
    const scores: number[] = []
    let best = { degrees: 0, score: -1 }
    const attempt = (degrees: number) => {
      const score = sharpness(spots, degrees, sideways, rows)
      if (score > best.score) best = { degrees, score }
      return score
    }
    for (let degrees = -FURTHEST; degrees <= FURTHEST; degrees += 1) scores.push(attempt(degrees))
    for (const step of [0.25, 0.05]) {
      const { degrees } = best
      for (let i = -4; i <= 4; i += 1) if (i) attempt(degrees + i * step)
    }
    scores.sort((a, b) => a - b)
    return { ...best, usual: scores[scores.length >> 1] }
  }

  const across = search(false)
  const along = search(true)
  const sideways = along.score > across.score * 1.15
  const found = sideways ? along : across
  if (found.score < found.usual * 1.25 || Math.abs(found.degrees) >= FURTHEST) return nothing
  return { degrees: Math.round(found.degrees * 20) / 20, sideways, sure: true }
}
