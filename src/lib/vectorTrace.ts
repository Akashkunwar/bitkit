/**
 * Turns a picture into an SVG made of shapes: fewer colours, small specks
 * removed, and every patch of colour drawn as lines and curves.
 */
import { fitOutline, type Fitted, type Point } from './curveFit'

export type TraceOptions = {
  /** How many colours at most, from 2 to 32. */
  colours: number
  /** Black shapes only: everything darker than this, from 1 to 254. */
  threshold: number | null
  /** From 0 for every bend to 100 for soft curves. */
  smoothing: number
  /** Patches smaller than this many pixels of the original disappear into what is around them. */
  speckle: number
  /** Leaves out the colour that reaches the edges of the picture. */
  dropBackground: boolean
}

export type TraceResult = {
  svg: string
  /** Separate patches. */
  shapes: number
  /** Lines and curves in all of them. */
  points: number
  colours: string[]
}

export type TracePicture = { data: Uint8ClampedArray; width: number; height: number }

const NONE = 255
type Lab = [number, number, number]

const LINEAR = Array.from({ length: 256 }, (_, i) => {
  const s = i / 255
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
})
function toLab(r: number, g: number, b: number): Lab {
  const [x, y, z] = [LINEAR[r], LINEAR[g], LINEAR[b]]
  const l = Math.cbrt(0.4122214708 * x + 0.5363325363 * y + 0.0514459929 * z)
  const m = Math.cbrt(0.2119034982 * x + 0.6806995451 * y + 0.1073969566 * z)
  const s = Math.cbrt(0.0883024619 * x + 0.2817188376 * y + 0.6299787005 * z)
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ]
}
const gap = (a: Lab, b: Lab) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2

const hexOf = (rgb: number) => `#${rgb.toString(16).padStart(6, '0')}`

/** Pixels that look like their neighbours. The others are the soft edge between two colours. */
function findFlat({ data, width, height }: TracePicture): Uint8Array {
  const flat = new Uint8Array(width * height)
  const near = (a: number, b: number) =>
    data[b + 3] >= 128 &&
    Math.abs(data[a] - data[b]) + Math.abs(data[a + 1] - data[b + 1]) + Math.abs(data[a + 2] - data[b + 2]) <= 14
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1) {
      const i = y * width + x
      const at = i * 4
      if (data[at + 3] < 250) continue
      flat[i] =
        (x === 0 || near(at, at - 4)) &&
        (x === width - 1 || near(at, at + 4)) &&
        (y === 0 || near(at, at - width * 4)) &&
        (y === height - 1 || near(at, at + width * 4))
          ? 1
          : 0
    }
  return flat
}

