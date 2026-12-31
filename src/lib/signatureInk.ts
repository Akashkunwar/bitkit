/** Turning a photo of a signature on paper into ink alone, and finding where the ink is. */

type Pixels = { data: Uint8ClampedArray; width: number; height: number }
export type InkBox = { x: number; y: number; w: number; h: number }

/** The smallest area that holds everything not see-through. Null when there is nothing. */
export function inkBox({ data, width, height }: Pixels, opaque = 24): InkBox | null {
  let [left, top, right, bottom] = [width, height, -1, -1]
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (data[(y * width + x) * 4 + 3] < opaque) continue
      left = Math.min(left, x)
      right = Math.max(right, x)
      top = Math.min(top, y)
      bottom = y
    }
  }
  return right < 0 ? null : { x: left, y: top, w: right - left + 1, h: bottom - top + 1 }
}

export function hasClearParts({ data }: Pixels): boolean {
  let clear = 0
  for (let i = 3; i < data.length; i += 4) if (data[i] < 128) clear += 1
  return clear > data.length / 4 / 50
}

/** The value that best splits a histogram in two (Otsu's method). */
function splitPoint(histogram: number[]): number {
  const total = histogram.reduce((a, b) => a + b, 0)
  const sum = histogram.reduce((a, count, value) => a + count * value, 0)
  let [below, belowSum, best, first, last] = [0, 0, -1, 0, 0]
  histogram.forEach((count, value) => {
    below += count
    belowSum += count * value
    const above = total - below
    if (!below || !above) return
    const spread = below * above * (belowSum / below - (sum - belowSum) / above) ** 2
    // Every value between ink and paper splits them equally well. The middle one leaves room on both sides.
    if (spread > best) [best, first, last] = [spread, value, value]
    else if (spread === best) last = value
  })
  return (first + last) / 2
}

/** Lone dark dots, such as dust and paper grain, that would make the area far too big. */
function dropSpecks(alpha: Float32Array, width: number, height: number): void {
  const seen = new Uint8Array(alpha.length)
  const groups: number[][] = []
  for (let start = 0; start < alpha.length; start += 1) {
    if (seen[start] || alpha[start] < 0.3) continue
    const group = [start]
    seen[start] = 1
    for (let i = 0; i < group.length; i += 1) {
      const [x, y] = [group[i] % width, Math.floor(group[i] / width)]
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          const [nx, ny] = [x + dx, y + dy]
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue
          const next = ny * width + nx
          if (seen[next] || alpha[next] < 0.3) continue
          seen[next] = 1
          group.push(next)
        }
      }
    }
    groups.push(group)
  }
  const largest = Math.max(0, ...groups.map((group) => group.length))
  const keep = new Uint8Array(alpha.length)
  for (const group of groups) if (group.length >= Math.max(4, largest * 0.01)) for (const i of group) keep[i] = 1
  for (let i = 0; i < alpha.length; i += 1) {
    if (keep[i]) continue
    // Soft edges next to real ink stay.
    const [x, y] = [i % width, Math.floor(i / width)]
    const near =
      (x > 0 && keep[i - 1]) ||
      (x < width - 1 && keep[i + 1]) ||
      (y > 0 && keep[i - width]) ||
      (y < height - 1 && keep[i + width])
    if (!near) alpha[i] = 0
  }
}

/**
 * Makes the paper see-through and leaves the ink. The paper is measured piece
 * by piece, so a shadow across the photo is not taken for ink. False when no
 * ink stands out.
 */
export function clearPaper({ data, width, height }: Pixels): boolean {
  const count = width * height
  const light = new Float32Array(count)
  for (let i = 0; i < count; i += 1) {
    light[i] = data[i * 4] * 0.299 + data[i * 4 + 1] * 0.587 + data[i * 4 + 2] * 0.114
  }
  const cell = Math.max(8, Math.round(Math.max(width, height) / 24))
  const [across, down] = [Math.ceil(width / cell), Math.ceil(height / cell)]
  const paper = new Float32Array(across * down)
  for (let cy = 0; cy < down; cy += 1) {
    for (let cx = 0; cx < across; cx += 1) {
      const values: number[] = []
      for (let y = cy * cell; y < Math.min(height, (cy + 1) * cell); y += 1) {
        for (let x = cx * cell; x < Math.min(width, (cx + 1) * cell); x += 1) values.push(light[y * width + x])
      }
      values.sort((a, b) => a - b)
      paper[cy * across + cx] = Math.max(1, values[Math.floor(values.length * 0.85)] ?? 255)
    }
  }
  const paperAt = (x: number, y: number) => {
    const fx = Math.min(across - 1, Math.max(0, x / cell - 0.5))
    const fy = Math.min(down - 1, Math.max(0, y / cell - 0.5))
    const [x0, y0] = [Math.floor(fx), Math.floor(fy)]
    const [x1, y1] = [Math.min(across - 1, x0 + 1), Math.min(down - 1, y0 + 1)]
    const [tx, ty] = [fx - x0, fy - y0]
    const mix = (a: number, b: number, t: number) => a + (b - a) * t
    const top = mix(paper[y0 * across + x0], paper[y0 * across + x1], tx)
    return mix(top, mix(paper[y1 * across + x0], paper[y1 * across + x1], tx), ty)
  }

  const share = new Float32Array(count)
  const histogram = new Array<number>(101).fill(0)
  for (let i = 0; i < count; i += 1) {
    share[i] = Math.min(1, light[i] / paperAt(i % width, Math.floor(i / width)))
    histogram[Math.round(share[i] * 100)] += 1
  }
  const split = Math.min(0.88, splitPoint(histogram) / 100)
  const [ink, blank] = [split - 0.12, Math.min(0.94, split + 0.08)]
  const alpha = new Float32Array(count)
  for (let i = 0; i < count; i += 1) alpha[i] = Math.min(1, Math.max(0, (blank - share[i]) / (blank - ink)))
  dropSpecks(alpha, width, height)

  let inked = 0
  for (let i = 0; i < count; i += 1) {
    if (alpha[i] > 0.5) inked += 1
    data[i * 4 + 3] = Math.round(alpha[i] * 255)
  }
  return inked > Math.max(12, count * 0.0004) && inked < count * 0.45
}
