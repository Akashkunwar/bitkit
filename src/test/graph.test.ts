import { describe, expect, it } from 'vitest'
import {
  axisText,
  fitHeight,
  frameOf,
  gridStep,
  HOME,
  pointsOf,
  placeText,
  pointText,
  readSheet,
  traceCurve,
  traceRelation,
  turnsOf,
  usable,
  viewOf,
  zerosOf,
  zoomed,
  type Curve,
  type Drawn,
  type Relation,
  type View,
} from '../lib/graph'

const VIEW: View = { x0: -10, x1: 10, y0: -10, y1: 10 }
const sheet = (lines: string[], values = {}, angle: 'rad' | 'deg' = 'rad') => readSheet(lines, values, angle)
const drawn = (lines: string[], values = {}): Drawn[] =>
  sheet(lines, values).plots.flatMap((plot, line) =>
    plot.kind === 'curve' || plot.kind === 'relation' ? [{ plot, line }] : [],
  )
const curve = (line: string, values = {}, angle: 'rad' | 'deg' = 'rad') => {
  const [plot] = sheet([line], values, angle).plots
  if (plot.kind !== 'curve') throw new Error(`${line} is ${plot.kind}`)
  return plot
}
const message = (lines: string[], index = 0) => {
  const plot = sheet(lines).plots[index]
  return plot.kind === 'error' ? plot.error.message : plot.kind
}

describe('reading a line', () => {
  it('takes the ways people write a function', () => {
    for (const line of ['2x+1', 'y=2x+1', 'y = 2*x + 1', '2x + 1 = y', 'f(x) = 2x + 1', 'Y = 2X + 1', 'y=1+x·2'])
      expect(curve(line).f(3), line).toBe(7)
    expect(curve('xsin(x)').f(2)).toBeCloseTo(2 * Math.sin(2), 12)
    expect(curve('sin 2x').f(1)).toBeCloseTo(Math.sin(2), 12)
    expect(curve('sin^2(x) + cos^2(x)').f(1.3)).toBeCloseTo(1, 12)
    expect(curve('|x| - 2').f(-5)).toBe(3)
    expect(curve('2|x-1|x').f(3)).toBe(12)
    expect(curve('x²').f(-3)).toBe(9)
    expect(curve('-x^2').f(3)).toBe(-9)
    expect(curve('e^x').f(1)).toBeCloseTo(Math.E, 12)
    expect(curve('sin(x)', {}, 'deg').f(90)).toBe(1)
    expect(curve('sec(x)', {}, 'deg').f(60)).toBeCloseTo(2, 12)
    expect(curve('cot(x)', {}, 'deg').f(0)).toBeNaN()
  })

  it('gives every loose letter a slider', () => {
    const { plots, letters } = sheet(['y = ax^2 + bx + c', 'mx + b'], { a: 2, b: 3, c: 4 })
    expect(letters).toEqual(['a', 'b', 'c', 'm'])
    expect((plots[0] as Curve).f(2)).toBe(18)
    expect((plots[1] as Curve).f(2)).toBe(5)
  })

  it('uses values and functions from other lines, in any order', () => {
    const { plots, letters } = sheet(['g(x) = f(x) + k', 'k = 2n', 'f(x) = x^2', 'n = 5', 'y = f(g(1)) + x'])
    expect(letters).toEqual([])
    expect((plots[0] as Curve).f(3)).toBe(19)
    expect(plots[1]).toMatchObject({ kind: 'value', value: 10 })
    expect((plots[4] as Curve).f(1)).toBe(122)
  })

  it('knows circles, upright lines and inequalities', () => {
    const [circle, upright, under, over] = sheet(['x^2 + y^2 = 9', 'x = 2', 'y < 2x', 'x >= y^2']).plots
    expect(circle).toMatchObject({ kind: 'relation', side: 0 })
    expect((circle as Relation).f(0, 3)).toBe(0)
    expect(upright.kind).toBe('relation')
    expect(under).toMatchObject({ kind: 'curve', side: -1, edge: false })
    expect(over).toMatchObject({ kind: 'relation', side: 1, edge: true })
    expect(sheet(['2x > y']).plots[0]).toMatchObject({ kind: 'curve', side: -1 })
  })

  it('says what is wrong, on the line where it is wrong', () => {
    expect(message([''])).toBe('blank')
    expect(message(['x^2 + y'])).toMatch(/= sign/)
    expect(message(['1 < x < 2'])).toMatch(/one = or </)
    expect(message(['y ='])).toMatch(/both sides/)
    expect(message(['x2 + 1'])).toMatch(/x\^2/)
    expect(message(['sin(1, 2)'])).toMatch(/takes 1 value/)
    expect(message(['2 = 3'])).toMatch(/no x or y/)
    expect(message(['f(x) = x', 'f(x) = 2x'], 1)).toMatch(/Line 1/)
    expect(message(['f(x) = g(x)', 'g(x) = f(x)'])).toMatch(/itself|Fix/)
    expect(message(['a = a + 1'])).toMatch(/itself/)
    expect(message(['f(x) = x +', 'f(x) + 1'], 1)).toMatch(/Fix/)
    expect(message(['a = 1/0'])).toMatch(/no value/)
    expect(message(['x'.repeat(400)])).toMatch(/too long/)
    expect(message(['x + €'])).toMatch(/Unexpected/)
    const hindi = sheet(['x2', 'a=1/0', '1<x<2', 'y=', 'x+y']).plots
    for (const plot of hindi) expect(plot.kind === 'error' && plot.error.hi).toMatch(/[\u0900-\u097f]/)
  })
})