/** The colours that stand for the whole picture, the most used first. */
export function pickColours(picture: TracePicture, count: number, flat = findFlat(picture)): number[] {
  const { data } = picture
  const total = picture.width * picture.height
  let seen = 0
  let calm = 0
  for (let i = 0; i < total; i += 1) {
    if (data[i * 4 + 3] >= 128) seen += 1
    calm += flat[i]
  }
  const onlyFlat = calm > seen * 0.2
  const exact = new Map<number, number>()
  const step = Math.max(1, Math.floor(seen / 400_000))
  for (let i = 0; i < total; i += step) {
    if (data[i * 4 + 3] < 128 || (onlyFlat && !flat[i])) continue
    const rgb = (data[i * 4] << 16) | (data[i * 4 + 1] << 8) | data[i * 4 + 2]
    exact.set(rgb, (exact.get(rgb) ?? 0) + 1)
  }
  // Near colours share a box, which stands for all of them.
  const boxes = new Map<number, { n: number; r: number; g: number; b: number; top: number; topN: number }>()
  for (const [rgb, n] of exact) {
    const [r, g, b] = [rgb >> 16, (rgb >> 8) & 255, rgb & 255]
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3)
    const box = boxes.get(key) ?? { n: 0, r: 0, g: 0, b: 0, top: rgb, topN: 0 }
    box.n += n
    box.r += r * n
    box.g += g * n
    box.b += b * n
    if (n > box.topN) [box.top, box.topN] = [rgb, n]
    boxes.set(key, box)
  }
  const list = [...boxes.values()].map((box) => ({
    ...box,
    lab: toLab(Math.round(box.r / box.n), Math.round(box.g / box.n), Math.round(box.b / box.n)),
  }))
  if (!list.length) return []

  // Start from colours that are both common and far apart, then settle.
  const centres: Lab[] = [list.reduce((a, b) => (b.n > a.n ? b : a)).lab]
  const least = list.map((item) => gap(item.lab, centres[0]))
  while (centres.length < count) {
    let best = -1
    let score = 0
    list.forEach((item, i) => {
      const value = least[i] * item.n ** 0.4
      if (least[i] > 0.0006 && value > score) [best, score] = [i, value]
    })
    if (best < 0) break
    centres.push(list[best].lab)
    list.forEach((item, i) => (least[i] = Math.min(least[i], gap(item.lab, list[best].lab))))
  }
  const owner = new Int32Array(list.length)
  const settle = () =>
    list.forEach((item, i) => {
      let best = 0
      for (let c = 1; c < centres.length; c += 1) if (gap(item.lab, centres[c]) < gap(item.lab, centres[best])) best = c
      owner[i] = best
    })
  for (let round = 0; round < 10; round += 1) {
    settle()
    const sums = centres.map(() => [0, 0, 0, 0])
    list.forEach((item, i) => {
      const sum = sums[owner[i]]
      for (let k = 0; k < 3; k += 1) sum[k] += item.lab[k] * item.n
      sum[3] += item.n
    })
    sums.forEach((sum, c) => {
      if (sum[3]) centres[c] = [sum[0] / sum[3], sum[1] / sum[3], sum[2] / sum[3]]
    })
  }
  settle()
  return centres
    .map((_, c) => {
      const mine = list.filter((_, i) => owner[i] === c)
      const n = mine.reduce((sum, item) => sum + item.n, 0)
      if (!n) return { n: 0, rgb: 0 }
      const top = mine.reduce((a, b) => (b.topN > a.topN ? b : a))
      // A logo has one exact colour here. A photo has none, so it gets the average.
      if (top.topN > n * 0.25) return { n, rgb: top.top }
      const mean = (key: 'r' | 'g' | 'b') => Math.round(mine.reduce((sum, item) => sum + item[key], 0) / n)
      return { n, rgb: (mean('r') << 16) | (mean('g') << 8) | mean('b') }
    })
    .filter((item) => item.n)
    .sort((a, b) => b.n - a.n)
    .map((item) => item.rgb)
}

/**
 * The middle of a thin line is never calm, but it is lighter or darker than
 * both its sides. The slope of an edge is always between its two sides.
 */
function findLines({ data, width, height }: TracePicture, flat: Uint8Array, reach: number): Uint8Array {
  const lines = new Uint8Array(width * height)
  const light = new Float32Array(width * height)
  for (let i = 0; i < light.length; i += 1)
    light[i] = data[i * 4 + 3] < 128 ? NaN : 0.3 * data[i * 4] + 0.6 * data[i * 4 + 1] + 0.1 * data[i * 4 + 2]
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1) {
      const i = y * width + x
      if (flat[i]) continue
      for (const [dx, dy] of [
        [reach, 0],
        [0, reach],
        [reach, reach],
        [reach, -reach],
      ]) {
        const [x1, y1, x2, y2] = [x - dx, y - dy, x + dx, y + dy]
        if (Math.min(x1, y1, x2, y2) < 0 || Math.max(x1, x2) >= width || Math.max(y1, y2) >= height) continue
        const one = light[y1 * width + x1] - light[i]
        const two = light[y2 * width + x2] - light[i]
        if (one * two > 0 && Math.min(Math.abs(one), Math.abs(two)) > 24) {
          lines[i] = 1
          break
        }
      }
    }
  return lines
}

