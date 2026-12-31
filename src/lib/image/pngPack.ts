import { zlibSync } from 'fflate'
import { pngChunk } from './pngChunk'

/**
 * Writes small PNG files. The browser's own encoder keeps every colour, uses
 * one filter and never tries a palette, so a screenshot saved with it comes out
 * larger than it went in. This one picks the smallest layout that holds the
 * picture and, when asked, first brings it down to a limited set of colours.
 */

export type Pixels = { data: Uint8ClampedArray | Uint8Array; width: number; height: number }

export const MOST_COLOURS = 256

/** Trying every filter on a 12-megapixel photo takes seconds and gains next to nothing. */
const TRY_ALL_BELOW = 3_000_000

type Rows = { bytes: Uint8Array; rowSize: number; step: number }
type Layout = { depth: number; type: number; rows: Rows; palette?: Uint8Array; clear?: Uint8Array }

/** The colours of a picture as [r, g, b, a] rows, or null when there are more than `most`. */
export function exactColours(image: Pixels, most = MOST_COLOURS): { list: Uint8Array; index: Uint8Array } | null {
  const { data } = image
  const count = image.width * image.height
  const seen = new Map<number, number>()
  const index = new Uint8Array(count)
  let last = -1
  let lastAt = 0
  for (let i = 0, p = 0; i < count; i += 1, p += 4) {
    // Every fully see-through pixel is the same one, whatever colour hides in it.
    const key = data[p + 3] ? ((data[p] << 24) | (data[p + 1] << 16) | (data[p + 2] << 8) | data[p + 3]) >>> 0 : 0
    if (key !== last) {
      let at = seen.get(key)
      if (at === undefined) {
        if (seen.size === most) return null
        at = seen.size
        seen.set(key, at)
      }
      last = key
      lastAt = at
    }
    index[i] = lastAt
  }
  const list = new Uint8Array(seen.size * 4)
  for (const [key, at] of seen) list.set([key >>> 24, (key >>> 16) & 255, (key >>> 8) & 255, key & 255], at * 4)
  return { list, index }
}

// Eyes notice green most and blue least. See-through pixels count by what is visible of them.
const [WR, WG, WB, WA] = [0.7, 1, 0.55, 0.9]

type Bins = { count: number; weight: Float64Array; at: Float64Array }

/** Counts the colours in groups of near-equal ones: five, six and five bits, and three for see-through. */
function gather(data: Pixels['data'], count: number): Bins {
  const weight = new Float64Array(1 << 19)
  const sums = new Float64Array(4 << 19)
  for (let i = 0, p = 0; i < count; i += 1, p += 4) {
    const a = data[p + 3]
    const share = a / 255
    const key = a
      ? ((data[p] >> 3) << 14) | ((data[p + 1] >> 2) << 8) | ((data[p + 2] >> 3) << 3) | (a === 255 ? 7 : (a * 7) >> 8)
      : 0
    weight[key] += 1
    const k = key * 4
    sums[k] += data[p] * share * WR
    sums[k + 1] += data[p + 1] * share * WG
    sums[k + 2] += data[p + 2] * share * WB
    sums[k + 3] += a * WA
  }
  const keys: number[] = []
  for (let key = 0; key < weight.length; key += 1) if (weight[key]) keys.push(key)
  const out: Bins = { count: keys.length, weight: new Float64Array(keys.length), at: new Float64Array(keys.length * 4) }
  keys.forEach((key, i) => {
    out.weight[i] = weight[key]
    for (let c = 0; c < 4; c += 1) out.at[i * 4 + c] = sums[key * 4 + c] / weight[key]
  })
  return out
}

type Box = { items: Uint32Array; spread: number; axis: number; mean: number }

function boxOf(bins: Bins, items: Uint32Array): Box {
  let best = { spread: 0, axis: 0, mean: 0 }
  for (let axis = 0; axis < 4; axis += 1) {
    let n = 0
    let sum = 0
    let square = 0
    for (const i of items) {
      const w = bins.weight[i]
      const v = bins.at[i * 4 + axis]
      n += w
      sum += w * v
      square += w * v * v
    }
    const spread = square - (sum * sum) / n
    if (spread > best.spread) best = { spread, axis, mean: sum / n }
  }
  return { items, ...best }
}

