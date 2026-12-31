/**
 * Letter shapes from the visitor's own fonts.
 *
 * The bundled fonts leave out Chinese, Japanese and Korean, which would be
 * tens of megabytes, and emoji and rare signs. The browser can draw all of
 * those, but never hands over the shapes, only pixels. So the text is drawn
 * large and the edge of the ink is followed. The result is a real outline that
 * stays sharp at any size and sits in the PDF as text.
 */
import { EM, type Outline, type OutlinePoint } from './trueType'

export type Traced = { outline: Outline; advance: number }

/** Pixels per letter size. At 400 an edge is off by less than a thousandth of the letter. */
const SIZE = 400
/** Keeps a very long word within what phones allow for a canvas. */
const MAX_WIDTH = 4000
const FAMILY = `'Noto Sans', 'Helvetica Neue', Helvetica, Arial, sans-serif`

type Canvas = HTMLCanvasElement | OffscreenCanvas
type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

function makeContext(width: number, height: number): Context | null {
  let canvas: Canvas
  if (typeof document !== 'undefined') {
    canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
  } else if (typeof OffscreenCanvas !== 'undefined') canvas = new OffscreenCanvas(width, height)
  else return null
  try {
    return canvas.getContext('2d', { willReadFrequently: true }) as Context | null
  } catch {
    return null
  }
}

/**
 * Follows the edge of the ink. `ink` holds 0 to 1 for each pixel; the edge is
 * where it crosses one half, placed between pixels by how strong each side is.
 * Outer edges and holes come out in opposite directions, which is what tells a
 * font renderer to leave the holes empty. The outermost pixels must be blank.
 */
export function followEdges(ink: Float32Array, width: number, height: number): { x: number; y: number }[][] {
  // Every crossing is named after the pixel left of it or above it.
  const next = new Map<number, number>()
  const across = (x: number, y: number) => (y * width + x) * 2
  const down = (x: number, y: number) => (y * width + x) * 2 + 1
  for (let y = 0; y < height - 1; y += 1) {
    for (let x = 0; x < width - 1; x += 1) {
      const at = y * width + x
      const a = ink[at] > 0.5
      const b = ink[at + 1] > 0.5
      const c = ink[at + width + 1] > 0.5
      const d = ink[at + width] > 0.5
      if (a === b && b === c && c === d) continue
      // The four sides in clockwise order, each with the pixel it leaves and the one it reaches.
      const sides = [across(x, y), down(x + 1, y), across(x, y + 1), down(x, y)]
      const corners = [a, b, c, d]
      for (let i = 0; i < 4; i += 1) {
        if (!corners[i] || corners[(i + 1) % 4]) continue
        let back = i
        do back = (back + 3) % 4
        while (corners[back] || !corners[(back + 1) % 4])
        next.set(sides[i], sides[back])
      }
    }
  }

  const pointOf = (edge: number) => {
    const at = edge >> 1
    const [x, y] = [at % width, Math.floor(at / width)]
    const here = ink[at]
    const there = ink[edge & 1 ? at + width : at + 1]
    const part = (0.5 - here) / (there - here)
    return edge & 1 ? { x, y: y + part } : { x: x + part, y }
  }
  const loops: { x: number; y: number }[][] = []
  for (const start of [...next.keys()]) {
    if (!next.has(start)) continue
    const loop: { x: number; y: number }[] = []
    let edge: number | undefined = start
    while (edge !== undefined) {
      loop.push(pointOf(edge))
      const following: number | undefined = next.get(edge)
      next.delete(edge)
      edge = following !== undefined && next.has(following) ? following : undefined
    }
    if (loop.length > 2) loops.push(loop)
  }
  return loops
}

/** Drops points that sit within `slack` of the line between their neighbours. */
export function simplify<P extends { x: number; y: number }>(loop: P[], slack: number): P[] {
  if (loop.length < 4) return loop
  // A closed loop has no ends, so it is cut at its first point and the one farthest from it.
  const far = loop.reduce(
    (best, p, i) => {
      const distance = Math.hypot(p.x - loop[0].x, p.y - loop[0].y)
      return distance > best.distance ? { distance, i } : best
    },
    { distance: -1, i: 0 },
  ).i
  const keep = new Uint8Array(loop.length + 1)
  keep[0] = keep[far] = keep[loop.length] = 1
  const stack: [number, number][] = [
    [0, far],
    [far, loop.length],
  ]
  while (stack.length) {
    const [from, to] = stack.pop()!
    const a = loop[from]
    const b = loop[to % loop.length]
    const [dx, dy] = [b.x - a.x, b.y - a.y]
    const length = Math.hypot(dx, dy)
    let worst = slack
    let at = -1
    for (let i = from + 1; i < to; i += 1) {
      const p = loop[i]
      const away = length ? Math.abs(dy * (p.x - a.x) - dx * (p.y - a.y)) / length : Math.hypot(p.x - a.x, p.y - a.y)
      if (away > worst) [worst, at] = [away, i]
    }
    if (at < 0) continue
    keep[at] = 1
    stack.push([from, at], [at, to])
  }
  return loop.filter((_, i) => keep[i])
}

const lightness = (rgba: Uint8ClampedArray, i: number) =>
  0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2]

/** Two groups of pixels closer together than this are one colour with some shading. */
const ONE_SHADE = 60
/** And so is a picture whose brighter pixels are no lighter than this, such as a shaded blue ball. */
const LIGHT = 180
/** Darker than this is ink in a picture that is mostly light. */
const DARK = 135

