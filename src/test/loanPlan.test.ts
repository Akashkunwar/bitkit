import { describe, expect, it } from 'vitest'
import { emi } from '../lib/finance'
import {
  byYear,
  DEFAULT_OFFERS,
  insuredMonths,
  loanPlan,
  NO_EXTRA,
  offerCost,
  rateOf,
  readOffers,
  writeOffers,
} from '../lib/loan'

describe('extra payments', () => {
  it('match the plain loan when there are none', () => {
    const plan = loanPlan(300_000, 6, 360)
    expect(plan.payment).toBeCloseTo(1798.65, 2)
    expect(plan.rows).toHaveLength(360)
    expect(plan.rows.at(-1)!.balance).toBe(0)
    expect(plan.totalInterest).toBeCloseTo(emi(300_000, 6, 360).totalInterest, 4)
    expect(plan.interestSaved).toBeCloseTo(0, 4)
    expect(plan.monthsSaved).toBe(0)
  })

  it('end the loan sooner by the closed formula', () => {
    // n = -ln(1 - P r / A) / ln(1 + r) with A = instalment + 200
    const plan = loanPlan(300_000, 6, 360, { ...NO_EXTRA, monthly: 200 })
    const a = plan.payment + 200
    const months = -Math.log(1 - (300_000 * 0.005) / a) / Math.log(1.005)
    expect(plan.rows).toHaveLength(Math.ceil(months))
    expect(plan.monthsSaved).toBe(360 - Math.ceil(months))
    const paid = plan.rows.reduce((sum, row) => sum + row.principal + row.extra, 0)
    expect(paid).toBeCloseTo(300_000, 4)
    expect(plan.interestSaved).toBeCloseTo(plan.plainInterest - plan.totalInterest, 6)
  })

  it('go in at the right instalments', () => {
    const plan = loanPlan(1_000_000, 8.5, 240, { monthly: 0, yearly: 10_000, yearlyFrom: 6, once: 50_000, onceAt: 18 })
    const months = plan.rows.filter((row) => row.extra > 0).slice(0, 3)
    expect(months.map((row) => [row.month, row.extra])).toEqual([
      [6, 10_000],
      [18, 60_000],
      [30, 10_000],
    ])
  })

  it('can lower the instalment and keep the last date', () => {
    const plan = loanPlan(1_000_000, 8.5, 240, { ...NO_EXTRA, once: 200_000, onceAt: 12 }, 'smaller')
    expect(plan.rows).toHaveLength(240)
    expect(plan.rows[12].payment).toBeCloseTo(emi(plan.rows[11].balance, 8.5, 228).emi, 6)
    expect(plan.rows[12].payment).toBeLessThan(plan.payment)
    expect(plan.rows.at(-1)!.balance).toBe(0)
    const sooner = loanPlan(1_000_000, 8.5, 240, { ...NO_EXTRA, once: 200_000, onceAt: 12 })
    expect(sooner.interestSaved).toBeGreaterThan(plan.interestSaved)
  })

  it('never pay more than is owed', () => {
    const plan = loanPlan(100_000, 10, 24, { ...NO_EXTRA, once: 1e9, onceAt: 3 })
    expect(plan.rows).toHaveLength(3)
    expect(plan.rows[2].balance).toBe(0)
    expect(plan.rows.reduce((sum, row) => sum + row.principal + row.extra, 0)).toBeCloseTo(100_000, 6)
  })

  it('works without interest and for one month', () => {
    expect(loanPlan(1200, 0, 12, { ...NO_EXTRA, monthly: 100 }).rows).toHaveLength(6)
    expect(loanPlan(1200, 12, 1).rows[0].payment).toBeCloseTo(1212, 6)
  })

  it('refuses a loan that would hang the page', () => {
    expect(() => loanPlan(1000, 5, 5000)).toThrow(/100 years/)
  })

  it('adds up by year', () => {
    const plan = loanPlan(500_000, 9, 18)
    const years = byYear(plan.rows)
    expect(years.map((row) => row.year)).toEqual([1, 2])
    expect(years[0].interest + years[1].interest).toBeCloseTo(plan.totalInterest, 6)
    expect(years[1].balance).toBe(0)
  })
})

describe('mortgage insurance', () => {
  it('ends when 80% of the price is owed', () => {
    const plan = loanPlan(360_000, 6.5, 360)
    const months = insuredMonths(400_000, 360_000, plan.rows)
    expect(plan.rows[months - 1].balance).toBeLessThanOrEqual(320_000)
    expect(plan.rows[months - 2].balance).toBeGreaterThan(320_000)
    expect(insuredMonths(400_000, 320_000, plan.rows)).toBe(0)
  })
})

describe('what a loan really costs', () => {
  it('finds the rate again', () => {
    for (const rate of [0.5, 8.5, 24, 60]) {
      expect(rateOf(100_000, emi(100_000, rate, 36).emi, 36)).toBeCloseTo(rate, 6)
    }
    expect(rateOf(1200, 100, 12)).toBe(0)
    expect(rateOf(1200, 90, 12)).toBeNull()
  })

  it('shows a flat rate as the reducing rate it is', () => {
    const flat = offerCost({ amount: 100_000, rate: 10, kind: 'flat', months: 36, fee: 0 })
    expect(flat.payment).toBeCloseTo(130_000 / 36, 6)
    expect(flat.trueRate).toBeCloseTo(17.92, 1)
  })

  it('counts the fee', () => {
    const free = offerCost({ amount: 100_000, rate: 10, kind: 'reducing', months: 12, fee: 0 })
    const charged = offerCost({ amount: 100_000, rate: 10, kind: 'reducing', months: 12, fee: 2_000 })
    expect(free.trueRate).toBeCloseTo(10, 6)
    expect(charged.trueRate).toBeGreaterThan(13.7)
    expect(charged.cost - free.cost).toBeCloseTo(2_000, 6)
    expect(() => offerCost({ amount: 1000, rate: 10, kind: 'reducing', months: 12, fee: 1000 })).toThrow(/smaller/)
  })
})

describe('offers as text', () => {
  it('come back as they were', () => {
    const three = [...DEFAULT_OFFERS, { amount: 5.5, rate: 0, kind: 'flat' as const, months: 18, fee: 0 }]
    expect(readOffers(writeOffers(three))).toEqual(three)
  })
  it('refuse anything else', () => {
    for (const bad of [
      '',
      '1_2_r_3_4',
      'a_2_r_3_4~1_2_r_3_4',
      '1_2_x_3_4~1_2_r_3_4',
      '1_2_r_9999_4~1_2_r_3_4',
      '1_2_r_3~1_2_r_3_4',
      '-1_2_r_3_4~1_2_r_3_4',
      '1_2_r_3_4_5~1_2_r_3_4',
    ]) {
      expect(readOffers(bad), bad).toBeNull()
    }
  })
})