/** Splits the group with the most variety again and again, then lets the colours settle. */
function choosePalette(bins: Bins, colours: number): Float64Array {
  const boxes = [
    boxOf(
      bins,
      Uint32Array.from({ length: bins.count }, (_, i) => i),
    ),
  ]
  while (boxes.length < colours) {
    let at = 0
    for (let i = 1; i < boxes.length; i += 1) if (boxes[i].spread > boxes[at].spread) at = i
    const { items, axis, mean, spread } = boxes[at]
    if (spread < 1e-6 || items.length < 2) break
    const low = items.filter((i) => bins.at[i * 4 + axis] <= mean)
    const high = items.filter((i) => bins.at[i * 4 + axis] > mean)
    if (!low.length || !high.length) break
    boxes[at] = boxOf(bins, low)
    boxes.push(boxOf(bins, high))
  }

  const size = boxes.length
  const centres = new Float64Array(size * 4)
  const sums = new Float64Array(size * 4)
  const weights = new Float64Array(size)
  const settle = () => {
    for (let c = 0; c < size; c += 1) {
      if (!weights[c]) continue
      for (let k = 0; k < 4; k += 1) centres[c * 4 + k] = sums[c * 4 + k] / weights[c]
    }
  }
  const put = (item: number, centre: number) => {
    const w = bins.weight[item]
    weights[centre] += w
    for (let k = 0; k < 4; k += 1) sums[centre * 4 + k] += w * bins.at[item * 4 + k]
  }
  boxes.forEach(({ items }, c) => items.forEach((item) => put(item, c)))
  settle()
  for (let round = 0; round < 5; round += 1) {
    sums.fill(0)
    weights.fill(0)
    for (let i = 0; i < bins.count; i += 1) {
      const [x, y, z, w] = [bins.at[i * 4], bins.at[i * 4 + 1], bins.at[i * 4 + 2], bins.at[i * 4 + 3]]
      let near = 0
      let least = Infinity
      for (let c = 0; c < size; c += 1) {
        const dy = y - centres[c * 4 + 1]
        let d = dy * dy
        if (d >= least) continue
        const dx = x - centres[c * 4]
        const dz = z - centres[c * 4 + 2]
        const dw = w - centres[c * 4 + 3]
        d += dx * dx + dz * dz + dw * dw
        if (d < least) {
          least = d
          near = c
        }
      }
      put(i, near)
    }
    settle()
  }
  return centres
}

const clamp = (n: number) => (n < 0 ? 0 : n > 255 ? 255 : n)

/** Turns settled centres back into ordinary colours, each one once. */
function toColours(centres: Float64Array): Uint8Array {
  const seen = new Set<number>()
  const out: number[] = []
  for (let c = 0; c < centres.length; c += 4) {
    const a = Math.round(clamp(centres[c + 3] / WA))
    const share = a / 255
    const rgb = a
      ? [centres[c] / WR, centres[c + 1] / WG, centres[c + 2] / WB].map((n) => Math.round(clamp(n / share)))
      : [0, 0, 0]
    const key = ((rgb[0] << 24) | (rgb[1] << 16) | (rgb[2] << 8) | a) >>> 0
    if (seen.has(key)) continue
    seen.add(key)
    out.push(...rgb, a)
  }
  return Uint8Array.from(out)
}

