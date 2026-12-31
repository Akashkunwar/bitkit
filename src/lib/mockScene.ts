/**
 * Where everything in a mockup goes: devices turned in space, two or three of
 * them in one scene, and the size of the finished picture. No drawing here, so
 * it can be tested; mockPaint.ts does that.
 */

export type Point = { x: number; y: number }

/** Degrees. All three at 0 is a device seen straight from the front. */
export type Angle = {
  /** Around its upright axis; above 0 the left side comes closer. */
  turn: number
  /** Around its level axis; above 0 the top leans away. */
  lean: number
  /** On the page, like the hand of a clock. */
  tilt: number
}

export const FLAT: Angle = { turn: 0, lean: 0, tilt: 0 }

/** The distance of the eye, in lengths of the longest side. Nearer looks distorted, further looks flat. */
const EYE = 3.2

/**
 * Gives a function that says where a point of the device lands on the page.
 * `x` and `y` are in the device's own pixels, `z` is how far it lies behind the
 * front; the middle of the front lands on 0, 0.
 */
export function projector(size: { width: number; height: number }, angle: Angle) {
  const rad = Math.PI / 180
  const [ct, st] = [Math.cos(angle.turn * rad), Math.sin(angle.turn * rad)]
  const [cl, sl] = [Math.cos(angle.lean * rad), Math.sin(angle.lean * rad)]
  const [cr, sr] = [Math.cos(angle.tilt * rad), Math.sin(angle.tilt * rad)]
  const eye = Math.max(size.width, size.height) * EYE
  return (x: number, y: number, z = 0): Point => {
    const px = x - size.width / 2
    const py = y - size.height / 2
    const x1 = px * ct - z * st
    const near1 = -px * st - z * ct
    const y2 = py * cl - near1 * sl
    const near2 = py * sl + near1 * cl
    const grow = eye / Math.max(eye * 0.05, eye - near2)
    return { x: (x1 * cr - y2 * sr) * grow, y: (x1 * sr + y2 * cr) * grow }
  }
}

/** True when the front is seen head on, so it can be drawn as it is. */
export const isFlat = (angle: Angle) => !angle.turn && !angle.lean

/** The outline around a set of points, in order. The outline of any solid box, seen from anywhere. */
export function hull(points: readonly Point[]): Point[] {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y)
  if (sorted.length < 3) return sorted
  const turnOf = (o: Point, a: Point, b: Point) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)
  const half = (list: readonly Point[]) => {
    const out: Point[] = []
    for (const point of list) {
      while (out.length > 1 && turnOf(out[out.length - 2], out[out.length - 1], point) <= 0) out.pop()
      out.push(point)
    }
    return out.slice(0, -1)
  }
  return [...half(sorted), ...half(sorted.reverse())]
}

/**
 * The nine numbers that take a point on the page back to the front of the
 * device: x = (a·X + b·Y + c) / (g·X + h·Y + i), and y with d, e, f.
 */
export function unproject(size: { width: number; height: number }, at: (x: number, y: number) => Point): number[] {
  const { width: w, height: h } = size
  const [p0, p1, p2, p3] = [at(0, 0), at(w, 0), at(w, h), at(0, h)]
  const dx1 = p1.x - p2.x
  const dx2 = p3.x - p2.x
  const dx3 = p0.x - p1.x + p2.x - p3.x
  const dy1 = p1.y - p2.y
  const dy2 = p3.y - p2.y
  const dy3 = p0.y - p1.y + p2.y - p3.y
  const det = dx1 * dy2 - dx2 * dy1
  const g = (dx3 * dy2 - dx2 * dy3) / det
  const k = (dx1 * dy3 - dx3 * dy1) / det
  // From a square of side 1 to the page.
  const m = [
    p1.x - p0.x + g * p1.x,
    p3.x - p0.x + k * p3.x,
    p0.x,
    p1.y - p0.y + g * p1.y,
    p3.y - p0.y + k * p3.y,
    p0.y,
    g,
    k,
    1,
  ]
  const inverse = [
    m[4] * m[8] - m[5] * m[7],
    m[2] * m[7] - m[1] * m[8],
    m[1] * m[5] - m[2] * m[4],
    m[5] * m[6] - m[3] * m[8],
    m[0] * m[8] - m[2] * m[6],
    m[2] * m[3] - m[0] * m[5],
    m[3] * m[7] - m[4] * m[6],
    m[1] * m[6] - m[0] * m[7],
    m[0] * m[4] - m[1] * m[3],
  ]
  return inverse.map((n, index) => (index < 3 ? n * w : index < 6 ? n * h : n))
}

