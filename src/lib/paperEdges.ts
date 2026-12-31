/**
 * Finds a sheet of paper in a photo. Pure, on pixel arrays, so it runs on a
 * live camera picture several times a second and is tested without a camera.
 *
 * Straight lines are found with a Hough transform. Of all four-sided shapes
 * they make, the one wins whose sides lie on real edges, that is large, and
 * that is lighter inside than outside.
 */

export type Point = { x: number; y: number }
/** Top left, top right, bottom right, bottom left, as shares of the picture from its top left. */
export type Quad = [Point, Point, Point, Point]

type Pixels = { data: Uint8ClampedArray; width: number; height: number }

/** The long side the search works at. Larger finds print on the page, not the page. */
export const LOOK_SIZE = 240

const ANGLES = 180
const LINES = 14

type Line = { angle: number; rho: number; votes: number }

function greyOf({ data, width, height }: Pixels): Float32Array {
  const grey = new Float32Array(width * height)
  for (let i = 0; i < grey.length; i += 1)
    grey[i] = data[i * 4] * 0.299 + data[i * 4 + 1] * 0.587 + data[i * 4 + 2] * 0.114
  return grey
}

/** The lightest, then the darkest value near each pixel: print on the sheet disappears, its outline does not. */
function eraseInk(source: Float32Array, width: number, height: number, reach: number): Float32Array {
  const pass = (from: Float32Array, better: (a: number, b: number) => number, stride: number): Float32Array => {
    const out = new Float32Array(from.length)
    const along = stride === 1 ? width : height
    const lines = stride === 1 ? height : width
    for (let line = 0; line < lines; line += 1) {
      const start = stride === 1 ? line * width : line
      for (let i = 0; i < along; i += 1) {
        let value = from[start + i * stride]
        for (let j = Math.max(0, i - reach); j <= Math.min(along - 1, i + reach); j += 1)
          value = better(value, from[start + j * stride])
        out[start + i * stride] = value
      }
    }
    return out
  }
  const light = pass(pass(source, Math.max, 1), Math.max, width)
  return pass(pass(light, Math.min, 1), Math.min, width)
}

/** Two passes of a small box, close to a Gaussian, against the grain of the camera. */
function soften(source: Float32Array, width: number, height: number): Float32Array {
  let from = source
  for (let pass = 0; pass < 2; pass += 1) {
    const across = new Float32Array(from.length)
    const down = new Float32Array(from.length)
    for (let y = 0; y < height; y += 1)
      for (let x = 0; x < width; x += 1) {
        const at = y * width + x
        across[at] =
          (from[y * width + Math.max(0, x - 1)] + from[at] + from[y * width + Math.min(width - 1, x + 1)]) / 3
      }
    for (let y = 0; y < height; y += 1)
      for (let x = 0; x < width; x += 1) {
        const at = y * width + x
        down[at] =
          (across[Math.max(0, y - 1) * width + x] + across[at] + across[Math.min(height - 1, y + 1) * width + x]) / 3
      }
    from = down
  }
  return from
}

function meet(a: Line, b: Line): Point | null {
  const det = Math.cos(a.angle) * Math.sin(b.angle) - Math.sin(a.angle) * Math.cos(b.angle)
  if (Math.abs(det) < 0.2) return null
  return {
    x: (a.rho * Math.sin(b.angle) - b.rho * Math.sin(a.angle)) / det,
    y: (b.rho * Math.cos(a.angle) - a.rho * Math.cos(b.angle)) / det,
  }
}

export function quadArea(quad: Quad): number {
  let twice = 0
  quad.forEach((point, i) => {
    const next = quad[(i + 1) % 4]
    twice += point.x * next.y - next.x * point.y
  })
  return twice / 2
}

/** True when the corners go round clockwise without a dent. Straightening needs that. */
export function isConvex(quad: Quad): boolean {
  return quad.every((a, i) => {
    const b = quad[(i + 1) % 4]
    const c = quad[(i + 2) % 4]
    return (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x) > 1e-6
  })
}

