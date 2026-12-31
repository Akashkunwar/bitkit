/** Finds the printed part of a drawn page, to cut the empty margins around it. */
import type { Share } from './pdfPagePlace'

type Pixels = { data: Uint8ClampedArray; width: number; height: number }

/** A mark has to differ this much from the paper, out of 255, to count as printed. */
const CONTRAST = 28

/** The shade of the paper: the most common one along the edges, where there is seldom any print. */
function paperOf({ data, width, height }: Pixels): [number, number, number] {
  const counts = new Map<number, { n: number; sum: [number, number, number] }>()
  const look = (x: number, y: number) => {
    const i = (y * width + x) * 4
    const [r, g, b] = [data[i], data[i + 1], data[i + 2]]
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4)
    const entry = counts.get(key) ?? { n: 0, sum: [0, 0, 0] }
    entry.n += 1
    entry.sum[0] += r
    entry.sum[1] += g
    entry.sum[2] += b
    counts.set(key, entry)
  }
  for (let x = 0; x < width; x += 1) {
    look(x, 0)
    look(x, height - 1)
  }
  for (let y = 0; y < height; y += 1) {
    look(0, y)
    look(width - 1, y)
  }
  const [first] = [...counts.values()].sort((a, b) => b.n - a.n)
  return first ? (first.sum.map((value) => value / first.n) as [number, number, number]) : [255, 255, 255]
}

/**
 * The box around everything printed, as shares of the page, with a little air
 * around it. Null for an empty page. Single dots, such as dust on a scan, do not count.
 */
export function printedArea(pixels: Pixels, air = 0.012): Share | null {
  const { data, width, height } = pixels
  if (!width || !height) return null
  const paper = paperOf(pixels)
  const printed = new Uint8Array(width * height)
  for (let i = 0; i < printed.length; i += 1) {
    const at = i * 4
    const off = Math.max(
      Math.abs(data[at] - paper[0]),
      Math.abs(data[at + 1] - paper[1]),
      Math.abs(data[at + 2] - paper[2]),
    )
    if (off > CONTRAST) printed[i] = 1
  }
  let [left, top, right, bottom] = [width, height, -1, -1]
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (!printed[y * width + x]) continue
      let near = 0
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          const [nx, ny] = [x + dx, y + dy]
          if (nx >= 0 && ny >= 0 && nx < width && ny < height) near += printed[ny * width + nx]
        }
      }
      if (near < 3) continue
      if (x < left) left = x
      if (x > right) right = x
      if (y < top) top = y
      if (y > bottom) bottom = y
    }
  }
  if (right < 0) return null
  const x = Math.max(0, left / width - air)
  const y = Math.max(0, top / height - (air * width) / height)
  return {
    x,
    y,
    w: Math.min(1, (right + 1) / width + air) - x,
    h: Math.min(1, (bottom + 1) / height + (air * width) / height) - y,
  }
}

/** The smallest frame with all of them in it. */
export function around(frames: readonly Share[]): Share | null {
  if (!frames.length) return null
  const x = Math.min(...frames.map((frame) => frame.x))
  const y = Math.min(...frames.map((frame) => frame.y))
  return {
    x,
    y,
    w: Math.max(...frames.map((frame) => frame.x + frame.w)) - x,
    h: Math.max(...frames.map((frame) => frame.y + frame.h)) - y,
  }
}
