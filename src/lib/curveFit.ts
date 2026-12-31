/** Turns the outline of a shape on a pixel grid into straight lines and smooth curves. */
export type Point = { x: number; y: number }
export type Segment = { line: true; to: Point } | { line: false; a: Point; b: Point; to: Point }

const minus = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y })
const along = (p: Point, d: Point, t: number): Point => ({ x: p.x + d.x * t, y: p.y + d.y * t })
const dot = (a: Point, b: Point) => a.x * b.x + a.y * b.y
const length = (a: Point) => Math.hypot(a.x, a.y)
const unit = (a: Point): Point => {
  const size = length(a) || 1
  return { x: a.x / size, y: a.y / size }
}

/** The direction and middle of a run of points, as the line that fits them best. */
function lineThrough(points: Point[]): { at: Point; direction: Point } {
  const n = points.length
  const at = { x: 0, y: 0 }
  for (const p of points) {
    at.x += p.x / n
    at.y += p.y / n
  }
  let [xx, xy, yy] = [0, 0, 0]
  for (const p of points) {
    const d = minus(p, at)
    xx += d.x * d.x
    xy += d.x * d.y
    yy += d.y * d.y
  }
  const angle = Math.atan2(2 * xy, xx - yy) / 2
  const direction = { x: Math.cos(angle), y: Math.sin(angle) }
  const run = minus(points[n - 1], points[0])
  return { at, direction: dot(direction, run) < 0 ? { x: -direction.x, y: -direction.y } : direction }
}

function crossing(a: { at: Point; direction: Point }, b: { at: Point; direction: Point }): Point | null {
  const det = a.direction.x * b.direction.y - a.direction.y * b.direction.x
  if (Math.abs(det) < 0.2) return null
  const d = minus(b.at, a.at)
  return along(a.at, a.direction, (d.x * b.direction.y - d.y * b.direction.x) / det)
}

type Corner = { index: number; at: Point }

/** Places where the outline turns sharply. The point is where the two sides would meet. */
function findCorners(points: Point[], limit: number): Corner[] {
  const n = points.length
  const arm = Math.max(2, Math.min(7, Math.floor(n / 9)))
  if (n < 8) return []
  const at = (i: number) => points[((i % n) + n) % n]
  const half = Math.max(2, arm >> 1)
  const look = (i: number, reach: number) => {
    const before = lineThrough(Array.from({ length: reach }, (_, k) => at(i - reach + k)))
    const after = lineThrough(Array.from({ length: reach }, (_, k) => at(i + 1 + k)))
    return { before, after, turn: Math.acos(Math.max(-1, Math.min(1, dot(before.direction, after.direction)))) }
  }
  const turns = points.map((_, i) => look(i, arm))
  const corners: Corner[] = []
  for (let i = 0; i < n; i += 1) {
    const { before, after, turn } = turns[i]
    if (turn < limit) continue
    let top = true
    for (let k = 1; k <= arm && top; k += 1)
      top = turns[(i + k) % n].turn < turn + 1e-9 && turns[(i - k + n) % n].turn < turn - 1e-9
    if (!top) continue
    // Seen from nearby a corner turns as much as before, but a small circle only half as much.
    if (half < arm) {
      let near = 0
      for (let k = -1; k <= 1; k += 1) near = Math.max(near, look(i + k, half).turn)
      if (near < turn * 0.62) continue
    }
    const meet = crossing(before, after)
    const here = at(i)
    corners.push({ index: i, at: meet && length(minus(meet, here)) <= 2.5 ? meet : here })
  }
  return corners
}

/** Takes the steps of the pixel grid out of a run of points. The two ends stay where they are. */
function soften(points: Point[], sigma: number, closed: boolean): Point[] {
  const reach = Math.ceil(sigma * 2.5)
  const n = points.length
  if (reach < 1 || n < 4) return points
  const weights = Array.from({ length: reach * 2 + 1 }, (_, k) => Math.exp(-((k - reach) ** 2) / (2 * sigma * sigma)))
  const at = (i: number): Point => {
    if (closed) return points[((i % n) + n) % n]
    // Past an end the run goes on, turned half around it, so the end itself does not move.
    if (i < 0) return along(points[0], minus(points[0], points[Math.min(n - 1, -i)]), 1)
    if (i > n - 1) return along(points[n - 1], minus(points[n - 1], points[Math.max(0, 2 * (n - 1) - i)]), 1)
    return points[i]
  }
  return points.map((_, i) => {
    let [x, y, sum] = [0, 0, 0]
    for (let k = -reach; k <= reach; k += 1) {
      const p = at(i + k)
      const w = weights[k + reach]
      x += p.x * w
      y += p.y * w
      sum += w
    }
    return { x: x / sum, y: y / sum }
  })
}

const bezier = (p: Point, a: Point, b: Point, q: Point, t: number): Point => {
  const s = 1 - t
  const [w0, w1, w2, w3] = [s * s * s, 3 * s * s * t, 3 * s * t * t, t * t * t]
  return { x: w0 * p.x + w1 * a.x + w2 * b.x + w3 * q.x, y: w0 * p.y + w1 * a.y + w2 * b.y + w3 * q.y }
}

