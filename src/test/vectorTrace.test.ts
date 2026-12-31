import { describe, expect, it } from 'vitest'
import { fitOutline } from '../lib/curveFit'
import { pickColours, traceToSvg, type TraceOptions, type TracePicture } from '../lib/vectorTrace'

const OPTIONS: TraceOptions = { colours: 8, threshold: null, smoothing: 40, speckle: 4, dropBackground: false }
type Paint = (x: number, y: number) => [number, number, number, number?]

/** Draws with soft edges, as real pictures have: every pixel is the average of 16 places inside it. */
function draw(width: number, height: number, paint: Paint): TracePicture {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1) {
      const sum = [0, 0, 0, 0]
      for (let k = 0; k < 16; k += 1) {
        const [r, g, b, a = 255] = paint(x + ((k % 4) + 0.5) / 4, y + ((k >> 2) + 0.5) / 4)
        ;[r, g, b, a].forEach((v, i) => (sum[i] += v / 16))
      }
      data.set(sum, (y * width + x) * 4)
    }
  return { data, width, height }
}
const WHITE: [number, number, number] = [255, 255, 255]
const RED: [number, number, number] = [220, 40, 40]
const paths = (svg: string) => [...svg.matchAll(/ d="([^"]+)"/g)].map((m) => m[1])
const ends = (d: string) =>
  [...d.matchAll(/([MLC])([^MLCZ]+)/g)].map((m) => {
    const n = m[2].trim().split(' ').map(Number)
    return { type: m[1], x: n[n.length - 2], y: n[n.length - 1] }
  })

describe('tracing a picture', () => {
  it('draws a circle as a few smooth curves in the right place', () => {
    const picture = draw(120, 100, (x, y) => (Math.hypot(x - 60, y - 50) < 30 ? RED : WHITE))
    const { svg, colours, shapes } = traceToSvg(picture, OPTIONS)
    expect(colours).toEqual(['#ffffff', '#dc2828'])
    expect(shapes).toBe(2)
    const circle = paths(svg)[1]
    expect(circle).not.toContain('L')
    const points = ends(circle)
    expect(points.length).toBeLessThanOrEqual(9)
    for (const p of points) expect(Math.abs(Math.hypot(p.x - 60, p.y - 50) - 30)).toBeLessThan(0.7)
  })

  it('keeps the corners of a square sharp and its sides straight', () => {
    const picture = draw(100, 100, (x, y) => (x > 20 && x < 70 && y > 30 && y < 80 ? RED : WHITE))
    const square = paths(traceToSvg(picture, OPTIONS).svg)[1]
    expect(square).not.toContain('C')
    const points = ends(square)
    expect(points).toHaveLength(4)
    for (const [x, y] of [
      [20, 30],
      [70, 30],
      [70, 80],
      [20, 80],
    ])
      expect(points.some((p) => Math.hypot(p.x - x, p.y - y) < 0.2)).toBe(true)
  })

  it('finds the corners of a slanted shape', () => {
    // A square standing on its corner, and one turned by 20 degrees.
    for (const angle of [45, 20]) {
      const [c, s] = [Math.cos((angle * Math.PI) / 180), Math.sin((angle * Math.PI) / 180)]
      const picture = draw(140, 140, (x, y) => {
        const [u, v] = [(x - 70) * c + (y - 70) * s, (y - 70) * c - (x - 70) * s]
        return Math.max(Math.abs(u), Math.abs(v)) < 35 ? RED : WHITE
      })
      const points = ends(paths(traceToSvg(picture, OPTIONS).svg)[1])
      expect(points, String(angle)).toHaveLength(4)
      for (const p of points) expect(Math.abs(Math.hypot(p.x - 70, p.y - 70) - 35 * Math.SQRT2)).toBeLessThan(1.2)
    }
  })

  it('leaves a hole open where nothing covers it, and lets nothing shine through between colours', () => {
    const ring: Paint = (x, y) => {
      const r = Math.hypot(x - 50, y - 50)
      return r < 40 && r > 20 ? RED : [0, 0, 0, 0]
    }
    const [open] = paths(traceToSvg(draw(100, 100, ring), OPTIONS).svg)
    expect(open.split('M')).toHaveLength(3)
    // On white, the white below is one plain sheet under the ring and its middle.
    const { svg } = traceToSvg(
      draw(100, 100, (x, y) => {
        const p = ring(x, y)
        return p[3] === 0 ? WHITE : p
      }),
      OPTIONS,
    )
    expect(paths(svg)[0].split('M')).toHaveLength(2)
  })

  it('gives a soft edge no colour of its own', () => {
    const picture = draw(90, 60, (x, y) => (x + y * 0.3 < 40 ? [0, 0, 0] : WHITE))
    expect(traceToSvg(picture, { ...OPTIONS, colours: 16 }).colours.sort()).toEqual(['#000000', '#ffffff'])
    const three = draw(90, 60, (x) => (x < 30 ? [0, 0, 0] : x < 60 ? [128, 128, 128] : WHITE))
    expect(traceToSvg(three, OPTIONS).shapes).toBe(3)
  })

  it('takes out specks, and only those', () => {
    const picture = draw(100, 100, (x, y) =>
      (x > 10 && x < 13 && y > 10 && y < 13) || (x > 40 && x < 60 && y > 40 && y < 60) ? RED : WHITE,
    )
    expect(traceToSvg(picture, { ...OPTIONS, speckle: 0 }).shapes).toBe(3)
    expect(traceToSvg(picture, { ...OPTIONS, speckle: 10 }).shapes).toBe(2)
    const gone = traceToSvg(picture, { ...OPTIONS, speckle: 5000 })
    expect(gone.shapes).toBeLessThanOrEqual(1)
  })

  it('leaves out the background but keeps the same colour inside a shape', () => {
    const picture = draw(100, 100, (x, y) => {
      const r = Math.hypot(x - 50, y - 50)
      return r < 40 && r > 20 ? RED : WHITE
    })
    const { svg, colours } = traceToSvg(picture, { ...OPTIONS, dropBackground: true })
    expect(colours.sort()).toEqual(['#dc2828', '#ffffff'])
    for (const d of paths(svg)) for (const p of ends(d)) expect(Math.hypot(p.x - 50, p.y - 50)).toBeLessThan(42)
  })

  it('makes black shapes from a threshold, and an enlarged picture has the size of the original', () => {
    const picture = draw(200, 100, (x) => (x < 80 ? [90, 90, 90] : WHITE))
    const { svg, colours } = traceToSvg(picture, { ...OPTIONS, threshold: 128 }, 2)
    expect(colours).toEqual(['#000000'])
    expect(svg).toContain('width="100" height="50" viewBox="0 0 100 50"')
    expect(Math.max(...ends(paths(svg)[0]).map((p) => p.x))).toBeCloseTo(40, 0)
    expect(traceToSvg(picture, { ...OPTIONS, threshold: 20 }).shapes).toBe(0)
  })

  it('counts colours: no more than asked for, the exact ones first', () => {
    const photo = draw(80, 80, (x, y) => [x * 3, y * 3, 120])
    for (const count of [2, 5, 12]) {
      const colours = pickColours(photo, count)
      expect(colours.length).toBeLessThanOrEqual(count)
      expect(colours.length).toBeGreaterThan(count / 2)
    }
  })

  it('survives odd sizes: one pixel, one line, nothing at all', () => {
    for (const [w, h] of [
      [1, 1],
      [9, 1],
      [2, 3],
    ])
      expect(
        traceToSvg(
          draw(w, h, () => RED),
          OPTIONS,
        ).svg,
      ).toContain('</svg>')
    expect(
      traceToSvg(
        draw(20, 20, () => [0, 0, 0, 0]),
        OPTIONS,
      ),
    ).toMatchObject({ shapes: 0, colours: [] })
  })

  it('never writes a number that is not one', () => {
    let seed = 7
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    const noise = draw(60, 60, () => [random() * 255, random() * 255, random() * 255])
    for (const smoothing of [0, 50, 100])
      expect(traceToSvg(noise, { ...OPTIONS, smoothing, speckle: 0 }).svg).not.toMatch(/NaN|Infinity|undefined/)
    expect(
      fitOutline(
        [
          { x: 0, y: 0.5 },
          { x: 0.5, y: 0 },
          { x: 1, y: 0.5 },
          { x: 0.5, y: 1 },
        ],
        0.5,
      ).segments,
    ).toHaveLength(3)
  })
})

