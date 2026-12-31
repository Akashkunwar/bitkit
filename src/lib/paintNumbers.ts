/**
 * Paint by numbers: splits a picture into areas of few colours, joins areas too
 * small to paint to their neighbours, and finds a place for each number.
 */
import { parseHex } from './contrast'
import { extractPalette, rgbToOklab } from './paletteExtract'
import type { Pixels } from './imagePixels'

export type PaintArea = {
  /** The place of its colour in `colours`. */
  colour: number
  /** Pixels in it. */
  size: number
  /** The spot farthest from its edge, and how far that is. */
  x: number
  y: number
  room: number
}

export type PaintPlan = {
  width: number
  height: number
  /** The colour of each pixel, by its place in `colours`. */
  labels: Uint8Array
  colours: string[]
  areas: PaintArea[]
}

/** Every pixel gets the nearest colour. Clear parts count as white paper. */
function label(image: Pixels, colours: readonly string[]): Uint8Array {
  const labs = colours.map((hex) => rgbToOklab(parseHex(hex)!))
  // Five bits of each channel are plenty to tell paints apart, and make each colour a look-up.
  const known = new Int16Array(32768).fill(-1)
  const out = new Uint8Array(image.width * image.height)
  const { data } = image
  for (let i = 0; i < out.length; i += 1) {
    const alpha = data[i * 4 + 3] / 255
    const [r, g, b] = [0, 1, 2].map((c) => data[i * 4 + c] * alpha + 255 * (1 - alpha))
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3)
    if (known[key] < 0) {
      const lab = rgbToOklab({ r, g, b })
      let least = Infinity
      labs.forEach((item, at) => {
        const gap = (item.L - lab.L) ** 2 + (item.a - lab.a) ** 2 + (item.b - lab.b) ** 2
        if (gap < least) {
          least = gap
          known[key] = at
        }
      })
    }
    out[i] = known[key]
  }
  return out
}

/** Numbers the connected areas of one colour. */
function split(labels: Uint8Array, width: number, height: number): { area: Int32Array; sizes: number[] } {
  const area = new Int32Array(labels.length).fill(-1)
  const sizes: number[] = []
  const stack = new Int32Array(labels.length)
  for (let start = 0; start < labels.length; start += 1) {
    if (area[start] >= 0) continue
    const id = sizes.length
    const colour = labels[start]
    let top = 0
    let size = 0
    stack[top++] = start
    area[start] = id
    while (top) {
      const at = stack[--top]
      size += 1
      const x = at % width
      const visit = (next: number) => {
        if (area[next] < 0 && labels[next] === colour) {
          area[next] = id
          stack[top++] = next
        }
      }
      if (x > 0) visit(at - 1)
      if (x < width - 1) visit(at + 1)
      if (at >= width) visit(at - width)
      if (at < width * (height - 1)) visit(at + width)
    }
    sizes.push(size)
  }
  return { area, sizes }
}

/** Gives the areas to drop the colour they share the longest edge with. */
function join(
  labels: Uint8Array,
  width: number,
  height: number,
  drop: (area: Int32Array, sizes: number[]) => (id: number) => boolean,
): void {
  for (let round = 0; round < 6; round += 1) {
    const { area, sizes } = split(labels, width, height)
    const small = drop(area, sizes)
    const edges = new Map<number, Map<number, number>>()
    const touch = (id: number, colour: number) => {
      let list = edges.get(id)
      if (!list) edges.set(id, (list = new Map()))
      list.set(colour, (list.get(colour) ?? 0) + 1)
    }
    const compare = (a: number, b: number) => {
      if (area[a] === area[b]) return
      if (small(area[a])) touch(area[a], labels[b])
      if (small(area[b])) touch(area[b], labels[a])
    }
    for (let at = 0; at < labels.length; at += 1) {
      if (at % width < width - 1) compare(at, at + 1)
      if (at + width < labels.length) compare(at, at + width)
    }
    if (!edges.size) return
    const next = new Map([...edges].map(([id, list]) => [id, [...list].sort((a, b) => b[1] - a[1])[0][0]]))
    for (let at = 0; at < labels.length; at += 1) labels[at] = next.get(area[at]) ?? labels[at]
  }
}

/** The widest spot of each area, for its number. */
function place(
  labels: Uint8Array,
  width: number,
  height: number,
  { area, sizes } = split(labels, width, height),
): PaintArea[] {
  const far = new Float32Array(labels.length).fill(1e6)
  const diagonal = Math.SQRT2
  // How far each pixel is from another area, in two sweeps.
  const sweep = (order: 1 | -1) => {
    const [first, last] = order === 1 ? [0, labels.length] : [labels.length - 1, -1]
    for (let at = first; at !== last; at += order) {
      const x = at % width
      const near = (dx: number, dy: number, step: number) => {
        const nx = x + dx
        const next = at + dx + dy * width
        // The edge of the picture is an edge too.
        const gap =
          nx < 0 || nx >= width || next < 0 || next >= labels.length || area[next] !== area[at] ? 0 : far[next]
        if (gap + step < far[at]) far[at] = gap + step
      }
      near(-order, 0, 1)
      near(0, -order, 1)
      near(-order, -order, diagonal)
      near(order, -order, diagonal)
    }
  }
  sweep(1)
  sweep(-1)
  const areas: PaintArea[] = sizes.map((size) => ({ colour: 0, size, x: 0, y: 0, room: 0 }))
  for (let at = 0; at < labels.length; at += 1) {
    const one = areas[area[at]]
    if (far[at] > one.room) {
      one.room = far[at]
      one.x = at % width
      one.y = Math.floor(at / width)
      one.colour = labels[at]
    }
  }
  return areas
}

export type PaintOptions = {
  colours: number
  own?: readonly string[]
  /** The smallest area to keep, in pixels. */
  least: number
  /** Half the width an area must have at its widest, in pixels. */
  slim: number
}

export function planPaint(image: Pixels, options: PaintOptions): PaintPlan {
  const { width, height } = image
  let colours = options.own?.length
    ? [...new Set(options.own)].slice(0, 255)
    : extractPalette(image.data, options.colours).map((colour) => colour.hex)
  if (!colours.length) colours = ['#ffffff']
  let labels = label(image, colours)
  const uses = (list: Uint8Array) => {
    const count = colours.map(() => 0)
    for (const at of list) count[at] += 1
    return count
  }
  if (colours.length > options.colours) {
    const count = uses(labels)
    colours = colours
      .map((hex, i) => ({ hex, count: count[i] }))
      .sort((a, b) => b.count - a.count)
      .slice(0, options.colours)
      .map((item) => item.hex)
    labels = label(image, colours)
  }
  join(labels, width, height, (_, sizes) => (id) => sizes[id] < options.least)
  // Then slivers that no brush and no number would fit in.
  join(labels, width, height, (area, sizes) => {
    const areas = place(labels, width, height, { area, sizes })
    return (id) => areas[id].room < options.slim
  })
  // Colours that lost all their areas are not in the list to buy.
  const count = uses(labels)
  const kept = colours.map((_, i) => i).filter((i) => count[i])
  const now = new Map(kept.map((old, i) => [old, i]))
  labels = labels.map((at) => now.get(at) ?? 0)
  return { width, height, labels, colours: kept.map((i) => colours[i]), areas: place(labels, width, height) }
}