/** Null when nothing in the picture looks like a sheet. Give it a picture of about LOOK_SIZE. */
export function findPaper(pixels: Pixels): Quad | null {
  const { width, height } = pixels
  if (width < 24 || height < 24) return null
  const grey = soften(eraseInk(greyOf(pixels), width, height, 3), width, height)
  const strength = new Float32Array(grey.length)
  const slopeX = new Float32Array(grey.length)
  const slopeY = new Float32Array(grey.length)
  const levels = new Uint32Array(256)
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const at = y * width + x
      const gx =
        grey[at + 1 - width] +
        2 * grey[at + 1] +
        grey[at + 1 + width] -
        (grey[at - 1 - width] + 2 * grey[at - 1] + grey[at - 1 + width])
      const gy =
        grey[at + width - 1] +
        2 * grey[at + width] +
        grey[at + width + 1] -
        (grey[at - width - 1] + 2 * grey[at - width] + grey[at - width + 1])
      strength[at] = Math.hypot(gx, gy) / 4
      slopeX[at] = gx
      slopeY[at] = gy
      levels[Math.min(255, strength[at] | 0)] += 1
    }
  }
  // The strongest tenth of the picture are its edges. A pale desk gives faint ones, so print must not set the bar.
  let left = width * height * 0.1
  let cut = 255
  while (cut > 0 && (left -= levels[cut]) > 0) cut -= 1
  const least = Math.max(3, Math.min(cut, 8))

  // Each edge votes only for lines that lie the way it does, which keeps speckle out.
  const reach = Math.ceil(Math.hypot(width, height))
  const rhos = reach * 2 + 1
  const votes = new Float32Array(ANGLES * rhos)
  const cos = Array.from({ length: ANGLES }, (_, i) => Math.cos((i * Math.PI) / ANGLES))
  const sin = Array.from({ length: ANGLES }, (_, i) => Math.sin((i * Math.PI) / ANGLES))
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const at = y * width + x
      if (strength[at] < least) continue
      const angle = Math.round((Math.atan2(slopeY[at], slopeX[at]) * ANGLES) / Math.PI)
      const weight = Math.min(1, strength[at] / (least * 2))
      for (let step = -3; step <= 3; step += 1) {
        const a = (((angle + step) % ANGLES) + ANGLES) % ANGLES
        votes[a * rhos + Math.round(x * cos[a] + y * sin[a]) + reach] += weight
      }
    }
  }

  const pick = (upright: boolean): Line[] => {
    const found: Line[] = []
    const peaks: { a: number; r: number; n: number }[] = []
    const floor = Math.min(width, height) * 0.18
    for (let a = 0; a < ANGLES; a += 1) {
      const lean = Math.min(a, ANGLES - a)
      if (upright ? lean > 45 : lean < 45) continue
      for (let r = 1; r < rhos - 1; r += 1) {
        const n = votes[a * rhos + r]
        if (n >= floor && n >= votes[a * rhos + r - 1] && n >= votes[a * rhos + r + 1]) peaks.push({ a, r, n })
      }
    }
    peaks.sort((p, q) => q.n - p.n)
    for (const { a, r, n } of peaks) {
      if (found.length >= LINES) break
      const line = { angle: (a * Math.PI) / ANGLES, rho: r - reach, votes: n }
      const middle = upright ? height / 2 : width / 2
      const place = ({ angle, rho }: Line) =>
        upright
          ? (rho - middle * Math.sin(angle)) / Math.cos(angle)
          : (rho - middle * Math.cos(angle)) / Math.sin(angle)
      const twin = found.some((other) => {
        const turn = Math.abs(other.angle - line.angle)
        return Math.min(turn, Math.PI - turn) < 0.12 && Math.abs(place(other) - place(line)) < 5
      })
      if (!twin) found.push(line)
    }
    return found
  }

  /** The part of a side with a real edge under it that runs the same way. */
  const support = (from: Point, to: Point): number => {
    const length = Math.hypot(to.x - from.x, to.y - from.y)
    const steps = Math.max(8, Math.round(length / 2))
    const normal = { x: (from.y - to.y) / length, y: (to.x - from.x) / length }
    let hits = 0
    let seen = 0
    for (let i = 1; i < steps; i += 1) {
      const x = from.x + ((to.x - from.x) * i) / steps
      const y = from.y + ((to.y - from.y) * i) / steps
      if (x < 1 || y < 1 || x > width - 2 || y > height - 2) continue
      seen += 1
      for (let off = -2; off <= 2; off += 1) {
        const px = Math.round(x + normal.x * off)
        const py = Math.round(y + normal.y * off)
        if (px < 1 || py < 1 || px > width - 2 || py > height - 2) continue
        const at = py * width + px
        const along = Math.abs(slopeX[at] * normal.x + slopeY[at] * normal.y) / (strength[at] * 4 || 1)
        if (strength[at] >= least && along > 0.85) {
          hits += 1
          break
        }
      }
    }
    // A side that is mostly outside the picture is not seen well enough to trust.
    return seen < steps * 0.5 ? 0 : hits / seen
  }

  /** How much lighter it is just inside the sides than just outside. */
  const lift = (quad: Quad): number => {
    let sum = 0
    let count = 0
    quad.forEach((from, i) => {
      const to = quad[(i + 1) % 4]
      const length = Math.hypot(to.x - from.x, to.y - from.y)
      const inward = { x: (from.y - to.y) / length, y: (to.x - from.x) / length }
      for (let step = 1; step < 8; step += 1) {
        const x = from.x + ((to.x - from.x) * step) / 8
        const y = from.y + ((to.y - from.y) * step) / 8
        const at = (off: number) => {
          const px = Math.round(x + inward.x * off)
          const py = Math.round(y + inward.y * off)
          return px < 0 || py < 0 || px >= width || py >= height ? null : grey[py * width + px]
        }
        const [inside, outside] = [at(5), at(-5)]
        if (inside === null || outside === null) continue
        sum += inside - outside
        count += 1
      }
    })
    return count ? sum / count : 0
  }

  const level = pick(false)
  const upright = pick(true)
  const whole = width * height
  let best: { quad: Quad; score: number } | null = null
  const order = (lines: Line[], place: (line: Line) => number) => [...lines].sort((a, b) => place(a) - place(b))
  const rows = order(level, ({ angle, rho }) => (rho - (width / 2) * Math.cos(angle)) / Math.sin(angle))
  const columns = order(upright, ({ angle, rho }) => (rho - (height / 2) * Math.sin(angle)) / Math.cos(angle))
  const slack = Math.max(width, height) * 0.04

  for (let t = 0; t < rows.length; t += 1) {
    for (let b = t + 1; b < rows.length; b += 1) {
      for (let l = 0; l < columns.length; l += 1) {
        for (let r = l + 1; r < columns.length; r += 1) {
          const corners = [
            meet(rows[t], columns[l]),
            meet(rows[t], columns[r]),
            meet(rows[b], columns[r]),
            meet(rows[b], columns[l]),
          ]
          if (corners.some((c) => !c || c.x < -slack || c.y < -slack || c.x > width + slack || c.y > height + slack))
            continue
          const quad = corners as Quad
          if (!isConvex(quad)) continue
          const area = quadArea(quad) / whole
          if (area < 0.12) continue
          // Cheap test first: this beats the best only with the full marks for its sides.
          const size = 0.45 * Math.sqrt(Math.min(1, area))
          if (best && size + 1.3 <= best.score) continue
          const sides = quad.map((from, i) => support(from, quad[(i + 1) % 4]))
          const weakest = Math.min(...sides)
          if (weakest < 0.45) continue
          const mean = sides.reduce((sum, side) => sum + side, 0) / 4
          const light = Math.max(-0.4, Math.min(0.3, lift(quad) / 100))
          const score = mean * 0.6 + weakest * 0.4 + size + light
          if (!best || score > best.score) best = { quad, score }
        }
      }
    }
  }
  if (!best) return null
  const share = (value: number, size: number) => Math.min(1, Math.max(0, value / size))
  const { quad } = best
  const middle = { x: quad.reduce((sum, p) => sum + p.x, 0) / 4, y: quad.reduce((sum, p) => sum + p.y, 0) / 4 }
  // A hair inwards, so that no strip of the desk is left. The half is there because a number means the middle of a pixel.
  return quad.map(({ x, y }) => ({
    x: share(x + (middle.x - x) * 0.01 + 0.5, width),
    y: share(y + (middle.y - y) * 0.01 + 0.5, height),
  })) as Quad
}