export type Box = { left: number; top: number; right: number; bottom: number }

export function boundsOf(points: readonly Point[]): Box {
  const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity }
  for (const { x, y } of points) {
    box.left = Math.min(box.left, x)
    box.right = Math.max(box.right, x)
    box.top = Math.min(box.top, y)
    box.bottom = Math.max(box.bottom, y)
  }
  return box
}

export type Arrangement = 'row' | 'overlap'

/** The angle of each device. With `mirror`, those at the sides face the middle and the middle one looks ahead. */
export function sceneAngles(count: number, angle: Angle, mirror: boolean): Angle[] {
  if (count < 2 || !mirror) return Array.from({ length: count }, () => angle)
  const left = { ...angle, turn: Math.abs(angle.turn), tilt: -angle.tilt }
  const right = { ...angle, turn: -Math.abs(angle.turn), tilt: angle.tilt }
  return count === 2 ? [left, right] : [{ ...angle, turn: 0, tilt: 0 }, left, right]
}

export type Placed = {
  /** Which device, by its place in the list. */
  index: number
  /** Where the middle of its front goes, from the top left of the scene. */
  x: number
  y: number
  scale: number
}

export type Scene = { width: number; height: number; /** Back to front. */ devices: Placed[] }

/** Sizes that differ by more than this are a big screen with a small one before it. */
const MUCH_LARGER = 1.6
const BEHIND = 0.86

/**
 * Places one to three devices. In a row they stand on one line. Overlapping,
 * the first stands in front with the others half behind it, unless one is much
 * larger: then the small ones stand in front of that one.
 */
export function layoutScene(boxes: readonly Box[], arrangement: Arrangement): Scene {
  const size = boxes.map((box) => ({ w: box.right - box.left, h: box.bottom - box.top }))
  /** Left edge and bottom of each on a shared floor. */
  let spots: { index: number; left: number; bottom: number; scale: number }[]
  if (boxes.length < 2) {
    spots = boxes.map((_, index) => ({ index, left: 0, bottom: 0, scale: 1 }))
  } else if (arrangement === 'row') {
    // The first of three is the main one, so it stands in the middle.
    const order = boxes.length === 3 ? [1, 0, 2] : [0, 1]
    const gap = (size.reduce((sum, item) => sum + item.w, 0) / size.length) * 0.1
    let left = 0
    spots = order.map((index) => {
      const spot = { index, left, bottom: 0, scale: 1 }
      left += size[index].w + gap
      return spot
    })
  } else {
    const area = size.map((item) => item.w * item.h)
    const biggest = area.indexOf(Math.max(...area))
    const rest = size.map((_, index) => index).filter((index) => index !== biggest)
    const main = size[biggest]
    if (rest.every((index) => area[biggest] > area[index] * MUCH_LARGER)) {
      const drop = Math.min(main.h * 0.08, 90)
      spots = [
        { index: biggest, left: 0, bottom: 0, scale: 1 },
        ...rest.map((index, place) => {
          const { w } = size[index]
          return { index, left: place === 0 ? main.w - w * 0.62 : -w * 0.38, bottom: drop, scale: 1 }
        }),
      ]
    } else {
      const front = size[0]
      const others = [1, 2].filter((index) => index < size.length)
      spots = [
        ...others.map((index) => {
          const w = size[index].w * BEHIND
          // Two of them: the second stands to the right. Three: one on each side.
          const right = others.length === 1 || index === 2
          const lift = (front.h - size[index].h * BEHIND) / 2
          return {
            index,
            left: right ? front.w - w * 0.36 : -w * 0.64,
            bottom: others.length === 1 ? -front.h * 0.06 : -Math.max(0, lift),
            scale: BEHIND,
          }
        }),
        { index: 0, left: 0, bottom: 0, scale: 1 },
      ]
    }
  }
  const left = Math.min(...spots.map((spot) => spot.left))
  const right = Math.max(...spots.map((spot) => spot.left + size[spot.index].w * spot.scale))
  const top = Math.min(...spots.map((spot) => spot.bottom - size[spot.index].h * spot.scale))
  const bottom = Math.max(...spots.map((spot) => spot.bottom))
  return {
    width: right - left,
    height: bottom - top,
    devices: spots.map(({ index, left: x, bottom: y, scale }) => ({
      index,
      scale,
      x: x - left - boxes[index].left * scale,
      y: y - top - boxes[index].bottom * scale,
    })),
  }
}