/** Finds the nearest palette colour, remembering what was asked before. */
function nearestIn(list: Uint8Array): (r: number, g: number, b: number, a: number) => number {
  const size = list.length / 4
  const order = Array.from({ length: size }, (_, i) => i)
  const green = (i: number) => (list[i * 4 + 1] * list[i * 4 + 3]) / 255
  order.sort((a, b) => green(a) - green(b))
  const sorted = new Float32Array(size * 4)
  order.forEach((i, to) => {
    const share = list[i * 4 + 3] / 255
    sorted[to * 4] = list[i * 4] * share * WR
    sorted[to * 4 + 1] = list[i * 4 + 1] * share * WG
    sorted[to * 4 + 2] = list[i * 4 + 2] * share * WB
    sorted[to * 4 + 3] = list[i * 4 + 3] * WA
  })
  const keys = new Uint32Array(1 << 16)
  const values = new Int16Array(1 << 16).fill(-1)
  return (r, g, b, a) => {
    const key = ((r << 24) | (g << 16) | (b << 8) | a) >>> 0
    const slot = (Math.imul(key, 0x9e3779b1) >>> 16) & 0xffff
    if (values[slot] >= 0 && keys[slot] === key) return values[slot]
    const share = a / 255
    const x = r * share * WR
    const y = g * share * WG
    const z = b * share * WB
    const w = a * WA
    let low = 0
    let high = size - 1
    while (low < high) {
      const mid = (low + high) >> 1
      if (sorted[mid * 4 + 1] < y) low = mid + 1
      else high = mid
    }
    let least = Infinity
    let near = 0
    const look = (i: number): boolean => {
      const dy = sorted[i * 4 + 1] - y
      let d = dy * dy
      // Everything further along differs by at least this much.
      if (d >= least) return false
      const dx = sorted[i * 4] - x
      const dz = sorted[i * 4 + 2] - z
      const dw = sorted[i * 4 + 3] - w
      d += dx * dx + dz * dz + dw * dw
      if (d < least) {
        least = d
        near = i
      }
      return true
    }
    let up = low
    let down = low - 1
    let goUp = true
    let goDown = true
    while (goUp || goDown) {
      if (goUp) goUp = up < size && look(up++)
      if (goDown) goDown = down >= 0 && look(down--)
    }
    keys[slot] = key
    values[slot] = order[near]
    return order[near]
  }
}

/** The average square distance above which flat steps show and are better broken up with dots. */
const NEEDS_DITHER = 6

function mapPixels(image: Pixels, list: Uint8Array): Uint8Array {
  const { data, width, height } = image
  const nearest = nearestIn(list)
  const index = new Uint8Array(width * height)
  let error = 0
  for (let i = 0, p = 0; i < index.length; i += 1, p += 4) {
    const a = data[p + 3]
    const at = a ? nearest(data[p], data[p + 1], data[p + 2], a) : nearest(0, 0, 0, 0)
    index[i] = at
    if (!a) continue
    const q = at * 4
    error += (data[p] - list[q]) ** 2 + (data[p + 1] - list[q + 1]) ** 2 + (data[p + 2] - list[q + 2]) ** 2
  }
  if (error / index.length < NEEDS_DITHER) return index
  return dither(image, list, nearest)
}

/** Floyd-Steinberg, back and forth, a little softened so that flat areas stay flat. */
function dither(image: Pixels, list: Uint8Array, nearest: ReturnType<typeof nearestIn>): Uint8Array {
  const { data, width, height } = image
  const index = new Uint8Array(width * height)
  const strength = 0.85 / 16
  let here = new Float32Array((width + 2) * 4)
  let below = new Float32Array((width + 2) * 4)
  for (let y = 0; y < height; y += 1) {
    const right = y % 2 === 0
    const step = right ? 4 : -4
    for (let n = 0; n < width; n += 1) {
      const x = right ? n : width - 1 - n
      const p = (y * width + x) * 4
      const e = (x + 1) * 4
      if (!data[p + 3]) {
        index[y * width + x] = nearest(0, 0, 0, 0)
        continue
      }
      const r = Math.round(clamp(data[p] + here[e]))
      const g = Math.round(clamp(data[p + 1] + here[e + 1]))
      const b = Math.round(clamp(data[p + 2] + here[e + 2]))
      const a = Math.round(clamp(data[p + 3] + here[e + 3]))
      const at = nearest(r, g, b, a)
      index[y * width + x] = at
      const from = [r, g, b, a]
      for (let c = 0; c < 4; c += 1) {
        const off = (from[c] - list[at * 4 + c]) * strength
        if (!off) continue
        here[e + step + c] += off * 7
        below[e - step + c] += off * 3
        below[e + c] += off * 5
        below[e + step + c] += off
      }
    }
    ;[here, below] = [below, here]
    below.fill(0)
  }
  return index
}