/** Which colour each pixel gets. A soft edge goes to one of the two colours beside it, never to a third. */
function paintLabels(picture: TracePicture, palette: number[], flat: Uint8Array, reach: number): Uint8Array {
  const { data, width, height } = picture
  const labs = palette.map((rgb) => toLab(rgb >> 16, (rgb >> 8) & 255, rgb & 255))
  const labels = new Uint8Array(width * height).fill(NONE)
  const known = new Map<number, number>()
  const nearest = (rgb: number) => {
    const found = known.get(rgb)
    if (found !== undefined) return found
    const lab = toLab(rgb >> 16, (rgb >> 8) & 255, rgb & 255)
    let best = 0
    for (let c = 1; c < labs.length; c += 1) if (gap(lab, labs[c]) < gap(lab, labs[best])) best = c
    if (known.size < 200_000) known.set(rgb, best)
    return best
  }
  const rgbAt = (i: number) => (data[i * 4] << 16) | (data[i * 4 + 1] << 8) | data[i * 4 + 2]
  for (let i = 0; i < labels.length; i += 1) if (data[i * 4 + 3] >= 128) labels[i] = nearest(rgbAt(i))
  const first = labels.slice()
  const lines = findLines(picture, flat, reach)
  const sure = flat.slice()
  for (let i = 0; i < sure.length; i += 1) {
    if (!lines[i] || first[i] === NONE) continue
    const rgb = rgbAt(i)
    if (gap(toLab(rgb >> 16, (rgb >> 8) & 255, rgb & 255), labs[first[i]]) < 0.014) sure[i] = 1
  }
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1) {
      const i = y * width + x
      if (sure[i] || first[i] === NONE) continue
      const rgb = rgbAt(i)
      const lab = toLab(rgb >> 16, (rgb >> 8) & 255, rgb & 255)
      let best = -1
      let least = Infinity
      for (let v = Math.max(0, y - reach); v <= Math.min(height - 1, y + reach); v += 1)
        for (let u = Math.max(0, x - reach); u <= Math.min(width - 1, x + reach); u += 1) {
          const j = v * width + u
          if (!sure[j] || first[j] === NONE || first[j] === best) continue
          const away = gap(lab, labs[first[j]])
          if (away < least) [least, best] = [away, first[j]]
        }
      if (best >= 0) labels[i] = best
    }
  dropFringes(picture, labels, sure, labs)
  return labels
}

/** Numbers the connected patches. `same` says whether two touching pixels belong together. */
function patches(
  width: number,
  height: number,
  inside: (i: number) => boolean,
  same: (i: number, j: number) => boolean,
  diagonal = false,
): { ids: Int32Array; sizes: number[] } {
  const ids = new Int32Array(width * height).fill(-1)
  const sizes: number[] = []
  const queue = new Int32Array(width * height)
  for (let start = 0; start < ids.length; start += 1) {
    if (ids[start] >= 0 || !inside(start)) continue
    const id = sizes.length
    let [head, tail] = [0, 1]
    queue[0] = start
    ids[start] = id
    while (head < tail) {
      const i = queue[head]
      head += 1
      const x = i % width
      const y = (i - x) / width
      for (let dy = -1; dy <= 1; dy += 1)
        for (let dx = -1; dx <= 1; dx += 1) {
          if ((!dx && !dy) || (!diagonal && dx && dy)) continue
          const [u, v] = [x + dx, y + dy]
          if (u < 0 || v < 0 || u >= width || v >= height) continue
          const j = v * width + u
          if (ids[j] >= 0 || !inside(j) || !same(i, j)) continue
          ids[j] = id
          queue[tail] = j
          tail += 1
        }
    }
    sizes.push(tail)
  }
  return { ids, sizes }
}

/**
 * Thin lettering has no calm pixels, so its soft edge can look like some third
 * colour. A patch where no pixel is sure of its colour is such an edge, and its
 * pixels go to whichever colour beside them is nearer.
 */