describe('following a curve', () => {
  const paths = (line: string, view = VIEW) => traceCurve(curve(line).f, view, 400, 400)

  it('is one piece when the curve is', () => {
    for (const line of ['x^2', 'sin(x)', 'x^3 - 4x', '1000x', '1000000x', 'cbrt(x)', '|x|', 'e^x', 'e^(x^2)'])
      expect(paths(line), line).toHaveLength(1)
  })

  it('breaks at poles and steps, and never draws a false upright line', () => {
    expect(paths('1/x')).toHaveLength(2)
    expect(paths('tan(x)')).toHaveLength(7)
    expect(paths('floor(x)', { x0: -0.95, x1: 3.05, y0: -5, y1: 5 })).toHaveLength(5)
    for (const path of paths('floor(x)')) for (let i = 3; i < path.length; i += 2) expect(path[i]).toBe(path[1])
  })

  it('starts exactly where there is an answer', () => {
    const [path] = paths('sqrt(x - 1)')
    expect(path[0]).toBeCloseTo(1, 6)
    expect(path[1]).toBeCloseTo(0, 3)
    expect(paths('sqrt(-1 - x^2)')).toEqual([])
    expect(paths('ln(x)')[0][0]).toBeCloseTo(0, 6)
  })
})

describe('circles and shaded sides', () => {
  const trace = (line: string) => {
    const [{ plot }] = drawn([line])
    return traceRelation((plot as Relation).f, plot.side, VIEW, 400, 400)
  }
  const areaOf = (shape: number[]) => {
    let sum = 0
    for (let i = 0; i < shape.length; i += 2) {
      const [x, y, nx, ny] = [shape[i], shape[i + 1], shape[(i + 2) % shape.length], shape[(i + 3) % shape.length]]
      sum += x * ny - nx * y
    }
    return Math.abs(sum) / 2
  }

  it('lies on the circle', () => {
    const { lines, areas } = trace('x^2 + y^2 = 9')
    expect(lines.length).toBeGreaterThan(200)
    for (let i = 0; i < lines.length; i += 2) expect(Math.hypot(lines[i], lines[i + 1])).toBeCloseTo(3, 2)
    expect(areas).toEqual([])
  })

  it('colours the right side', () => {
    const inside = trace('x^2 + y^2 < 9').areas.reduce((sum, shape) => sum + areaOf(shape), 0)
    expect(inside).toBeCloseTo(Math.PI * 9, 0)
    const outside = trace('x^2 + y^2 > 9').areas.reduce((sum, shape) => sum + areaOf(shape), 0)
    expect(inside + outside).toBeCloseTo(400, 4)
  })

  it('draws upright lines and no line at a pole', () => {
    const { lines } = trace('x = 2')
    for (let i = 0; i < lines.length; i += 2) expect(lines[i]).toBeCloseTo(2, 3)
    expect(lines.length).toBeGreaterThan(100)
    expect(trace('1/x = 0 * y').lines).toEqual([])
  })
})