/** Brings a picture down to `colours` colours. A picture that has no more than that is left exactly as it is. */
export function reduceColours(image: Pixels, colours: number): { list: Uint8Array; index: Uint8Array } {
  const most = Math.max(2, Math.min(MOST_COLOURS, Math.round(colours)))
  const exact = exactColours(image, most)
  if (exact) return exact
  const list = toColours(choosePalette(gather(image.data, image.width * image.height), most))
  return { list, index: mapPixels(image, list) }
}

function indexedLayout(image: Pixels, list: Uint8Array, index: Uint8Array): Layout {
  const size = list.length / 4
  // See-through entries go first, so the list of them can stop early. The rest go from dark to light.
  const order = Array.from({ length: size }, (_, i) => i).sort(
    (a, b) =>
      Number(list[a * 4 + 3] === 255) - Number(list[b * 4 + 3] === 255) ||
      list[a * 4] * 3 +
        list[a * 4 + 1] * 6 +
        list[a * 4 + 2] -
        (list[b * 4] * 3 + list[b * 4 + 1] * 6 + list[b * 4 + 2]),
  )
  const place = new Uint8Array(size)
  const palette = new Uint8Array(size * 3)
  const clear: number[] = []
  order.forEach((from, to) => {
    place[from] = to
    palette.set(list.subarray(from * 4, from * 4 + 3), to * 3)
    if (list[from * 4 + 3] < 255) clear.push(list[from * 4 + 3])
  })
  const depth = size <= 2 ? 1 : size <= 4 ? 2 : size <= 16 ? 4 : 8
  const rowSize = Math.ceil((image.width * depth) / 8)
  const bytes = new Uint8Array(rowSize * image.height)
  for (let y = 0; y < image.height; y += 1) {
    for (let x = 0; x < image.width; x += 1) {
      const value = place[index[y * image.width + x]]
      const bit = x * depth
      bytes[y * rowSize + (bit >> 3)] |= value << (8 - depth - (bit & 7))
    }
  }
  return { depth, type: 3, rows: { bytes, rowSize, step: 1 }, palette, clear: Uint8Array.from(clear) }
}

function fullLayout(image: Pixels): Layout {
  const { data, width, height } = image
  let opaque = true
  let grey = true
  for (let p = 0; p < width * height * 4 && (opaque || grey); p += 4) {
    if (data[p + 3] !== 255) opaque = false
    if (data[p + 3] && (data[p] !== data[p + 1] || data[p] !== data[p + 2])) grey = false
  }
  const channels = grey ? (opaque ? [0] : [0, 3]) : opaque ? [0, 1, 2] : [0, 1, 2, 3]
  const step = channels.length
  const bytes = new Uint8Array(width * height * step)
  for (let i = 0, p = 0, q = 0; i < width * height; i += 1, p += 4, q += step) {
    if (!data[p + 3]) continue
    for (let c = 0; c < step; c += 1) bytes[q + c] = data[p + channels[c]]
  }
  return { depth: 8, type: grey ? (opaque ? 0 : 4) : opaque ? 2 : 6, rows: { bytes, rowSize: width * step, step } }
}

const FILTERS = [0, 1, 2, 3, 4] as const