/** The long side for `refinePaper`. */
export const FINE_SIZE = 1000

/**
 * Moves the sides found on the small picture onto the real edge, on a larger
 * one. A side with no clear edge near it stays where it was.
 */
export function refinePaper(pixels: Pixels, rough: Quad): Quad {
  const { width, height } = pixels
  const grey = soften(greyOf(pixels), width, height)
  const quad = rough.map(({ x, y }) => ({ x: x * width - 0.5, y: y * height - 0.5 })) as Quad
  const reach = Math.round(Math.max(width, height) * 0.018)
  const sides = quad.map((from, i): [Point, Point] => {
    const to = quad[(i + 1) % 4]
    const length = Math.hypot(to.x - from.x, to.y - from.y)
    if (length < 40) return [from, to]
    const inward = { x: (from.y - to.y) / length, y: (to.x - from.x) / length }
    const found: { t: number; off: number }[] = []
    for (let step = 2; step < 60; step += 1) {
      const t = step / 61
      const x = from.x + (to.x - from.x) * t
      const y = from.y + (to.y - from.y) * t
      const at = (off: number) => {
        const px = Math.min(width - 1, Math.max(0, Math.round(x + inward.x * off)))
        const py = Math.min(height - 1, Math.max(0, Math.round(y + inward.y * off)))
        return grey[py * width + px]
      }
      let best = 0
      let most = 6
      for (let off = -reach; off <= reach; off += 1) {
        // The sheet is the lighter side.
        const jump = at(off + 2) - at(off - 2)
        if (jump > most) {
          most = jump
          best = off
        }
      }
      if (most > 6) found.push({ t, off: best })
    }
    // The straight line most of the points agree on; specks and curled corners have no say.
    let line = { a: 0, b: 0 }
    let agree: typeof found = []
    for (let i1 = 0; i1 < found.length; i1 += 1)
      for (let i2 = i1 + 8; i2 < found.length; i2 += 3) {
        const [p, q] = [found[i1], found[i2]]
        const b = (q.off - p.off) / (q.t - p.t)
        const a = p.off - b * p.t
        const near = found.filter(({ t, off }) => Math.abs(a + b * t - off) < 1.6)
        if (near.length > agree.length) [line, agree] = [{ a, b }, near]
      }
    if (agree.length < 20) return [from, to]
    const mean = (pick: (p: { t: number; off: number }) => number) =>
      agree.reduce((sum, p) => sum + pick(p), 0) / agree.length
    const [mt, mo] = [mean(({ t }) => t), mean(({ off }) => off)]
    const spread = agree.reduce((sum, { t }) => sum + (t - mt) ** 2, 0)
    if (spread > 0) {
      const b = agree.reduce((sum, { t, off }) => sum + (t - mt) * (off - mo), 0) / spread
      line = { a: mo - b * mt, b }
    }
    // One pixel inwards, clear of the soft rim.
    const [first, last] = [line.a + 1, line.a + line.b + 1]
    return [
      { x: from.x + inward.x * first, y: from.y + inward.y * first },
      { x: to.x + inward.x * last, y: to.y + inward.y * last },
    ]
  })
  const corners = sides.map(([p1, p2], i) => {
    const [p3, p4] = sides[(i + 3) % 4]
    const det = (p1.x - p2.x) * (p3.y - p4.y) - (p1.y - p2.y) * (p3.x - p4.x)
    if (Math.abs(det) < 1) return quad[i]
    const [m, n] = [p1.x * p2.y - p1.y * p2.x, p3.x * p4.y - p3.y * p4.x]
    return {
      x: (m * (p3.x - p4.x) - (p1.x - p2.x) * n) / det,
      y: (m * (p3.y - p4.y) - (p1.y - p2.y) * n) / det,
    }
  })
  const fine = corners.map(({ x, y }) => ({
    x: Math.min(1, Math.max(0, (x + 0.5) / width)),
    y: Math.min(1, Math.max(0, (y + 0.5) / height)),
  })) as Quad
  return isConvex(fine) ? fine : rough
}
