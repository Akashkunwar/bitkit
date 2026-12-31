/** Lays a photographed sheet flat and cleans it up. Pure, on pixel arrays. */
import type { Point, Quad } from './paperEdges'

export type Pixels = { data: Uint8ClampedArray; width: number; height: number }

/** 300 dots per inch on A4 or a little more. */
const LONGEST = 3600

const PAPERS = [297 / 210, 11 / 8.5, 14 / 8.5, 85.6 / 53.98]

const far = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

/**
 * Width divided by height of the sheet itself. A sheet seen at a slant looks
 * shorter than it is; how its sides run together says by how much (Zhang and
 * He, "Whiteboard scanning").
 */
function trueShape([tl, tr, br, bl]: Quad, centre: Point): number {
  const at = ({ x, y }: Point) => [x - centre.x, y - centre.y, 1] as const
  const [m1, m2, m3, m4] = [at(tl), at(tr), at(bl), at(br)]
  const cross = (a: readonly number[], b: readonly number[]) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ]
  const dot = (a: readonly number[], b: readonly number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
  const k2 = dot(cross(m1, m4), m3) / dot(cross(m2, m4), m3)
  const k3 = dot(cross(m1, m4), m2) / dot(cross(m3, m4), m2)
  const n2 = m2.map((value, i) => k2 * value - m1[i])
  const n3 = m3.map((value, i) => k3 * value - m1[i])
  const [n2z, n3z] = [n2[2], n3[2]]
  const half = Math.max(centre.x, centre.y)
  let f2 = Math.abs(n2z) > 0.05 && Math.abs(n3z) > 0.05 ? -(n2[0] * n3[0] + n2[1] * n3[1]) / (n2z * n3z) : 0
  // Tilted one way only, the corners do not tell the lens. The main lens of phones is about this long.
  if (!(f2 > (0.8 * half) ** 2 && f2 < (8 * half) ** 2)) f2 = (1.5 * half) ** 2
  const size = (n: number[]) => (n[0] * n[0] + n[1] * n[1]) / f2 + n[2] * n[2]
  return Math.sqrt(size(n2) / size(n3))
}

/** The size in pixels of the flat page. A shape very near a paper size becomes that size. */
export function flatSize(quad: Quad, width: number, height: number): { width: number; height: number } {
  const points = quad.map(({ x, y }) => ({ x: x * width, y: y * height })) as Quad
  const across = Math.max(far(points[0], points[1]), far(points[3], points[2]))
  const down = Math.max(far(points[0], points[3]), far(points[1], points[2]))
  const seen = across / down
  const worked = trueShape(points, { x: width / 2, y: height / 2 })
  let shape = worked / seen > 0.6 && worked / seen < 1.7 ? worked : seen
  const long = Math.max(shape, 1 / shape)
  const paper = PAPERS.find((ratio) => Math.abs(long / ratio - 1) < 0.04)
  if (paper) shape = shape > 1 ? paper : 1 / paper
  // Keep the pixels of the better seen direction.
  let [w, h] = across / shape >= down ? [across, across / shape] : [down * shape, down]
  const scale = Math.min(1, LONGEST / Math.max(w, h))
  ;[w, h] = [w * scale, h * scale]
  return { width: Math.max(8, Math.round(w)), height: Math.max(8, Math.round(h)) }
}

export type Projection = readonly [number, number, number, number, number, number, number, number]

/** From the unit square to the four corners. */
export function projectionTo([p0, p1, p2, p3]: Quad): Projection {
  const dx1 = p1.x - p2.x
  const dx2 = p3.x - p2.x
  const dx3 = p0.x - p1.x + p2.x - p3.x
  const dy1 = p1.y - p2.y
  const dy2 = p3.y - p2.y
  const dy3 = p0.y - p1.y + p2.y - p3.y
  const det = dx1 * dy2 - dx2 * dy1
  const g = (dx3 * dy2 - dx2 * dy3) / det
  const h = (dx1 * dy3 - dx3 * dy1) / det
  return [
    p1.x - p0.x + g * p1.x,
    p3.x - p0.x + h * p3.x,
    p0.x,
    p1.y - p0.y + g * p1.y,
    p3.y - p0.y + h * p3.y,
    p0.y,
    g,
    h,
  ]
}

const rest = () => new Promise<void>((resolve) => setTimeout(resolve))

/** Cuts the sheet out and makes it a rectangle. Gives the browser a breath now and then. */
export async function flatten(
  source: Pixels,
  quad: Quad,
  size = flatSize(quad, source.width, source.height),
): Promise<Pixels> {
  const { data, width, height } = source
  const [a, b, c, d, e, f, g, h] = projectionTo(
    quad.map(({ x, y }) => ({ x: x * width - 0.5, y: y * height - 0.5 })) as Quad,
  )
  const out = new Uint8ClampedArray(size.width * size.height * 4)
  let since = performance.now()
  for (let row = 0; row < size.height; row += 1) {
    if (row % 32 === 0 && performance.now() - since > 40) {
      await rest()
      since = performance.now()
    }
    const v = (row + 0.5) / size.height
    for (let column = 0; column < size.width; column += 1) {
      const u = (column + 0.5) / size.width
      const w = g * u + h * v + 1
      const x = Math.min(width - 1, Math.max(0, (a * u + b * v + c) / w))
      const y = Math.min(height - 1, Math.max(0, (d * u + e * v + f) / w))
      const x0 = x | 0
      const y0 = y | 0
      const fx = x - x0
      const fy = y - y0
      const right = x0 + 1 < width ? 4 : 0
      const below = y0 + 1 < height ? width * 4 : 0
      const at = (y0 * width + x0) * 4
      const to = (row * size.width + column) * 4
      for (let k = 0; k < 3; k += 1) {
        const top = data[at + k] * (1 - fx) + data[at + right + k] * fx
        const low = data[at + below + k] * (1 - fx) + data[at + below + right + k] * fx
        out[to + k] = top * (1 - fy) + low * fy
      }
      out[to + 3] = 255
    }
  }
  return { data: out, ...size }
}

