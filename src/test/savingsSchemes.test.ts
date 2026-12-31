import { describe, expect, it } from 'vitest'
import { toInput } from '../lib/dates'
import { epf, epfMonth, fixedDeposit, ppf, recurringDeposit, sukanya } from '../lib/savings'

const day = (y: number, m: number, d: number) => new Date(y, m - 1, d)
const term = (years: number, months = 0, days = 0) => ({ years, months, days })

describe('fixed deposit', () => {
  it('adds interest every quarter', () => {
    const fd = fixedDeposit(100_000, 7, day(2026, 1, 15), term(5))
    expect(fd.value).toBeCloseTo(100_000 * 1.0175 ** 20, 4)
    expect(toInput(fd.matures)).toBe('2031-01-15')
    expect(fd.yieldPct).toBeCloseTo(7.186, 2)
  })

  it('pays plain interest up to six months, and by the day after the last quarter', () => {
    const short = fixedDeposit(100_000, 6, day(2026, 1, 1), term(0, 0, 90))
    expect(short.simple).toBe(true)
    expect(short.interest).toBeCloseTo((100_000 * 6 * 90) / 36_500, 6)
    const odd = fixedDeposit(100_000, 7, day(2026, 1, 1), term(0, 0, 400))
    expect(toInput(odd.matures)).toBe('2027-02-05')
    expect(odd.value).toBeCloseTo(100_000 * 1.0175 ** 4 * (1 + (0.07 * 35) / 365), 4)
  })

  it('pays out in between, a little less when it is monthly', () => {
    const quarterly = fixedDeposit(100_000, 6, day(2026, 1, 1), term(1), 'quarterly')
    expect(quarterly.payout).toBeCloseTo(1500, 6)
    expect(quarterly.payouts).toBe(4)
    expect(quarterly.interest).toBeCloseTo(6000, 6)
    expect(quarterly.value).toBe(100_000)
    const monthly = fixedDeposit(100_000, 6, day(2026, 1, 1), term(1), 'monthly')
    expect(monthly.payout).toBeCloseTo(497.52, 2)
    const stub = fixedDeposit(100_000, 7.3, day(2026, 1, 1), term(1, 0, 10), 'yearly')
    expect(stub.rest).toBeCloseTo(200, 6)
  })

  it('keeps the last day of a short month', () => {
    expect(toInput(fixedDeposit(1000, 5, day(2027, 1, 31), term(0, 1)).matures)).toBe('2027-02-28')
  })

  it('refuses what cannot be a deposit', () => {
    expect(() => fixedDeposit(0, 7, day(2026, 1, 1), term(1))).toThrow(/above zero/)
    expect(() => fixedDeposit(1, 7, day(2026, 1, 1), term(0))).toThrow(/one day/)
    expect(() => fixedDeposit(1, 7, day(2026, 1, 1), term(1e9))).toThrow(/100 years/)
    expect(() => fixedDeposit(1, 7, new Date(Number.NaN), term(1))).toThrow(/start date/)
  })
})

describe('recurring deposit', () => {
  it('matches the maturity value India Post publishes', () => {
    const rd = recurringDeposit(5_000, 6.7, 60, day(2026, 1, 1))
    // ₹3,56,829 for ₹5,000 a month at 6.7% over 60 months; India Post rounds on the way.
    expect(Math.abs(rd.value - 356_829)).toBeLessThan(3)
    expect(rd.rows).toHaveLength(5)
    expect(rd.rows.reduce((sum, row) => sum + row.interest, 0)).toBeCloseTo(rd.interest, 6)
    expect(toInput(rd.matures)).toBe('2031-01-01')
  })
  it('handles a last year that is not whole', () => {
    const rd = recurringDeposit(1_000, 7, 18, day(2026, 1, 1))
    expect(rd.rows.map((row) => row.paidIn)).toEqual([12_000, 6_000])
  })
})

describe('government schemes', () => {
  it('PPF at the full amount for 15 years', () => {
    expect(ppf(0, 150_000, 'yearly', 7.1, 15).value).toBeCloseTo(4_068_209, -1)
    const monthly = ppf(0, 12_500, 'monthly', 7.1, 1)
    expect(monthly.interest).toBeCloseTo((12_500 * 78 * 7.1) / 1200, 6)
    expect(ppf(100_000, 1_000, 'yearly', 10, 1).value).toBeCloseTo(111_100, 6)
  })
  it('PPF keeps to the yearly limits', () => {
    expect(() => ppf(0, 150_001, 'yearly', 7.1, 15)).toThrow(/1,50,000/)
    expect(() => ppf(0, 12_501, 'monthly', 7.1, 15)).toThrow(/12,500/)
    expect(() => ppf(0, 100, 'yearly', 7.1, 15)).toThrow(/500/)
  })
  it('Sukanya Samriddhi takes money for 15 years and grows for 21', () => {
    const plan = sukanya(150_000, 'yearly', 8.2)
    expect(plan.invested).toBe(2_250_000)
    expect(plan.rows).toHaveLength(21)
    expect(plan.rows[15].paidIn).toBe(0)
    const paid = (150_000 * (1.082 ** 15 - 1) * 1.082) / 0.082
    expect(plan.value).toBeCloseTo(paid * 1.082 ** 6, 2)
  })
})

describe('EPF', () => {
  const base = {
    basic: 30_000,
    balance: 0,
    age: 30,
    retireAt: 58,
    raise: 0,
    own: 12,
    rate: 8.25,
    limited: false,
    pension: true,
  }
  it('splits a month the way EPFO does', () => {
    expect(epfMonth(25_000, base)).toEqual({ own: 3_000, pension: 2_083, employer: 917 })
    expect(epfMonth(50_000, base)).toEqual({ own: 6_000, pension: 2_083, employer: 3_917 })
    expect(epfMonth(50_000, { ...base, limited: true })).toEqual({ own: 3_000, pension: 2_083, employer: 917 })
    expect(epfMonth(50_000, { ...base, pension: false })).toEqual({ own: 6_000, pension: 0, employer: 6_000 })
    expect(epfMonth(10_000, base)).toEqual({ own: 1_200, pension: 833, employer: 367 })
  })
  it('pays interest from the month after', () => {
    const one = epf({ ...base, retireAt: 31, pension: false, balance: 100_000 })
    const paid = 7_200
    expect(one.interest).toBe(Math.round(((100_000 * 12 + paid * 66) * 8.25) / 1200))
    expect(one.value).toBe(100_000 + paid * 12 + one.interest)
    expect(one.rows[0].age).toBe(31)
  })
  it('refuses ages that do not fit', () => {
    expect(() => epf({ ...base, retireAt: 30 })).toThrow(/above your age/)
  })
})