describe('points worth knowing', () => {
  const list = (lines: string[], kind: string, view = VIEW) =>
    pointsOf(drawn(lines), view)
      .filter((point) => point.kind === kind)
      .map(({ x, y }) => [x, y])

  it('finds where lines cross, exactly where that is a plain number', () => {
    expect(list(['x^2', 'x + 2'], 'cross')).toEqual([
      [-1, 1],
      [2, 4],
    ])
    expect(list(['x^2', '2x - 1'], 'cross')).toEqual([[1, 1]])
    const [[x, y]] = list(['e^x', '3'], 'cross')
    expect(x).toBeCloseTo(Math.log(3), 9)
    expect(y).toBeCloseTo(3, 9)
  })

  it('crosses circles with lines and with each other', () => {
    expect(list(['x^2 + y^2 = 25', 'y = x + 1'], 'cross')).toEqual([
      [-4, -3],
      [3, 4],
    ])
    expect(list(['x^2 + y^2 = 25', 'x = 3'], 'cross').sort((a, b) => a[1] - b[1])).toEqual([
      [3, -4],
      [3, 4],
    ])
    expect(list(['x = 2', 'y = x^2'], 'cross')).toEqual([[2, 4]])
  })

  it('finds zeros, also where the curve only touches, and no pole', () => {
    expect(zerosOf(curve('x^2 - 4').f, -10, 10, 900)).toEqual([-2, 2])
    expect(zerosOf(curve('(x-1)^2').f, -10, 10, 900)).toEqual([1])
    expect(zerosOf(curve('1/x').f, -10, 10, 900)).toEqual([])
    expect(zerosOf(curve('x^2 + 0.0001').f, -10, 10, 900)).toEqual([])
    expect(zerosOf(curve('e^(-x)').f, -10, 10, 900)).toEqual([])
    expect(zerosOf(curve('0x').f, -10, 10, 900)).toEqual([])
    expect(zerosOf(curve('sin(x)').f, -10, 10, 900)).toHaveLength(7)
    expect(list(['x^2 + y^2 = 9'], 'zero')).toEqual([
      [-3, 0],
      [3, 0],
    ])
  })

  it('finds tops and bottoms', () => {
    expect(turnsOf(curve('(x-1)^2 + 3').f, -10, 10, 900)).toEqual([{ x: 1, kind: 'low' }])
    expect(turnsOf(curve('x^3 - 3x').f, -10, 10, 900)).toEqual([
      { x: -1, kind: 'high' },
      { x: 1, kind: 'low' },
    ])
    expect(turnsOf(curve('tan(x)').f, -10, 10, 900)).toEqual([])
    expect(turnsOf(curve('floor(x)').f, -10, 10, 900)).toEqual([])
    expect(turnsOf(curve('sin^2(x) + cos^2(x)').f, -10, 10, 900)).toEqual([])
    expect(turnsOf(curve('|x|').f, -10, 10, 900)).toEqual([{ x: 0, kind: 'low' }])
  })

  it('stays quick with many busy lines', () => {
    const lines = Array.from({ length: 10 }, (_, i) => `sin(${i + 20}x) + x/${i + 2}`)
    const start = performance.now()
    const points = pointsOf(drawn([...lines, 'x^2 + y^2 = 9', 'xy = 1']), VIEW)
    expect(points.length).toBeGreaterThan(100)
    expect(performance.now() - start).toBeLessThan(4000)
  })
})

describe('the view', () => {
  it('goes to a frame and back', () => {
    const view = viewOf(HOME, 800, 400)
    expect(view).toEqual({ x0: -10, x1: 10, y0: -5, y1: 5 })
    expect(viewOf(frameOf({ x0: 0, x1: 4, y0: 10, y1: 30 }, 800, 400), 800, 400)).toEqual({
      x0: 0,
      x1: 4,
      y0: 10,
      y1: 30,
    })
  })

  it('zooms about a point and stops before the numbers run out', () => {
    expect(zoomed(VIEW, 0.5, 10, 10)).toEqual({ x0: 0, x1: 10, y0: 0, y1: 10 })
    let view = VIEW
    for (let i = 0; i < 500; i += 1) view = zoomed(view, 0.5, 3, 3)
    expect(usable(view)).toBe(true)
    for (let i = 0; i < 500; i += 1) view = zoomed(view, 2, 3, 3)
    expect(usable(view)).toBe(true)
  })

  it('fits the curves, without the arms that run away', () => {
    expect(fitHeight([curve('x^2')], -10, 10)).toEqual({ y0: -8, y1: 108 })
    const { y0, y1 } = fitHeight([curve('1/x')], -10, 10)!
    expect(y1).toBeLessThan(10)
    expect(y0).toBeGreaterThan(-10)
    expect(fitHeight([curve('sqrt(-1)')], -10, 10)).toBeNull()
  })

  it('writes marks and coordinates plainly', () => {
    expect(gridStep(20, 400, 60)).toBe(5)
    expect(gridStep(720, 700, 60, true)).toBe(90)
    expect(axisText(0.30000000000000004, 0.1)).toBe('0.3')
    expect(axisText(-2, 1)).toBe('-2')
    expect(axisText(2500000, 500000)).toBe('2.5e6')
    expect(axisText(1e-17, 0.1)).toBe('0')
    expect(pointText(Math.SQRT2, 20)).toBe('1.4142')
    expect(pointText(-3, 20)).toBe('-3')
    expect(pointText(-0.000001, 20)).toBe('0')
    const place = { x: Math.sqrt(12.5), y: Math.sqrt(12.5) }
    expect(placeText(place, { x0: -10, x1: 10, y0: -8, y1: 8 })).toBe('(3.5355, 3.5355)')
    expect(placeText(place, { x0: -360, x1: 360, y0: -2, y1: 5 })).toBe('(3.536, 3.53553)')
  })
})