export type CanvasSize = {
  id: string
  en: string
  hi: string
  group: 'fit' | 'shape' | 'app' | 'play'
  /** Width divided by height. Left out: as large as the scene. */
  ratio?: number
  /** Exactly these pixels, as a store asks for them. */
  exact?: { width: number; height: number }
}

const exact = (
  id: string,
  group: CanvasSize['group'],
  en: string,
  hi: string,
  width: number,
  height: number,
): CanvasSize => ({ id, group, en, hi, ratio: width / height, exact: { width, height } })

export const CANVAS_SIZES: CanvasSize[] = [
  { id: 'auto', group: 'fit', en: 'As large as the devices', hi: 'डिवाइस जितना' },
  { id: '16:9', group: 'shape', en: '16:9, slides and YouTube', hi: '16:9, स्लाइड और YouTube', ratio: 16 / 9 },
  { id: '4:3', group: 'shape', en: '4:3', hi: '4:3', ratio: 4 / 3 },
  { id: '1:1', group: 'shape', en: '1:1, square post', hi: '1:1, चौकोर पोस्ट', ratio: 1 },
  { id: '4:5', group: 'shape', en: '4:5, portrait post', hi: '4:5, खड़ी पोस्ट', ratio: 4 / 5 },
  { id: '9:16', group: 'shape', en: '9:16, stories', hi: '9:16, स्टोरी', ratio: 9 / 16 },
  exact('app-69', 'app', 'iPhone, 6.9 inch', 'iPhone, 6.9 इंच', 1320, 2868),
  exact('app-65', 'app', 'iPhone, 6.5 inch', 'iPhone, 6.5 इंच', 1284, 2778),
  exact('app-ipad', 'app', 'iPad, 13 inch', 'iPad, 13 इंच', 2064, 2752),
  exact('app-mac', 'app', 'Mac', 'Mac', 2880, 1800),
  exact('play-phone', 'play', 'Phone', 'फ़ोन', 1080, 1920),
  exact('play-7', 'play', 'Tablet, 7 inch', 'टैबलेट, 7 इंच', 1200, 1920),
  exact('play-10', 'play', 'Tablet, 10 inch', 'टैबलेट, 10 इंच', 1600, 2560),
  exact('play-feature', 'play', 'Feature graphic', 'फ़ीचर ग्राफ़िक', 1024, 500),
]

export function canvasSize(id: string, sideways: boolean): CanvasSize {
  const size = CANVAS_SIZES.find((item) => item.id === id) ?? CANVAS_SIZES[0]
  if (!sideways || !size.exact) return size
  const { width, height } = size.exact
  return { ...size, ratio: height / width, exact: { width: height, height: width } }
}

export type Page = {
  width: number
  height: number
  /** Top left of the scene. */
  x: number
  y: number
  /** Height kept free for the words above, 0 without any. */
  heading: number
}

/**
 * The page around a scene. The short side grows until the shape is right, so
 * nothing is ever cut off. `headingHeight` says how tall the words are on a page
 * of a given width.
 */
export function layoutPage(
  scene: { width: number; height: number },
  padding: number,
  size: CanvasSize,
  headingHeight: (width: number) => number = () => 0,
): Page {
  const pad = Math.max(0, padding)
  let width = scene.width + pad * 2
  let height = scene.height + pad * 2
  let heading = 0
  // Wider pages give larger words, which need a taller page, which is wider again. It settles fast.
  for (let round = 0; round < 12; round += 1) {
    const before = width
    heading = headingHeight(width)
    const gap = heading ? Math.max(pad * 0.6, heading * 0.25) : 0
    height = scene.height + pad * 2 + heading + gap
    width = scene.width + pad * 2
    if (size.ratio) {
      if (width / height > size.ratio) height = width / size.ratio
      else width = height * size.ratio
    }
    if (Math.abs(before - width) < 0.5) break
  }
  const top = heading ? pad + heading : 0
  return {
    width: Math.ceil(width),
    height: Math.ceil(height),
    x: (width - scene.width) / 2,
    y: top + (height - top - (heading ? pad : 0) - scene.height) / 2,
    heading,
  }
}
