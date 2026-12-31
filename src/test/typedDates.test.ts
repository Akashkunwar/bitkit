import { describe, expect, it } from 'vitest'
import { tryCalculate } from '../lib/calc'
import { exact } from '../lib/exact'
import { readMoment } from '../lib/time'
import { typedNumber } from '../lib/typedNumber'
import { percentChange } from '../lib/units'
import { pasteFlows, xirr } from '../lib/xirr'

const inIndia = (text: string) => readMoment(text, { zone: 'Asia/Kolkata' }).instant?.iso

describe('dates as people write them', () => {
  it('reads the short year a spreadsheet writes after the name of a month', () => {
    expect(inIndia('10-Jan-24')).toBe('2024-01-09T18:30:00.000Z')
    expect(inIndia('5 मार्च 85')).toBe('1985-03-04T18:30:00.000Z')
    expect(readMoment('31-Apr-24').problem).toBe('impossible')
  })

  it('reads an hour without minutes when am or pm follows', () => {
    expect(inIndia('9 March 2026, 5pm')).toBe('2026-03-09T11:30:00.000Z')
    expect(inIndia('9 March 2026 12 am')).toBe('2026-03-08T18:30:00.000Z')
    expect(readMoment('9 March 2026 13pm').problem).toBe('impossible')
    expect(readMoment('9 March 2026 5').problem).toBe('unclear')
  })
})

describe('a decimal comma after a zero', () => {
  it('is not taken for a mark between thousands', () => {
    expect(typedNumber('0,125')).toBeNaN()
    expect(tryCalculate('0,125*8')).toBeNull()
    expect(typedNumber('1,00,000')).toBe(100_000)
    expect(tryCalculate('1,00,000+5')).toBe(100_005)
  })
})

describe('XIRR rows', () => {
  it('reads rows with dates as Excel shows them', () => {
    const { flows, skipped } = pasteFlows('10-Jan-24, -5,000\n10-Feb-24\t-5,000\n31-Dec-24, 11,500', 'dmy')
    expect(skipped).toEqual([])
    expect(flows).toEqual([
      { day: '2024-01-10', way: 'in', amount: 5000 },
      { day: '2024-02-10', way: 'in', amount: 5000 },
      { day: '2024-12-31', way: 'out', amount: 11_500 },
    ])
  })

  it('does not make up a return for amounts a hundred years apart', () => {
    expect(() =>
      xirr([
        { day: '1920-01-01', way: 'in', amount: 1000 },
        { day: '2000-01-01', way: 'out', amount: 5000 },
        { day: '2025-01-02', way: 'in', amount: 90_000 },
      ]),
    ).toThrow('No yearly return')
  })

  it('gives the return of a single bad day', () => {
    const { rate } = xirr([
      { day: '2026-01-01', way: 'in', amount: 1000 },
      { day: '2026-01-02', way: 'out', amount: 100 },
    ])
    expect(rate).toBeCloseTo(-1, 6)
  })
})

describe('a change from a number below zero', () => {
  it('is a rise when the number goes up', () => {
    expect(percentChange(exact(-40), exact(20)).n).toBe(150n)
    expect(percentChange(exact(-40), exact(-60)).n).toBe(-50n)
    expect(percentChange(exact(80), exact(60)).n).toBe(-25n)
    expect(() => percentChange(exact(0), exact(5))).toThrow()
  })
})
