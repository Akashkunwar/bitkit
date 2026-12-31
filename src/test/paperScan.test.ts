import { describe, expect, it } from 'vitest'
import { findPaper, isConvex, refinePaper, type Quad } from '../lib/paperEdges'
import { cleanPaper, flatSize, flatten, projectionTo, type Pixels } from '../lib/paperFlat'

/** A repeatable stand-in for the grain of a camera. */
function grain(seed: number) {
  let state = seed
  return () => {
    state = (state * 16807) % 2147483647
    return state / 2147483647 - 0.5
  }
}

const inside = (quad: Quad, x: number, y: number) =>
  quad.every((a, i) => {
    const b = quad[(i + 1) % 4]
    return (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x) >= 0
  })

/** A desk with a sheet on it, given by its corners as shares. */
function photo(
  corners: [number, number][],
  { desk = 90, paper = 225, print = true, shadow = 0, width = 180, height = 240 } = {},
): { pixels: Pixels; quad: Quad } {
  const quad = corners.map(([x, y]) => ({ x, y })) as Quad
  const data = new Uint8ClampedArray(width * height * 4)
  const noise = grain(7)
  const [a, b, c, d, e, f, g, h] = projectionTo(quad)
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1) {
      const [sx, sy] = [(x + 0.5) / width, (y + 0.5) / height]
      let value = desk + Math.sin(x / 9) * 6
      if (inside(quad, sx, sy)) {
        // Back to a place on the sheet, to print lines on it.
        const [m11, m12, m21, m22] = [a - g * sx, b - h * sx, d - g * sy, e - h * sy]
        const det = m11 * m22 - m12 * m21
        const u = ((sx - c) * m22 - (sy - f) * m12) / det
        const v = ((sy - f) * m11 - (sx - c) * m21) / det
        const line = print && u > 0.12 && u < 0.86 && v > 0.1 && v < 0.8 && Math.floor(v * 40) % 2 === 0
        value = line ? 60 : paper
      }
      value = value * (1 - shadow * sx) + noise() * 10
      data.set([value, value, value, 255], (y * width + x) * 4)
    }
  return { pixels: { data, width, height }, quad }
}

const off = (found: Quad | null, wanted: Quad) =>
  found ? Math.max(...found.map((p, i) => Math.hypot(p.x - wanted[i].x, p.y - wanted[i].y))) : 1

describe('finding a sheet of paper', () => {
  it.each([
    [
      'straight',
      [
        [0.15, 0.12],
        [0.85, 0.12],
        [0.85, 0.88],
        [0.15, 0.88],
      ],
    ],
    [
      'from below',
      [
        [0.25, 0.15],
        [0.76, 0.15],
        [0.92, 0.9],
        [0.08, 0.9],
      ],
    ],
    [
      'turned a little',
      [
        [0.2, 0.1],
        [0.9, 0.2],
        [0.78, 0.92],
        [0.09, 0.8],
      ],
    ],
  ] as [string, [number, number][]][])('%s', (_, corners) => {
    const { pixels, quad } = photo(corners)
    expect(off(findPaper(pixels), quad)).toBeLessThan(0.025)
  })

  it('on a pale desk, with a shadow over it', () => {
    const { pixels, quad } = photo(
      [
        [0.18, 0.14],
        [0.84, 0.16],
        [0.88, 0.86],
        [0.12, 0.84],
      ],
      { desk: 185, shadow: 0.4 },
    )
    expect(off(findPaper(pixels), quad)).toBeLessThan(0.03)
  })

  it('a blank sheet', () => {
    const { pixels, quad } = photo(
      [
        [0.2, 0.2],
        [0.8, 0.2],
        [0.8, 0.8],
        [0.2, 0.8],
      ],
      { print: false },
    )
    expect(off(findPaper(pixels), quad)).toBeLessThan(0.025)
  })

  it('gets it right to about a pixel on a larger picture', () => {
    const { pixels, quad } = photo(
      [
        [0.25, 0.15],
        [0.76, 0.15],
        [0.92, 0.9],
        [0.08, 0.9],
      ],
      { width: 750, height: 1000 },
    )
    const rough = quad.map(({ x, y }, i) => ({
      x: x + (i % 2 ? 0.006 : -0.007),
      y: y + (i > 1 ? 0.008 : 0.005),
    })) as Quad
    expect(off(refinePaper(pixels, rough), quad)).toBeLessThan(0.004)
  })

  it('says so when there is none', () => {
    const { pixels } = photo([
      [0, 0],
      [0.001, 0],
      [0.001, 0.001],
      [0, 0.001],
    ])
    expect(findPaper(pixels)).toBeNull()
    expect(findPaper({ data: new Uint8ClampedArray(400), width: 10, height: 10 })).toBeNull()
  })
})