function dropFringes(picture: TracePicture, labels: Uint8Array, sure: Uint8Array, labs: Lab[]): void {
  const { data, width, height } = picture
  const labAt = (i: number) => toLab(data[i * 4], data[i * 4 + 1], data[i * 4 + 2])
  const { ids, sizes } = patches(
    width,
    height,
    (i) => labels[i] !== NONE,
    (i, j) => labels[i] === labels[j],
  )
  const real = new Uint8Array(sizes.length)
  for (let i = 0; i < labels.length; i += 1) if (labels[i] !== NONE && !real[ids[i]] && sure[i]) real[ids[i]] = 1
  const open = new Uint8Array(labels.length)
  let left: number[] = []
  for (let i = 0; i < labels.length; i += 1)
    if (labels[i] !== NONE && !real[ids[i]]) {
      open[i] = 1
      left.push(i)
    }
  while (left.length) {
    const found: [number, number][] = []
    const rest: number[] = []
    for (const i of left) {
      const x = i % width
      const lab = labAt(i)
      let best = -1
      for (const j of [x ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i - width, i + width]) {
        if (j < 0 || j >= labels.length || open[j] || labels[j] === NONE) continue
        if (best < 0 || gap(lab, labs[labels[j]]) < gap(lab, labs[best])) best = labels[j]
      }
      if (best < 0) rest.push(i)
      else found.push([i, best])
    }
    if (!found.length) return
    for (const [i, label] of found) {
      labels[i] = label
      open[i] = 0
    }
    left = rest
  }
}

/** Gives each small patch the colour it touches most. */
function removeSpecks(labels: Uint8Array, width: number, height: number, smallest: number): void {
  if (smallest <= 1) return
  for (let round = 0; round < 3; round += 1) {
    const { ids, sizes } = patches(
      width,
      height,
      () => true,
      (i, j) => labels[i] === labels[j],
    )
    const small = sizes.map((size) => size < smallest)
    if (!small.some(Boolean)) return
    const votes = new Map<number, Map<number, number>>()
    const vote = (i: number, j: number) => {
      if (ids[i] === ids[j] || !small[ids[i]]) return
      const mine = votes.get(ids[i]) ?? new Map<number, number>()
      // Another speck counts less: it may be gone itself after this round.
      mine.set(labels[j], (mine.get(labels[j]) ?? 0) + (small[ids[j]] ? 0.1 : 1))
      votes.set(ids[i], mine)
    }
    for (let y = 0; y < height; y += 1)
      for (let x = 0; x < width; x += 1) {
        const i = y * width + x
        if (x + 1 < width) {
          vote(i, i + 1)
          vote(i + 1, i)
        }
        if (y + 1 < height) {
          vote(i, i + width)
          vote(i + width, i)
        }
      }
    const turned = new Map<number, number>()
    for (const [id, mine] of votes) turned.set(id, [...mine].reduce((a, b) => (b[1] > a[1] ? b : a))[0])
    if (!turned.size) return
    for (let i = 0; i < labels.length; i += 1) labels[i] = turned.get(ids[i]) ?? labels[i]
  }
}

function removeBackground(labels: Uint8Array, width: number, height: number): void {
  const border: number[] = []
  for (let x = 0; x < width; x += 1) border.push(x, (height - 1) * width + x)
  for (let y = 1; y < height - 1; y += 1) border.push(y * width, y * width + width - 1)
  const counts = new Map<number, number>()
  for (const i of border) counts.set(labels[i], (counts.get(labels[i]) ?? 0) + 1)
  counts.delete(NONE)
  if (!counts.size) return
  const back = [...counts].reduce((a, b) => (b[1] > a[1] ? b : a))[0]
  const { ids } = patches(
    width,
    height,
    (i) => labels[i] === back,
    () => true,
  )
  const gone = new Set(border.map((i) => ids[i]))
  for (let i = 0; i < labels.length; i += 1) if (ids[i] >= 0 && gone.has(ids[i])) labels[i] = NONE
}

/**
 * Walks around every patch with the inside on the right, first the outer edge
 * and then each hole, and gives the middle of every pixel edge it passes.
 */
