import { describe, expect, it } from 'vitest'
import { goalPlan, monthlyRate, stepUpSip, withdrawPlan } from '../lib/invest'
import { EXAMPLE_FLOWS, nextMonth, pasteFlows, readFlows, writeFlows, xirr, type Flow } from '../lib/xirr'

const flows = (...rows: [string, number][]): Flow[] =>
  rows.map(([day, amount]) => ({ day, way: amount < 0 ? 'in' : 'out', amount: Math.abs(amount) }))

describe('XIRR', () => {
  it('gives the number Excel documents for its own example', () => {
    const result = xirr(
      flows(
        ['2008-01-01', -10_000],
        ['2008-03-01', 2_750],
        ['2008-10-30', 4_250],
        ['2009-02-15', 3_250],
        ['2009-04-01', 2_750],
      ),
    )
    expect(result.rate).toBeCloseTo(0.373362535, 7)
    expect(result.gain).toBe(3_000)
  })

  it('is the plain yearly return for one amount in and one out', () => {
    expect(xirr(flows(['2025-01-01', -100], ['2026-01-01', 112])).rate).toBeCloseTo(0.12, 10)
    expect(xirr(flows(['2026-01-01', 112], ['2025-01-01', -100])).rate).toBeCloseTo(0.12, 10)
    expect(xirr(flows(['2025-01-01', -100], ['2026-01-01', 100])).rate).toBeCloseTo(0, 10)
    expect(xirr(flows(['2025-01-01', -100], ['2027-01-01', 25])).rate).toBeCloseTo(-0.5, 10)
  })

  it('finds heavy losses, short times and long lists that a first guess misses', () => {
    expect(xirr(flows(['2025-01-01', -100_000], ['2026-01-01', 10])).rate).toBeCloseTo(-0.9999, 6)
    expect(xirr(flows(['2026-01-01', -100], ['2026-01-11', 101])).rate).toBeCloseTo(1.01 ** 36.5 - 1, 6)
    const sip: Flow[] = []
    let day = '2016-12-31'
    for (let month = 0; month < 120; month += 1) {
      sip.push({ day, way: 'in', amount: 10_000 })
      day = nextMonth(day)
    }
    const value = stepUpSip(10_000, 0, 12, 10, 'exact').value
    expect(xirr([...sip, { day: '2026-12-31', way: 'out', amount: value }]).rate).toBeCloseTo(0.12, 2)
  })

  it('says so when two returns fit', () => {
    // −100 now, +230 after a year, −132 after two: 10% and 20% both fit.
    const result = xirr(flows(['2025-01-01', -100], ['2026-01-01', 230], ['2027-01-01', -132]))
    expect(result.several).toBe(true)
    expect(result.rate).toBeCloseTo(0.1, 6)
  })

  it('explains what is missing', () => {
    expect(() => xirr([])).toThrow(/put in/)
    expect(() => xirr(flows(['2025-01-01', -100]))).toThrow(/came back/)
    expect(() => xirr(flows(['2025-01-01', -100], ['2025-01-01', 110]))).toThrow(/different days/)
    expect(() => xirr([{ day: '', way: 'in', amount: 5 }])).toThrow(/date/)
    expect(() => xirr(flows(['2026-01-01', -1], ['2026-01-02', 1e9]))).toThrow(/No yearly return/)
  })

  it('goes into a link and back, and refuses what is not a list', () => {
    expect(readFlows(writeFlows(EXAMPLE_FLOWS))).toEqual(EXAMPLE_FLOWS)
    expect(readFlows('')).toEqual([])
    for (const wrong of ['x', '2026-02-30,5', '2026-01-01,1e99', 5]) expect(readFlows(wrong)).toBeNull()
  })

  it('reads rows copied from a sheet', () => {
    expect(pasteFlows('Date\tAmount\n01/02/2025\t-1,00,000\n05-Mar-2026\t1,20,500.50', 'dmy')).toEqual({
      flows: flows(['2025-02-01', -100_000], ['2026-03-05', 120_500.5]),
      skipped: ['Date\tAmount'],
    })
    expect(pasteFlows('2025-01-01, 5000\n2025-02-01, ₹5,000\n9 March 2025 (700)', 'dmy').flows).toEqual(
      flows(['2025-01-01', 5_000], ['2025-02-01', 5_000], ['2025-03-09', -700]),
    )
    // Without a minus anywhere they are all payments.
    expect(pasteFlows('2025-01-01,5000\n2025-02-01,"5,000"', 'dmy').flows).toEqual(
      flows(['2025-01-01', -5_000], ['2025-02-01', -5_000]),
    )
    expect(pasteFlows('02/01/2025 500', 'mdy').flows).toEqual(flows(['2025-02-01', -500]))
    expect(pasteFlows('2025-02-30,500\nhello', 'dmy')).toEqual({ flows: [], skipped: ['2025-02-30,500', 'hello'] })
  })

  it('steps month by month without skipping February', () => {
    expect(nextMonth('2026-01-31')).toBe('2026-02-28')
    expect(nextMonth('2026-12-15')).toBe('2027-01-15')
  })
})

describe('what 12% a year means', () => {
  it('gives the two values that calculators show for the same SIP', () => {
    expect(Math.round(stepUpSip(10_000, 0, 12, 10).value)).toBe(2_323_391)
    expect(Math.round(stepUpSip(10_000, 0, 12, 10, 'exact').value)).toBe(2_240_359)
    expect((1 + monthlyRate(12, 'exact')) ** 12).toBeCloseTo(1.12, 12)
    expect(monthlyRate(12)).toBe(0.01)
  })

  it('is used by the goal and the withdrawal plan as well', () => {
    const goal = goalPlan(1_000_000, 10, 12, 0, 0, 'exact')
    expect(stepUpSip(goal.monthly, 0, 12, 10, 'exact').value).toBeCloseTo(1_000_000, 4)
    expect(goal.monthly).toBeGreaterThan(goalPlan(1_000_000, 10, 12, 0, 0).monthly)
    expect(withdrawPlan(100_000, 500, 0, 12, 5, 'exact').left).toBeLessThan(withdrawPlan(100_000, 500, 0, 12, 5).left)
  })
})