describe('laying it flat', () => {
  it('knows when corners cross', () => {
    const at = (points: number[][]) => points.map(([x, y]) => ({ x, y })) as Quad
    expect(
      isConvex(
        at([
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
        ]),
      ),
    ).toBe(true)
    expect(
      isConvex(
        at([
          [0, 0],
          [1, 1],
          [1, 0],
          [0, 1],
        ]),
      ),
    ).toBe(false)
    expect(
      isConvex(
        at([
          [0, 0],
          [1, 0],
          [0.2, 0.2],
          [0, 1],
        ]),
      ),
    ).toBe(false)
  })

  it.each([
    [0.75, 35, 0],
    [0.75, 0, 0],
    [1.1, 30, 25],
  ])('gives a sheet seen at a slant its own shape back (lens %s, %s and %s degrees)', (lens, tilt, turn) => {
    const [p, q] = [tilt, turn].map((angle) => (angle * Math.PI) / 180)
    const quad = [
      [-0.6, -0.72],
      [0.6, -0.72],
      [0.6, 0.72],
      [-0.6, 0.72],
    ].map(([x, y]) => {
      const [y1, z1] = [y * Math.cos(p), -y * Math.sin(p)]
      const [x2, z2] = [x * Math.cos(q) + z1 * Math.sin(q), z1 * Math.cos(q) - x * Math.sin(q)]
      return { x: 0.5 + (lens * x2) / (3 + z2), y: 0.5 + (lens * y1) / (3 + z2) }
    }) as Quad
    const { width, height } = flatSize(quad, 1000, 1000)
    expect(height / width).toBeCloseTo(1.2, 1)
    expect(Math.abs(height / width - 1.2)).toBeLessThan(0.02)
  })

  it('takes a shape close to A4 for A4', () => {
    const square = [
      { x: 0.1, y: 0.1 },
      { x: 0.79, y: 0.1 },
      { x: 0.79, y: 0.9 },
      { x: 0.1, y: 0.9 },
    ] as Quad
    const { width, height } = flatSize(square, 1200, 1500 * 0.98)
    expect(height / width).toBeCloseTo(297 / 210, 2)
  })

  it('puts the corners of the sheet in the corners of the page', async () => {
    const { pixels, quad } = photo(
      [
        [0.25, 0.15],
        [0.76, 0.15],
        [0.92, 0.9],
        [0.08, 0.9],
      ],
      { print: false },
    )
    const flat = await flatten(pixels, quad)
    const at = (x: number, y: number) => flat.data[(y * flat.width + x) * 4]
    for (const [x, y] of [
      [3, 3],
      [flat.width - 4, 3],
      [flat.width - 4, flat.height - 4],
      [3, flat.height - 4],
    ])
      expect(at(x, y)).toBeGreaterThan(200)
  })
})

describe('cleaning it up', () => {
  const shaded = () =>
    photo(
      [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ],
      { shadow: 0.5, width: 400, height: 560 },
    ).pixels

  it.each(['colour', 'grey', 'ink'] as const)('%s: takes the shadow off and keeps the print', async (look) => {
    const page = shaded()
    await cleanPaper(page, look)
    const mean = (x0: number, y0: number) => {
      let sum = 0
      for (let y = y0; y < y0 + 6; y += 1)
        for (let x = x0; x < x0 + 6; x += 1) sum += page.data[(y * page.width + x) * 4]
      return sum / 36
    }
    // Bare paper in the light and in the shadow.
    expect(mean(20, 300)).toBeGreaterThan(245)
    expect(mean(375, 300)).toBeGreaterThan(245)
    // Print at both ends of a line: line 12 of 40 covers 168 to 182.
    expect(mean(60, 171)).toBeLessThan(90)
    expect(mean(330, 171)).toBeLessThan(90)
  })

  it('leaves a photo alone', async () => {
    const page = shaded()
    const before = page.data.slice()
    await cleanPaper(page, 'photo')
    expect(page.data.every((value, i) => value === before[i])).toBe(true)
  })
})