function outlines(
  ids: Int32Array,
  count: number,
  width: number,
  height: number,
  /** How far the true edge lies from the pixel edge between two pixels, outwards, from -0.5 to 0.5. */
  shift: (inside: number, outside: number) => number,
): Point[][][] {
  const loops: Point[][][] = Array.from({ length: count }, () => [])
  const seen = new Uint8Array(ids.length)
  // Side 0 is the top of a pixel, walked to the right. Then right, bottom, left.
  const ahead = [1, 0, -1, 0]
  const down = [0, 1, 0, -1]
  const middleX = [0.5, 1, 0.5, 0]
  const middleY = [0, 0.5, 1, 0.5]
  const has = (x: number, y: number, id: number) =>
    x >= 0 && y >= 0 && x < width && y < height && ids[y * width + x] === id
  for (let i = 0; i < ids.length; i += 1) {
    const id = ids[i]
    if (id < 0) continue
    const x0 = i % width
    const y0 = (i - x0) / width
    for (let side0 = 0; side0 < 4; side0 += 1) {
      if (seen[i] & (1 << side0) || has(x0 + outX(side0), y0 + outY(side0), id)) continue
      const loop: Point[] = []
      let [x, y, side] = [x0, y0, side0]
      while (!(seen[y * width + x] & (1 << side))) {
        seen[y * width + x] |= 1 << side
        const [ox, oy] = [x + outX(side), y + outY(side)]
        const more = ox < 0 || oy < 0 || ox >= width || oy >= height ? 0 : shift(y * width + x, oy * width + ox)
        loop.push({ x: x + middleX[side] + outX(side) * more, y: y + middleY[side] + outY(side) * more })
        const [bx, by] = [x + ahead[side], y + down[side]]
        const [ax, ay] = [bx + outX(side), by + outY(side)]
        if (!has(bx, by, id)) side = (side + 1) % 4
        else if (has(ax, ay, id)) [x, y, side] = [ax, ay, (side + 3) % 4]
        else [x, y] = [bx, by]
      }
      loops[id].push(loop)
    }
  }
  return loops
}
/** From a pixel to the one on the other side of its top, right, bottom or left edge. */
const outX = (side: number) => (side === 1 ? 1 : side === 3 ? -1 : 0)
const outY = (side: number) => (side === 0 ? -1 : side === 2 ? 1 : 0)

function areaOf(loop: Point[]): number {
  let sum = 0
  loop.forEach((p, i) => {
    const q = loop[(i + 1) % loop.length]
    sum += p.x * q.y - q.x * p.y
  })
  return sum / 2
}

function pathText({ start, segments }: Fitted, scale: number, digits: number): string {
  const n = (value: number) => String(Number((value / scale).toFixed(digits)))
  const p = (point: Point) => `${n(point.x)} ${n(point.y)}`
  let text = `M${p(start)}`
  segments.forEach((segment, i) => {
    // Z draws the last straight line by itself.
    if (segment.line) text += i === segments.length - 1 ? '' : `L${p(segment.to)}`
    else text += `C${p(segment.a)} ${p(segment.b)} ${p(segment.to)}`
  })
  return `${text}Z`
}

/**
 * `scale` says how much larger `picture` is than the original: a small picture
 * is enlarged first, because its soft edges then say more precisely where a
 * shape ends. The SVG has the size of the original.
 */