/**
 * The lightness below which a colour picture is inked: halfway between the two
 * clearest groups of its pixels, such as the white letters of 🆗 and the blue
 * behind them. A picture of mostly one shade is filled if that is dark. If it is
 * light, only its dark parts are.
 */
function inkLevel(counts: Uint32Array): number {
  const total = counts.reduce((sum, n) => sum + n, 0)
  const sum = counts.reduce((all, n, shade) => all + n * shade, 0)
  let best = { spread: -1, dark: 0, light: 0 }
  let below = 0
  let sumBelow = 0
  for (let shade = 0; shade < 256; shade += 1) {
    below += counts[shade]
    sumBelow += counts[shade] * shade
    if (!below || below === total) continue
    const dark = sumBelow / below
    const light = (sum - sumBelow) / (total - below)
    const spread = below * (total - below) * (light - dark) ** 2
    if (spread > best.spread) best = { spread, dark, light }
  }
  if (best.light - best.dark < ONE_SHADE || best.light < LIGHT) return sum / total < 150 ? Infinity : DARK
  return (best.dark + best.light) / 2
}

/** How much ink each pixel holds. A colour emoji becomes a drawing in one colour: its outer edge and its dark parts. */
export function inkOf(rgba: Uint8ClampedArray, width: number, height: number, line: number): Float32Array {
  const ink = new Float32Array(width * height)
  const shades = new Uint32Array(256)
  let solid = 0
  let coloured = 0
  for (let i = 0; i < ink.length; i += 1) {
    ink[i] = rgba[i * 4 + 3] / 255
    if (ink[i] < 0.9) continue
    solid += 1
    shades[Math.round(lightness(rgba, i))] += 1
    if (Math.max(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]) > 60) coloured += 1
  }
  if (!solid || coloured / solid < 0.02) return ink
  const level = inkLevel(shades)

  // Sums over any box in four look-ups, to find pixels close to the outer edge.
  const sums = new Float64Array((width + 1) * (height + 1))
  for (let y = 0; y < height; y += 1) {
    let row = 0
    for (let x = 0; x < width; x += 1) {
      row += ink[y * width + x]
      sums[(y + 1) * (width + 1) + x + 1] = sums[y * (width + 1) + x + 1] + row
    }
  }
  const out = new Float32Array(ink.length)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = y * width + x
      if (!ink[i]) continue
      const [x0, x1] = [Math.max(0, x - line), Math.min(width, x + line + 1)]
      const [y0, y1] = [Math.max(0, y - line), Math.min(height, y + line + 1)]
      const at = (cx: number, cy: number) => sums[cy * (width + 1) + cx]
      const filled = at(x1, y1) - at(x0, y1) - at(x1, y0) + at(x0, y0)
      const edge = filled < (2 * line + 1) ** 2 * 0.98
      out[i] = edge ? ink[i] : Math.min(1, Math.max(0, (level - lightness(rgba, i)) / 50 + 0.5))
    }
  }
  return out
}

/** The shape of a piece of text in the visitor's fonts, or null where there is nothing to draw with. */
export function traceText(text: string, bold: boolean): Traced | null {
  const probe = makeContext(1, 1)
  if (!probe) return null
  const fontAt = (size: number) => `${bold ? 700 : 400} ${size}px ${FAMILY}`
  probe.font = fontAt(SIZE)
  let size = SIZE
  let box = probe.measureText(text)
  const wide = box.actualBoundingBoxLeft + box.actualBoundingBoxRight
  if (wide > MAX_WIDTH) {
    size = Math.max(16, Math.floor((SIZE * MAX_WIDTH) / wide))
    probe.font = fontAt(size)
    box = probe.measureText(text)
  }
  const advance = (box.width / size) * EM
  const pad = 3
  const left = Math.ceil(box.actualBoundingBoxLeft) + pad
  const top = Math.ceil(box.actualBoundingBoxAscent) + pad
  const width = left + Math.ceil(box.actualBoundingBoxRight) + pad
  const height = top + Math.ceil(box.actualBoundingBoxDescent) + pad
  if (!(width > pad * 2) || !(height > pad * 2)) return { outline: [], advance }

  const ctx = makeContext(width, height)
  if (!ctx) return null
  ctx.font = fontAt(size)
  ctx.fillStyle = '#000'
  ctx.fillText(text, left, top)
  const { data } = ctx.getImageData(0, 0, width, height)
  // A blank rim, so every edge closes even if a letter reaches past its measured box.
  for (let x = 0; x < width; x += 1) data[x * 4 + 3] = data[((height - 1) * width + x) * 4 + 3] = 0
  for (let y = 0; y < height; y += 1) data[y * width * 4 + 3] = data[(y * width + width - 1) * 4 + 3] = 0

  const ink = inkOf(data, width, height, Math.max(1, Math.round(size * 0.028)))
  const toUnits = (p: { x: number; y: number }): OutlinePoint => ({
    x: ((p.x + 0.5 - left) / size) * EM,
    y: ((top - p.y - 0.5) / size) * EM,
    on: true,
  })
  const outline = followEdges(ink, width, height)
    .map((loop) => simplify(loop, 0.25).map(toUnits))
    .filter((loop) => loop.length > 2)
  return { outline, advance }
}