describe('thin and small things', () => {
  it('does not colour the edge of small dark lettering with a colour from elsewhere', () => {
    // Cream paper, a teal block, and dark lines a pixel and a half wide.
    const picture = draw(120, 80, (x, y) => {
      if (x > 80 && y > 10 && y < 50) return [23, 190, 187]
      if (x > 10 && x < 70 && y > 10 && y < 60 && Math.abs(((x + y * 0.4) % 6) - 3) < 0.75) return [46, 40, 42]
      return [253, 246, 227]
    })
    const teal = traceToSvg(picture, { ...OPTIONS, speckle: 2 })
      .svg.split('<g ')
      .find((g) => g.includes('#17bebb'))!
    for (const d of paths(teal)) for (const p of ends(d)) expect(p.x).toBeGreaterThan(79)
  })

  it('keeps a shape with a single corner', () => {
    // A drop: a circle and the point above it.
    const drop = draw(100, 120, (x, y) => {
      const wide = y < 60 ? (30 * Math.max(0, y - 10)) / 50 : 0
      return Math.hypot(x - 50, y - 72) < 32.3 || Math.abs(x - 50) < wide * 0.95 ? RED : WHITE
    })
    const points = ends(paths(traceToSvg(drop, OPTIONS).svg)[1])
    expect(Math.min(...points.map((p) => p.y))).toBeLessThan(13)
    expect(Math.max(...points.map((p) => p.y))).toBeGreaterThan(102)
    const turn = Array.from({ length: 200 }, (_, i) => {
      const a = (i / 200) * 2 * Math.PI
      // A curve with one sharp point at the start: the sides leave it at an angle.
      return { x: 50 + 30 * Math.sin(a) * Math.sin(a / 2), y: 50 - 30 * Math.cos(a) }
    })
    const fitted = fitOutline(turn, 0.4)
    const ys = fitted.segments.map((segment) => segment.to.y)
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(50)
  })

  it('places a small circle more exactly than the pixels do', () => {
    const picture = draw(40, 40, (x, y) => (Math.hypot(x - 19.7, y - 20.4) < 9.3 ? RED : WHITE))
    const circle = ends(paths(traceToSvg(picture, OPTIONS).svg)[1])
    expect(circle.length).toBeGreaterThan(2)
    for (const p of circle) expect(Math.abs(Math.hypot(p.x - 19.7, p.y - 20.4) - 9.3)).toBeLessThan(0.3)
  })
})
