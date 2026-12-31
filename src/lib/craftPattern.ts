/**
 * Turns a picture into a chart of squares for beads, stitches, bricks or
 * pixels. Colours are compared in OKLab, which is close to how different they
 * look.
 */
import { parseHex } from './contrast'
import type { Pixels } from './imagePixels'
import { extractPalette, rgbToOklab, type Lab } from './paletteExtract'

export type Chart = {
  cols: number
  rows: number
  /** The place of each square's colour in `colours`; −1 for an empty one. */
  cells: Int16Array
  colours: string[]
}

export const EMPTY = -1
export const MOST_COLOURS = 40

/** Letters and digits, without those that look alike. */
const SYMBOLS = [...'ABCDEFGHJKLMNPQRSTUVWXYZ23456789abdefghkmnqrt']

/** The sign for a colour, by its place in the chart. */
export const symbolOf = (place: number): string =>
  SYMBOLS[place % SYMBOLS.length] + "'".repeat(Math.floor(place / SYMBOLS.length))

const away = (a: Lab, b: Lab) => (a.L - b.L) ** 2 + (a.a - b.a) ** 2 + (a.b - b.b) ** 2

function nearest(lab: Lab, list: readonly Lab[]): number {
  let best = 0
  let least = Infinity
  list.forEach((item, i) => {
    const gap = away(lab, item)
    if (gap < least) [best, least] = [i, gap]
  })
  return best
}

const labOf = (hex: string) => rgbToOklab(parseHex(hex) ?? { r: 0, g: 0, b: 0 })

/** One pixel for each square: the average of all the picture's pixels in it. */
export function averageCells(image: Pixels, cols: number, rows: number): Pixels {
  const data = new Uint8ClampedArray(cols * rows * 4)
  const [w, h] = [image.width / cols, image.height / rows]
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const sum = [0, 0, 0, 0]
      let count = 0
      for (let y = Math.floor(row * h); y < Math.max(Math.floor(row * h) + 1, Math.floor((row + 1) * h)); y += 1) {
        for (let x = Math.floor(col * w); x < Math.max(Math.floor(col * w) + 1, Math.floor((col + 1) * w)); x += 1) {
          const at = (y * image.width + x) * 4
          const alpha = image.data[at + 3]
          sum[0] += image.data[at] * alpha
          sum[1] += image.data[at + 1] * alpha
          sum[2] += image.data[at + 2] * alpha
          sum[3] += alpha
          count += 1
        }
      }
      const at = (row * cols + col) * 4
      if (sum[3] > 0) for (let i = 0; i < 3; i += 1) data[at + i] = sum[i] / sum[3]
      data[at + 3] = sum[3] / count
    }
  }
  return { data, width: cols, height: rows }
}

export type ChartOptions = {
  /** The most colours to use. */
  colours: number
  /** Only these, when the maker has a box of beads or threads. Left out: the picture's own. */
  own?: readonly string[]
  /** Mixes neighbours to suggest colours in between. */
  dither?: boolean
  /** Gives lone squares the colour around them. */
  tidy?: boolean
}

/** A chart from one pixel for each square. */
export function makeChart(image: Pixels, options: ChartOptions): Chart {
  const { width: cols, height: rows, data } = image
  const most = Math.max(1, Math.min(MOST_COLOURS, options.colours))
  const own = options.own?.length ? [...new Set(options.own)] : null
  let colours = own ?? extractPalette(data, most).map((colour) => colour.hex)
  if (!colours.length) return { cols, rows, cells: new Int16Array(cols * rows).fill(EMPTY), colours: [] }

  const pixel: (Lab | null)[] = Array.from({ length: cols * rows }, (_, i) =>
    data[i * 4 + 3] < 128 ? null : rgbToOklab({ r: data[i * 4], g: data[i * 4 + 1], b: data[i * 4 + 2] }),
  )
  if (own && own.length > most) {
    // Of a large box, the colours that this picture needs most.
    const labs = own.map(labOf)
    const uses = labs.map(() => 0)
    for (const lab of pixel) if (lab) uses[nearest(lab, labs)] += 1
    colours = uses
      .map((count, i) => ({ count, i }))
      .sort((a, b) => b.count - a.count)
      .slice(0, most)
      .map(({ i }) => own[i])
  }
  const cells = options.dither ? spread(pixel, cols, rows, colours) : flat(pixel, colours)
  const chart = { cols, rows, cells, colours }
  return trim(options.tidy ? tidyCells(chart) : chart)
}

function flat(pixel: readonly (Lab | null)[], colours: readonly string[]): Int16Array {
  const labs = colours.map(labOf)
  return Int16Array.from(pixel, (lab) => (lab ? nearest(lab, labs) : EMPTY))
}

