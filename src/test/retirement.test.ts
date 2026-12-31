import { describe, expect, it } from 'vitest'
import { leastAnnuity, npsPlan, retirementNeed, type NeedInput, type NpsInput } from '../lib/retirement'

const need = (more: Partial<NeedInput> = {}) =>
  retirementNeed({
    age: 30,
    retireAt: 60,
    until: 85,
    spending: 40_000,
    income: 0,
    inflation: 6,
    returnBefore: 10,
    returnAfter: 7,
    savings: 200_000,
    investing: 15_000,
    step: 5,
    ...more,
  })
const nps = (more: Partial<NpsInput> = {}) =>
  npsPlan({
    age: 30,
    retireAt: 60,
    monthly: 5_000,
    step: 0,
    balance: 0,
    annualReturn: 9,
    job: 'other',
    annuityPct: 40,
    annuityRate: 6,
    inflation: 6,
    ...more,
  })

describe('what retirement takes', () => {
  it('is plain adding up when nothing grows', () => {
    const flat = need({ inflation: 0, returnBefore: 0, returnAfter: 0, savings: 0, investing: 0, step: 0 })
    expect(flat.corpus).toBeCloseTo(40_000 * 12 * 25, 4)
    expect(flat.monthly).toBeCloseTo((40_000 * 12 * 25) / 360, 4)
    expect(flat.once).toBeCloseTo(flat.corpus, 4)
    expect(flat.lastsTo).toBe(60)
  })

  it('raises the spending with prices until work ends', () => {
    // 40,000 × 1.06³⁰
    expect(Math.round(need().spendingThen)).toBe(229_740)
    expect(need({ income: 10_000 }).spendingThen).toBeCloseTo(30_000 * 1.06 ** 30, 4)
    expect(need({ income: 50_000 })).toMatchObject({ spendingThen: 0, corpus: 0, enough: true, monthly: 0 })
  })

  it('tells the monthly sum that lasts exactly to the end', () => {
    for (const more of [{}, { step: 0 }, { age: 45, savings: 3_000_000 }, { returnAfter: 4 }]) {
      const { monthly, corpus } = need(more)
      const plan = need({ ...more, investing: monthly! })
      expect(plan.reached / corpus).toBeCloseTo(1, 9)
      expect(plan.enough).toBe(true)
      expect(plan.rows.at(-1)!.left / corpus).toBeCloseTo(0, 6)
      expect(need({ ...more, investing: monthly! * 0.98 }).enough).toBe(false)
    }
  })

  it('tells the one sum that does the same', () => {
    const { once } = need()
    expect(need({ savings: 200_000 + once, investing: 0 }).enough).toBe(true)
  })

  it('gives the age at which the money runs out', () => {
    const half = need({ inflation: 0, returnBefore: 0, returnAfter: 0, savings: 40_000 * 12 * 10, investing: 0 })
    expect(half).toMatchObject({ enough: false, lastsTo: 70 })
  })

  it('works for someone who stops today', () => {
    const now = need({ age: 60, savings: 5_000_000 })
    expect(now.monthly).toBeNull()
    expect(now.reached).toBe(5_000_000)
    expect(now.once).toBeCloseTo(now.corpus - 5_000_000, 4)
  })

  it('explains ages that cannot be', () => {
    expect(() => need({ age: 61 })).toThrow(/after your age/)
    expect(() => need({ until: 60 })).toThrow(/last to an age/)
    expect(() => need({ age: 30.5 })).toThrow(/whole years/)
    expect(() => need({ spending: 0 })).toThrow(/spend/)
  })
})

describe('NPS', () => {
  it('asks for the pension share of the rules', () => {
    expect(leastAnnuity(800_000, 'other')).toBe(0)
    expect(leastAnnuity(800_000, 'government')).toBe(0)
    // ₹6 lakh is more than the usual 60% here, and less than the usual 80%.
    expect(leastAnnuity(900_000, 'government')).toBeCloseTo(1 / 3, 12)
    expect(leastAnnuity(900_000, 'other')).toBe(0.2)
    expect(leastAnnuity(1_200_000, 'government')).toBe(0.4)
    expect(leastAnnuity(1_200_000, 'other')).toBe(0.2)
    expect(leastAnnuity(1_200_001, 'other')).toBe(0.2)
    expect(leastAnnuity(1_200_001, 'government')).toBe(0.4)
  })

  it('splits the money and works out the pension', () => {
    const plan = nps({ monthly: 0, balance: 10_000_000, annualReturn: 0, age: 59 })
    expect(plan).toMatchObject({ corpus: 10_000_000, annuity: 4_000_000, lump: 6_000_000, taxFree: 6_000_000 })
    expect(plan.pension).toBeCloseTo(20_000, 6)
    expect(plan.pensionToday).toBeCloseTo(20_000 / 1.06, 6)
  })

  it('uses the least share when less was asked for, and marks what may be taxed', () => {
    const plan = nps({ annuityPct: 0 })
    expect(plan.share).toBe(0.2)
    expect(plan.lump / plan.corpus).toBeCloseTo(0.8, 12)
    expect(plan.taxFree / plan.corpus).toBeCloseTo(0.6, 12)
    expect(nps({ annuityPct: 0, job: 'government' }).share).toBe(0.4)
    expect(nps({ annuityPct: 0, monthly: 100 })).toMatchObject({ share: 0, pension: 0 })
  })

  it('grows a balance and the payments at the yearly return', () => {
    expect(nps({ monthly: 0, balance: 100_000, age: 50 }).corpus).toBeCloseTo(100_000 * 1.09 ** 10, 4)
    const both = nps({ balance: 100_000, step: 5 })
    expect(both.rows).toHaveLength(30)
    expect(both.gains).toBeCloseTo(both.corpus - both.invested, 6)
  })

  it('explains numbers that cannot be', () => {
    expect(() => nps({ age: 60 })).toThrow(/after your age/)
    expect(() => nps({ monthly: 0 })).toThrow(/goes in/)
  })
})
