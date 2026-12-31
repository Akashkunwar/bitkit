import { describe, expect, it } from 'vitest'
import { DEFAULT_NUMBERS, numberRuns, type NumberSpec } from '../lib/stamp'

const bates: NumberSpec = { ...DEFAULT_NUMBERS, format: 'bates', prefix: 'K', digits: 3 }
const shown = (spec: NumberSpec, range: string) =>
  numberRuns(spec, [4, 2], true, range).map(({ first, last }) => [first, last])

describe('the first and last number of a file when only some pages are chosen', () => {
  it('names the numbers that are printed, not those of the whole file', () => {
    expect(shown(bates, '2')).toEqual([
      ['K002', 'K002'],
      ['K006', 'K006'],
    ])
    expect(shown(bates, '2, 1')).toEqual([
      ['K001', 'K002'],
      ['K005', 'K006'],
    ])
  })

  it('has none when the only chosen page is an unnumbered cover', () => {
    expect(shown({ ...bates, skipFirst: true }, '1')).toEqual([
      [null, null],
      [null, null],
    ])
  })

  it('shows the whole count while the range cannot be read', () => {
    expect(shown(bates, '2-')).toEqual(shown(bates, ''))
  })
})