export function traceToSvg(
  picture: TracePicture,
  options: TraceOptions,
  scale = 1,
  onProgress: (done: number) => void = () => undefined,
): TraceResult {
  const { data, width, height } = picture
  let palette: number[]
  let labels: Uint8Array
  if (options.threshold !== null) {
    palette = [0]
    labels = new Uint8Array(width * height).fill(NONE)
    for (let i = 0; i < labels.length; i += 1) {
      const at = i * 4
      const light = 0.2126 * data[at] + 0.7152 * data[at + 1] + 0.0722 * data[at + 2]
      if (data[at + 3] >= 128 && light < options.threshold) labels[i] = 0
    }
  } else {
    const flat = findFlat(picture)
    palette = pickColours(picture, Math.max(2, Math.min(32, options.colours)), flat)
    labels = paintLabels(picture, palette, flat, Math.max(2, Math.min(5, Math.ceil(scale * 1.7))))
  }
  onProgress(0.2)
  removeSpecks(labels, width, height, options.speckle * scale * scale)
  if (options.dropBackground && options.threshold === null) removeBackground(labels, width, height)
  onProgress(0.35)

  const areas = palette.map(() => 0)
  for (const label of labels) if (label !== NONE) areas[label] += 1
  const order = palette.map((_, i) => i).filter((i) => areas[i])
  order.sort((a, b) => areas[b] - areas[a])
  // The largest colour lies at the bottom, so it has rank 0.
  const rank = new Uint8Array(256).fill(NONE)
  order.forEach((label, i) => (rank[label] = i))

  /**
   * A soft pixel holds a share of each colour beside it. Where that share would
   * be one half is the place of the edge, much finer than a whole pixel.
   */
  const edgeShift = (inside: number, outside: number): number => {
    const share = (i: number): number => {
      const at = i * 4
      if (options.threshold !== null)
        return options.threshold - 0.2126 * data[at] - 0.7152 * data[at + 1] - 0.0722 * data[at + 2]
      const to = labels[outside]
      if (to === NONE) return data[at + 3] - 128
      const [a, b] = [palette[labels[inside]], palette[to]]
      let [along, whole] = [0, 0]
      for (const [k, move] of [
        [0, 16],
        [1, 8],
        [2, 0],
      ]) {
        const [from, away] = [(b >> move) & 255, ((a >> move) & 255) - ((b >> move) & 255)]
        along += (data[at + k] - from) * away
        whole += away * away
      }
      return whole ? Math.max(0, Math.min(1, along / whole)) - 0.5 : 0
    }
    const [one, two] = [share(inside), share(outside)]
    return one > 0 && two < 0 ? one / (one - two) - 0.5 : 0
  }

  const digits = Math.max(width, height) / scale > 200 ? 1 : 2
  const smoothing = Math.max(0, Math.min(100, options.smoothing)) / 100
  const groups: string[] = []
  let shapes = 0
  let points = 0
  order.forEach((label, layer) => {
    const mask = new Uint8Array(labels.length)
    let edge: number[] = []
    for (let i = 0; i < labels.length; i += 1) if (labels[i] === label) mask[i] = 1
    const above = (i: number) => rank[labels[i]] > layer && labels[i] !== NONE
    // Reach a little under the colours on top. Without it, a hair of white shows between two shapes.
    for (let i = 0; i < mask.length; i += 1) if (mask[i]) edge.push(i)
    for (let round = 0; round < 2; round += 1) {
      const next: number[] = []
      for (const i of edge) {
        const x = i % width
        for (const j of [x ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i - width, i + width])
          if (j >= 0 && j < mask.length && !mask[j] && above(j)) {
            mask[j] = 1
            next.push(j)
          }
      }
      edge = next
    }
    // A hole that other colours fill completely need not be a hole.
    const holes = patches(
      width,
      height,
      (i) => !mask[i],
      () => true,
      true,
    )
    const covered = holes.sizes.map(() => true)
    for (let i = 0; i < mask.length; i += 1) if (!mask[i] && !above(i)) covered[holes.ids[i]] = false
    for (let i = 0; i < mask.length; i += 1) if (!mask[i] && covered[holes.ids[i]]) mask[i] = 1

    const parts = patches(
      width,
      height,
      (i) => mask[i] === 1,
      () => true,
    )
    const paths: string[] = []
    for (const loops of outlines(parts.ids, parts.sizes.length, width, height, (i, j) =>
      labels[i] === label ? edgeShift(i, j) : 0,
    )) {
      let d = ''
      for (const loop of loops) {
        // A pinhole left by the threshold is a speck too.
        if (areaOf(loop) < 0 && -areaOf(loop) < options.speckle * scale * scale) continue
        const fitted = fitOutline(loop, smoothing)
        points += fitted.segments.length
        d += pathText(fitted, scale, digits)
      }
      if (d) paths.push(`<path d="${d}"/>`)
    }
    if (paths.length) {
      shapes += paths.length
      groups.push(`  <g fill="${hexOf(palette[label])}" fill-rule="evenodd">\n    ${paths.join('\n    ')}\n  </g>`)
    }
    onProgress(0.35 + (0.65 * (layer + 1)) / order.length)
  })
  const [w, h] = [Math.round(width / scale), Math.round(height / scale)]
  return {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">\n${groups.join('\n')}\n</svg>\n`,
    shapes,
    points,
    colours: order.map((label) => hexOf(palette[label])),
  }
}
