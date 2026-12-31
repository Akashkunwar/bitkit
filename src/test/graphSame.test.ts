import { describe, expect, it } from 'vitest'
import { calculate } from '../lib/calc'
import { HOME, inSight, readSheet, sameLines, viewOf, type Drawn } from '../lib/graph'

const view = viewOf(HOME, 640, 420)
const drawn = (...lines: string[]): Drawn[] =>
  readSheet(lines, {}, 'rad').plots.flatMap((plot, line) =>
    plot.kind === 'curve' || plot.kind === 'relation' ? [{ line, plot }] : [],
  )

describe('lines that are the same', () => {
  it.each([
    [['x + y = 5', '2x + 2y = 10']],
    [['y = x^2', 'y = x*x']],
    [['y = 5 - x', 'x + y = 5']],
    [['x^2 + y^2 = 9', '2x^2 + 2y^2 = 18']],
    [['x = 3', '2x = 6']],
  ])('%s', (lines) => expect(sameLines(drawn(...lines), view)).toEqual([0, 1]))

  it.each([
    [['y = x', 'y = x + 0.2']],
    [['y = x', 'y = 1.01x']],
    [['x^2 + y^2 = 9', 'x^2 + y^2 = 9.5']],
    [['y = |x|', 'y = x']],
    [['y = sqrt(x)', 'y^2 = x']],
    [['y = 1/0', 'y = 1/0']],
  ])('not %s', (lines) => expect(sameLines(drawn(...lines), view)).toBeNull())
})

it('says when nothing of a line can be seen', () => {
  const seen = (line: string) => inSight(drawn(line)[0].plot, view)
  expect(['x^2 + y^2 = -1', 'x^2 + y^2 = 9999', 'y = 50', 'x = 40', 'y = 1/0'].map(seen)).toEqual(Array(5).fill(false))
  expect(['x^2 + y^2 = 9', 'y = 2', 'x = 3', 'y = 1000x', 'y > 50'].map(seen)).toEqual(Array(5).fill(true))
})

it('takes odd roots of negative numbers', () => {
  expect(calculate('(-8)^(1/3)')).toBeCloseTo(-2, 12)
  expect(calculate('(-8)^(2/3)')).toBeCloseTo(4, 12)
  expect(calculate('(-32)^(-1/5)')).toBeCloseTo(-0.5, 12)
  expect(calculate('(-8)^(2/6)')).toBeCloseTo(-2, 12)
  expect(() => calculate('(-8)^(1/2)')).toThrow()
  expect(() => calculate('(-8)^0.3')).toThrow()
})