export type Look = 'colour' | 'grey' | 'ink' | 'photo'

/**
 * How light the bare paper is all over the page, on a coarse grid, per colour.
 * Dark spots such as pictures and headings are bridged from what lies round them.
 */
function paperLight({ data, width, height }: Pixels): { grid: Float32Array; columns: number; rows: number } {
  const columns = Math.max(2, Math.min(48, Math.round(width / 40)))
  const rows = Math.max(2, Math.min(64, Math.round(height / 40)))
  let grid = new Float32Array(columns * rows * 3)
  const counts = new Uint32Array(256)
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const [x0, x1] = [Math.floor((column * width) / columns), Math.ceil(((column + 1) * width) / columns)]
      const [y0, y1] = [Math.floor((row * height) / rows), Math.ceil(((row + 1) * height) / rows)]
      const stepX = Math.max(1, Math.floor((x1 - x0) / 20))
      const stepY = Math.max(1, Math.floor((y1 - y0) / 20))
      for (let k = 0; k < 3; k += 1) {
        counts.fill(0)
        let total = 0
        for (let y = y0; y < y1; y += stepY)
          for (let x = x0; x < x1; x += stepX) {
            counts[data[(y * width + x) * 4 + k]] += 1
            total += 1
          }
        let left = total * 0.15
        let value = 255
        while (value > 0 && (left -= counts[value]) > 0) value -= 1
        grid[(row * columns + column) * 3 + k] = value
      }
    }
  }
  // Lightest neighbour, then a blur: a dark photo on the page takes the light of the paper beside it.
  for (const bridge of [true, true, true, true, false, false]) {
    const next = new Float32Array(grid.length)
    const light = (at: number) => grid[at] * 0.299 + grid[at + 1] * 0.587 + grid[at + 2] * 0.114
    for (let row = 0; row < rows; row += 1)
      for (let column = 0; column < columns; column += 1) {
        const own = (row * columns + column) * 3
        let lightest = own
        let count = 0
        const sum = [0, 0, 0]
        for (let y = Math.max(0, row - 1); y <= Math.min(rows - 1, row + 1); y += 1)
          for (let x = Math.max(0, column - 1); x <= Math.min(columns - 1, column + 1); x += 1) {
            const at = (y * columns + x) * 3
            if (light(at) > light(lightest)) lightest = at
            for (let k = 0; k < 3; k += 1) sum[k] += grid[at + k]
            count += 1
          }
        // Only clearly darker spots are bridged, so a soft shadow is followed, not jumped over.
        const from = light(own) < light(lightest) * 0.65 ? lightest : own
        for (let k = 0; k < 3; k += 1) next[own + k] = bridge ? grid[from + k] : sum[k] / count
      }
    grid = next
  }
  return { grid, columns, rows }
}

/** Changes `pixels` in place. `photo` leaves them as they are. */
export async function cleanPaper(pixels: Pixels, look: Look): Promise<void> {
  if (look === 'photo') return
  const { data, width, height } = pixels
  const { grid, columns, rows } = paperLight(pixels)
  // Everything lighter than `white` of the paper turns white, and what is darker than `black` turns black.
  const [black, white] = look === 'ink' ? [0.56, 0.74] : look === 'grey' ? [0.16, 0.9] : [0.1, 0.92]
  let since = performance.now()
  for (let y = 0; y < height; y += 1) {
    if (y % 32 === 0 && performance.now() - since > 40) {
      await rest()
      since = performance.now()
    }
    const gy = Math.min(rows - 1, Math.max(0, ((y + 0.5) / height) * rows - 0.5))
    const top = Math.floor(gy)
    const low = Math.min(rows - 1, top + 1)
    for (let x = 0; x < width; x += 1) {
      const gx = Math.min(columns - 1, Math.max(0, ((x + 0.5) / width) * columns - 0.5))
      const left = Math.floor(gx)
      const right = Math.min(columns - 1, left + 1)
      const at = (y * width + x) * 4
      const level = [0, 0, 0]
      for (let k = 0; k < 3; k += 1) {
        const light =
          (grid[(top * columns + left) * 3 + k] * (1 - gx + left) +
            grid[(top * columns + right) * 3 + k] * (gx - left)) *
            (1 - gy + top) +
          (grid[(low * columns + left) * 3 + k] * (1 - gx + left) +
            grid[(low * columns + right) * 3 + k] * (gx - left)) *
            (gy - top)
        level[k] = data[at + k] / Math.max(32, light)
      }
      if (look !== 'colour') {
        const grey = level[0] * 0.299 + level[1] * 0.587 + level[2] * 0.114
        level[0] = grey
        level[1] = grey
        level[2] = grey
      }
      for (let k = 0; k < 3; k += 1) data[at + k] = Math.min(1, Math.max(0, (level[k] - black) / (white - black))) * 255
    }
  }
}