function filterRow(kind: number, row: Uint8Array, above: Uint8Array | null, step: number, out: Uint8Array): number {
  let sum = 0
  for (let i = 0; i < row.length; i += 1) {
    const left = i >= step ? row[i - step] : 0
    const up = above ? above[i] : 0
    let guess = 0
    if (kind === 1) guess = left
    else if (kind === 2) guess = up
    else if (kind === 3) guess = (left + up) >> 1
    else if (kind === 4) {
      const corner = above && i >= step ? above[i - step] : 0
      const base = left + up - corner
      const [dl, du, dc] = [Math.abs(base - left), Math.abs(base - up), Math.abs(base - corner)]
      guess = dl <= du && dl <= dc ? left : du <= dc ? up : corner
    }
    const value = (row[i] - guess) & 255
    out[i] = value
    sum += value < 128 ? value : 256 - value
  }
  return sum
}

/** Filters every row the same way, or, with -1, each row the way that leaves the smallest numbers. */
function filtered({ bytes, rowSize, step }: Rows, height: number, kind: number): Uint8Array {
  const out = new Uint8Array((rowSize + 1) * height)
  const trial = new Uint8Array(rowSize)
  for (let y = 0; y < height; y += 1) {
    const row = bytes.subarray(y * rowSize, (y + 1) * rowSize)
    const above = y ? bytes.subarray((y - 1) * rowSize, y * rowSize) : null
    const at = y * (rowSize + 1)
    const target = out.subarray(at + 1, at + 1 + rowSize)
    if (kind >= 0) {
      out[at] = kind
      filterRow(kind, row, above, step, target)
      continue
    }
    let least = Infinity
    for (const next of FILTERS) {
      const sum = filterRow(next, row, above, step, trial)
      if (sum >= least) continue
      least = sum
      out[at] = next
      target.set(trial)
    }
  }
  return out
}

function write(image: Pixels, layout: Layout): Uint8Array {
  const { depth, type, rows, palette, clear } = layout
  const small = image.width * image.height < TRY_ALL_BELOW
  // Neighbouring numbers in a palette say nothing about the colours, so those rows are best left alone.
  const ways = type === 3 ? (depth === 8 && small ? [0, -1] : [0]) : small ? [-1, 0, 2, 4] : [-1]
  let packed: Uint8Array | null = null
  for (const way of ways) {
    const next = zlibSync(filtered(rows, image.height, way), { level: small ? 9 : 7, mem: 9 })
    if (!packed || next.length < packed.length) packed = next
  }
  const head = new Uint8Array(13)
  const view = new DataView(head.buffer)
  view.setUint32(0, image.width)
  view.setUint32(4, image.height)
  head.set([depth, type, 0, 0, 0], 8)
  const parts = [Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]), pngChunk('IHDR', head)]
  if (palette) parts.push(pngChunk('PLTE', palette))
  if (clear?.length) parts.push(pngChunk('tRNS', clear))
  parts.push(pngChunk('IDAT', packed!), pngChunk('IEND', new Uint8Array()))
  const out = new Uint8Array(parts.reduce((n, part) => n + part.length, 0))
  let at = 0
  for (const part of parts) {
    out.set(part, at)
    at += part.length
  }
  return out
}

/** A big photo that takes more bits than this for each pixel is not worth the seconds of a second try. */
const PHOTO_BITS = 3
const QUICK_PIXELS = 2_000_000

/**
 * A PNG of these pixels. Without `colours` every pixel stays exactly as it is;
 * with it, the picture gets at most that many colours. A smooth blend can pack
 * better with all of its colours, and then it keeps them.
 */
export function packPng(image: Pixels, colours?: number): Uint8Array {
  const exact = () => {
    const few = exactColours(image)
    return write(image, few ? indexedLayout(image, few.list, few.index) : fullLayout(image))
  }
  if (!colours) return exact()
  const { list, index } = reduceColours(image, colours)
  const reduced = write(image, indexedLayout(image, list, index))
  const pixels = image.width * image.height
  if (pixels > QUICK_PIXELS && (reduced.length * 8) / pixels > PHOTO_BITS) return reduced
  const whole = exact()
  return whole.length <= reduced.length ? whole : reduced
}

/** Whether a PNG has a list of its colours, 256 at most. */
export const hasPalette = (png: Uint8Array): boolean => png[25] === 3