/** The handles of one cubic through the two ends, by least squares, given the direction at each end. */
function handles(points: Point[], ts: number[], start: Point, end: Point): [Point, Point] {
  const p = points[0]
  const q = points[points.length - 1]
  let [c00, c01, c11, x0, x1] = [0, 0, 0, 0, 0]
  points.forEach((point, i) => {
    const t = ts[i]
    const s = 1 - t
    const w1 = 3 * s * s * t
    const w2 = 3 * s * t * t
    const a = { x: start.x * w1, y: start.y * w1 }
    const b = { x: end.x * w2, y: end.y * w2 }
    const left = s * s * s + w1
    const right = t * t * t + w2
    const rest = { x: point.x - p.x * left - q.x * right, y: point.y - p.y * left - q.y * right }
    c00 += dot(a, a)
    c01 += dot(a, b)
    c11 += dot(b, b)
    x0 += dot(a, rest)
    x1 += dot(b, rest)
  })
  const det = c00 * c11 - c01 * c01
  const chord = length(minus(q, p))
  let [one, two] = det > 1e-12 ? [(x0 * c11 - x1 * c01) / det, (c00 * x1 - c01 * x0) / det] : [0, 0]
  // A handle that points backwards or runs far past the other end makes a loop.
  if (!(one > chord * 0.01 && two > chord * 0.01 && one < chord * 3 && two < chord * 3)) one = two = chord / 3
  return [along(p, start, one), along(q, end, two)]
}

function fitRun(points: Point[], start: Point, end: Point, error: number, out: Segment[], depth = 0): void {
  const last = points.length - 1
  const to = points[last]
  const chord = minus(to, points[0])
  const size = length(chord)
  if (last < 2) {
    out.push({ line: true, to })
    return
  }
  const halves = (split: number) => {
    const span = Math.min(3, split, last - split)
    const middle = unit(minus(points[split + span], points[split - span]))
    fitRun(points.slice(0, split + 1), start, { x: -middle.x, y: -middle.y }, error, out, depth + 1)
    fitRun(points.slice(split), middle, end, error, out, depth + 1)
  }
  // A drop has one corner, so its outline ends where it began. One curve cannot do that.
  if (size < 1.5 && last > 3 && depth <= 40) {
    let far = 1
    for (let i = 1; i < last; i += 1)
      if (length(minus(points[i], points[0])) > length(minus(points[far], points[0]))) far = i
    halves(far)
    return
  }
  const steps = [0]
  for (let i = 1; i <= last; i += 1) steps.push(steps[i - 1] + length(minus(points[i], points[i - 1])))
  let ts = steps.map((step) => step / (steps[last] || 1))
  let worst = 0
  let split = last >> 1
  for (let round = 0; round < 4; round += 1) {
    const [a, b] = handles(points, ts, start, end)
    worst = 0
    for (let i = 1; i < last; i += 1) {
      const gap = length(minus(bezier(points[0], a, b, to, ts[i]), points[i]))
      if (gap > worst) {
        worst = gap
        split = i
      }
    }
    if (worst <= error) {
      out.push({ line: false, a, b, to })
      return
    }
    if (worst > error * 4) break
    // Move each point's place on the curve to where the curve comes closest to it.
    ts = ts.map((t, i) => {
      if (i === 0 || i === last) return t
      let best = t
      let least = Infinity
      for (let k = -3; k <= 3; k += 1) {
        const tried = Math.max(0, Math.min(1, t + (k * 0.5) / last))
        const gap = length(minus(bezier(points[0], a, b, to, tried), points[i]))
        if (gap < least) [least, best] = [gap, tried]
      }
      return best
    })
    for (let i = 1; i <= last; i += 1) ts[i] = Math.max(ts[i], ts[i - 1])
  }
  if (depth > 40) {
    out.push({ line: true, to })
    return
  }
  halves(Math.max(1, Math.min(last - 1, split)))
}

function isStraight(points: Point[], error: number): boolean {
  const from = points[0]
  const chord = minus(points[points.length - 1], from)
  const size = length(chord)
  if (size < 1e-6) return false
  return points.every((p) => Math.abs((p.x - from.x) * chord.y - (p.y - from.y) * chord.x) / size <= error)
}

const direction = (points: Point[], from: number, to: number) => unit(minus(points[to], points[from]))

export type Fitted = { start: Point; segments: Segment[] }

/**
 * Fits a closed outline. `points` are the middles of the pixel edges in order.
 * `smoothing` from 0 to 1 rounds more corners and allows curves to stand
 * further from the pixels.
 */
export function fitOutline(points: Point[], smoothing: number): Fitted {
  const n = points.length
  const error = 0.3 + smoothing * 1.1
  const sigma = Math.min(0.6 + smoothing * 2.2, n / 40)
  const corners = findCorners(points, ((42 + smoothing * 55) * Math.PI) / 180)

  if (!corners.length) {
    if (n < 8) return { start: points[0], segments: points.slice(1).map((to) => ({ line: true, to })) }
    const loop = soften(points, sigma, true)
    // Cut where the outline turns least, so the seam cannot be seen.
    const closed = [...loop, loop[0]]
    const tangent = unit(minus(loop[1], loop[n - 1]))
    const segments: Segment[] = []
    const half = n >> 1
    const middle = unit(minus(loop[half + 1], loop[half - 1]))
    fitRun(closed.slice(0, half + 1), tangent, { x: -middle.x, y: -middle.y }, error, segments)
    fitRun(closed.slice(half), middle, { x: -tangent.x, y: -tangent.y }, error, segments)
    return { start: loop[0], segments }
  }

  const segments: Segment[] = []
  corners.forEach((corner, i) => {
    const next = corners[(i + 1) % corners.length]
    const count = ((next.index - corner.index + n - 1) % n) + 1
    const run = [corner.at]
    for (let k = 1; k < count; k += 1) run.push(points[(corner.index + k) % n])
    run.push(next.at)
    if (isStraight(run, 0.36 + smoothing * 0.7)) {
      segments.push({ line: true, to: next.at })
      return
    }
    const soft = soften(run, Math.min(sigma, run.length / 12), false)
    const last = soft.length - 1
    const reach = Math.max(1, Math.min(4, last >> 1))
    fitRun(soft, direction(soft, 0, reach), direction(soft, last, last - reach), error, segments)
  })
  return { start: corners[0].at, segments }
}
