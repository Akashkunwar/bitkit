/**
 * Drawing a picture much smaller in one go picks out some of its pixels and
 * misses the rest, which turns fine lines, cloth and small print into ripples.
 * Here every pixel of the original counts, weighed with a Lanczos filter.
 */

type Canvas = HTMLCanvasElement | OffscreenCanvas
type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

export type Area = { x: number; y: number; width: number; height: number }

export function newCanvas(width: number, height: number): Canvas {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(width, height)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}

export function context2d(canvas: Canvas): Context {
  const ctx = canvas.getContext('2d')
  if (!ctx || !('drawImage' in ctx)) throw new Error('Canvas is unavailable in this browser.')
  return ctx as Context
}

/** The sizes to pass through on the way down. The last step is never more than a halving. */
export function halvings(from: number, to: number): number[] {
  const steps: number[] = []
  let size = from
  while (size / 2 > to) {
    size = Math.ceil(size / 2)
    steps.push(size)
  }
  return steps
}

/** For each new pixel along one side: the first old pixel that counts, and the weight of each from there. */
export function lanczosWeights(from: number, to: number): { start: number; weights: Float32Array }[] {
  const ratio = from / to
  const reach = 3 * Math.max(1, ratio)
  const lobe = (x: number) => {
    if (Math.abs(x) < 1e-7) return 1
    if (Math.abs(x) >= 3) return 0
    const angle = Math.PI * x
    return (3 * Math.sin(angle) * Math.sin(angle / 3)) / (angle * angle)
  }
  return Array.from({ length: to }, (_, i) => {
    const centre = (i + 0.5) * ratio
    const start = Math.max(0, Math.floor(centre - reach))
    const end = Math.min(from, Math.ceil(centre + reach))
    const weights = new Float32Array(end - start)
    let sum = 0
    for (let j = start; j < end; j += 1) sum += weights[j - start] = lobe((j + 0.5 - centre) / Math.max(1, ratio))
    return { start, weights: weights.map((w) => w / sum) }
  })
}

type Sums = Float32Array<ArrayBuffer>

/** Rows of the original read at a time. The whole picture at once would need four bytes for each of its pixels. */
const STRIP = 128

/** One area of a picture, resized with every pixel counted. Works row by row, so a large photo needs little memory. */
function resized(source: CanvasImageSource, from: Area, width: number, height: number): ImageData {
  const [srcW, srcH] = [Math.max(1, Math.round(from.width)), Math.max(1, Math.round(from.height))]
  const across = lanczosWeights(srcW, width)
  const down = lanczosWeights(srcH, height)
  const out = new ImageData(width, height)
  const strip = newCanvas(srcW, Math.min(STRIP, srcH))
  const ctx = (strip as HTMLCanvasElement).getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('Canvas is unavailable in this browser.')

  const row = new Float32Array(width * 4)
  /** New rows that still wait for old ones below them. */
  const open = new Map<number, Sums>()
  let first = 0
  let next = 0
  const close = (y: number, sums: Sums) => {
    for (let i = 0, p = y * width * 4; i < sums.length; i += 4, p += 4) {
      const a = sums[i + 3]
      if (a <= 0) continue
      out.data[p] = (sums[i] / a) * 255
      out.data[p + 1] = (sums[i + 1] / a) * 255
      out.data[p + 2] = (sums[i + 2] / a) * 255
      out.data[p + 3] = a
    }
  }

  for (let top = 0; top < srcH; top += STRIP) {
    const rows = Math.min(STRIP, srcH - top)
    ctx.clearRect(0, 0, srcW, STRIP)
    ctx.drawImage(source, from.x, from.y + top, srcW, rows, 0, 0, srcW, rows)
    const { data } = ctx.getImageData(0, 0, srcW, rows)
    for (let y = 0; y < rows; y += 1) {
      const line = y * srcW * 4
      for (let x = 0; x < width; x += 1) {
        const { start, weights } = across[x]
        let [r, g, b, a] = [0, 0, 0, 0]
        for (let k = 0, p = line + start * 4; k < weights.length; k += 1, p += 4) {
          const alpha = data[p + 3]
          const share = (weights[k] * alpha) / 255
          r += share * data[p]
          g += share * data[p + 1]
          b += share * data[p + 2]
          a += weights[k] * alpha
        }
        const q = x * 4
        row[q] = r
        row[q + 1] = g
        row[q + 2] = b
        row[q + 3] = a
      }
      const at = top + y
      while (next < height && down[next].start <= at) open.set(next++, new Float32Array(width * 4))
      for (let to = first; to < next; to += 1) {
        const { start, weights } = down[to]
        const sums = open.get(to)!
        const weight = weights[at - start]
        for (let i = 0; i < row.length; i += 1) sums[i] += weight * row[i]
        if (at === start + weights.length - 1) {
          close(to, sums)
          open.delete(to)
          first = to + 1
        }
      }
    }
  }
  return out
}

/** Draws one area of a picture into another area, keeping fine detail smooth however far it shrinks. */
export function drawSmooth(ctx: Context, source: CanvasImageSource, from: Area, to: Area): void {
  ctx.imageSmoothingQuality = 'high'
  if (from.width > to.width || from.height > to.height) {
    try {
      const small = newCanvas(to.width, to.height)
      context2d(small).putImageData(resized(source, from, to.width, to.height), 0, 0)
      ctx.drawImage(small, to.x, to.y)
      small.width = 0
      return
    } catch {
      // A browser that keeps the pixels to itself still draws.
    }
  }
  halvedDraw(ctx, source, from, to)
}

/** The next best: halving the picture until the last step is a small one. */
function halvedDraw(ctx: Context, source: CanvasImageSource, from: Area, to: Area): void {
  const wide = halvings(from.width, to.width)
  const high = halvings(from.height, to.height)
  let current: CanvasImageSource = source
  let area = from
  for (let i = 0; i < Math.max(wide.length, high.length); i += 1) {
    const width = wide[i] ?? wide.at(-1) ?? Math.max(1, Math.round(from.width))
    const height = high[i] ?? high.at(-1) ?? Math.max(1, Math.round(from.height))
    const canvas = newCanvas(width, height)
    const step = context2d(canvas)
    step.imageSmoothingQuality = 'high'
    step.drawImage(current, area.x, area.y, area.width, area.height, 0, 0, width, height)
    if (current !== source) (current as Canvas).width = 0
    current = canvas
    area = { x: 0, y: 0, width, height }
  }
  ctx.drawImage(current, area.x, area.y, area.width, area.height, to.x, to.y, to.width, to.height)
  if (current !== source) (current as Canvas).width = 0
}