/** Floyd–Steinberg: what a square is off by is passed on to the ones after it. */
function spread(pixel: readonly (Lab | null)[], cols: number, rows: number, colours: readonly string[]): Int16Array {
  const labs = colours.map(labOf)
  const work = pixel.map((lab) => (lab ? { ...lab } : null))
  const cells = new Int16Array(cols * rows).fill(EMPTY)
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const lab = work[row * cols + col]
      if (!lab) continue
      const pick = nearest(lab, labs)
      cells[row * cols + col] = pick
      const off = { L: lab.L - labs[pick].L, a: lab.a - labs[pick].a, b: lab.b - labs[pick].b }
      for (const [dx, dy, part] of [
        [1, 0, 7],
        [-1, 1, 3],
        [0, 1, 5],
        [1, 1, 1],
      ]) {
        const next = col + dx < 0 || col + dx >= cols ? null : work[(row + dy) * cols + col + dx]
        if (!next) continue
        // A little less than all of it, or strong colours smear across the picture.
        next.L += (off.L * part * 0.85) / 16
        next.a += (off.a * part * 0.85) / 16
        next.b += (off.b * part * 0.85) / 16
      }
    }
  }
  return cells
}

/** Lone squares, with none of their colour beside them, take the colour that is most around them. */
export function tidyCells(chart: Chart): Chart {
  const { cols, rows, cells } = chart
  const next = cells.slice()
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const own = cells[row * cols + col]
      if (own === EMPTY) continue
      const around = new Map<number, number>()
      let alone = true
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          if ((!dx && !dy) || col + dx < 0 || col + dx >= cols || row + dy < 0 || row + dy >= rows) continue
          const other = cells[(row + dy) * cols + col + dx]
          if (other === own) alone = false
          if (other !== EMPTY) around.set(other, (around.get(other) ?? 0) + 1)
        }
      }
      const [top] = [...around].sort((a, b) => b[1] - a[1])
      if (alone && top) next[row * cols + col] = top[0]
    }
  }
  return { ...chart, cells: next }
}

/** Drops colours that no square uses, and puts the most used first. */
export function trim(chart: Chart): Chart {
  const count = countCells(chart)
  const order = count
    .map((uses, i) => ({ uses, i }))
    .filter((item) => item.uses)
    .sort((a, b) => b.uses - a.uses || a.i - b.i)
  const place = new Map(order.map((item, i) => [item.i, i]))
  return {
    ...chart,
    cells: chart.cells.map((cell) => place.get(cell) ?? EMPTY),
    colours: order.map((item) => chart.colours[item.i]),
  }
}

/** How many squares each colour has. */
export function countCells({ cells, colours }: Chart): number[] {
  const count = colours.map(() => 0)
  for (const cell of cells) if (cell !== EMPTY) count[cell] += 1
  return count
}

/** Squares painted by hand, by place: a colour, or null for an empty one. */
export type Edits = Readonly<Record<number, string | null>>

/** The chart with colours swapped for others, and then the squares painted by hand. */
export function applyEdits(chart: Chart, edits: Edits, swaps: Readonly<Record<string, string>>): Chart {
  const colours: string[] = []
  const place = (hex: string) => {
    const at = colours.indexOf(hex)
    return at < 0 ? colours.push(hex) - 1 : at
  }
  const now = chart.colours.map((hex) => place(swaps[hex] ?? hex))
  const cells = chart.cells.map((cell) => (cell === EMPTY ? EMPTY : now[cell]))
  for (const [at, hex] of Object.entries(edits))
    if (Number(at) < cells.length) cells[Number(at)] = hex === null ? EMPTY : place(hex)
  return { ...chart, cells, colours }
}

/** Every square of one shown colour becomes another, painted ones too. */
export function swapColour(
  chart: Chart,
  edits: Edits,
  swaps: Readonly<Record<string, string>>,
  from: string,
  to: string,
): { edits: Edits; swaps: Record<string, string> } {
  const next = { ...swaps }
  for (const hex of chart.colours) if ((swaps[hex] ?? hex) === from) next[hex] = to
  return {
    swaps: next,
    edits: Object.fromEntries(Object.entries(edits).map(([at, hex]) => [at, hex === from ? to : hex])),
  }
}

/** The squares on a straight line, so that a fast stroke leaves no gaps. */
export function lineCells(from: readonly [number, number], to: readonly [number, number]): [number, number][] {
  const steps = Math.max(Math.abs(to[0] - from[0]), Math.abs(to[1] - from[1]))
  return Array.from({ length: steps + 1 }, (_, i) => {
    const part = steps ? i / steps : 0
    return [Math.round(from[0] + (to[0] - from[0]) * part), Math.round(from[1] + (to[1] - from[1]) * part)]
  })
}

/** An empty chart to draw on. */
export const blankChart = (cols: number, rows: number, colours: string[]): Chart => ({
  cols,
  rows,
  cells: new Int16Array(cols * rows).fill(EMPTY),
  colours,
})

/** How the squares of a chart are shared out over sheets of paper. */
export function chartPages(cols: number, rows: number, across: number, down: number) {
  const pages: { col: number; row: number; cols: number; rows: number }[] = []
  for (let row = 0; row < rows; row += down)
    for (let col = 0; col < cols; col += across)
      pages.push({ col, row, cols: Math.min(across, cols - col), rows: Math.min(down, rows - row) })
  return pages
}
