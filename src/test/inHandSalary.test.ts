import { describe, expect, it } from 'vitest'
import { gratuity, type GratuityInput } from '../lib/gratuity'
import { inHand, type InHandInput } from '../lib/inHand'
import { IN_HAND } from '../tools/salary/settings'

const pay = (more: Partial<InHandInput> = {}) => inHand({ ...IN_HAND, ...more })
const job = (more: Partial<GratuityInput> = {}) =>
  gratuity({ basic: 40_000, total: 0, years: 7, months: 0, kind: 'regular', forced: false, ...more })

describe('from CTC to in hand', () => {
  it('takes off PF, gratuity and professional tax, and no income tax up to 12 lakh', () => {
    const result = pay()
    expect(result.employerPf).toBe(36_000)
    // 6,00,000 × 15 ÷ 26 ÷ 12
    expect(Math.round(result.gratuity)).toBe(28_846)
    expect(Math.round(result.gross)).toBe(1_135_154)
    expect(result.tax).toBe(0)
    expect(Math.round(result.yearly)).toBe(1_096_754)
    expect(Math.round(result.monthly)).toBe(91_396)
  })

  it('takes income tax off a larger pay', () => {
    const result = pay({ ctc: 2_400_000, pf: 'none', pfInside: false, gratuityInside: false, professionalTax: 0 })
    // 24,00,000 less 75,000: 20,000 + 40,000 + 60,000 + 80,000 + 25% of 3,25,000 = 2,81,250, and 4%.
    expect(result.tax).toBe(292_500)
    expect(result.monthly).toBeCloseTo((2_400_000 - 292_500) / 12, 6)
  })

  it('adds up, whatever is switched on', () => {
    for (const more of [
      {},
      { pf: 'full' as const, bonus: 200_000, insurance: 12_000, npsPct: 10, ctc: 3_000_000 },
      { basicPct: 30, ctc: 1_800_000, otherMonthly: 1_500 },
      { regime: 'old' as const, rent: 30_000, savings80c: 50_000, ctc: 1_800_000 },
      { pfInside: false, gratuityInside: false, ctc: 700_000 },
    ]) {
      const r = pay(more)
      const s = { ...IN_HAND, ...more }
      const inside = (s.pfInside ? r.employerPf : 0) + (s.gratuityInside ? r.gratuity : 0) + r.insurance + r.employerNps
      expect(r.basic + r.hra + r.special + r.bonus).toBeCloseTo(r.gross, 2)
      expect(r.gross + inside).toBeCloseTo(s.ctc, 2)
      expect(r.yearly + r.ownPf + r.professionalTax + r.tax + r.other).toBeCloseTo(r.gross, 2)
      expect(r.monthly * 12 + r.bonusInHand).toBeCloseTo(r.yearly, 2)
      expect(r.bonusInHand).toBeLessThanOrEqual(r.bonus)
    }
  })

  it('counts PF and gratuity on at least half of the pay', () => {
    const low = pay({ ctc: 1_800_000, basicPct: 25, pf: 'full' })
    expect(low.raised).toBe(true)
    expect(low.wages).toBeCloseTo((low.gross + low.employerPf) / 2, 2)
    expect(low.ownPf).toBeCloseTo(low.wages * 0.12, 2)
    expect(pay({ basicPct: 50 }).raised).toBe(false)
  })

  it('uses rent, PF and savings in the old regime only', () => {
    const more = { ctc: 2_000_000, rent: 40_000, savings80c: 200_000 }
    const old = pay({ ...more, regime: 'old' })
    expect(old.regimes.old.hraExemption).toBe(380_000)
    expect(old.regimes.old.deductions.find(({ id }) => id === 'c80')?.counted).toBe(150_000)
    expect(old.tax).toBe(old.regimes.old.total)
    expect(pay(more).tax).toBe(pay({ ctc: 2_000_000 }).tax)
  })

  it('taxes what an employer pays into the funds above 7.5 lakh', () => {
    const result = pay({ ctc: 20_000_000, pf: 'full' })
    expect(result.employerPf).toBe(1_200_000)
    expect(result.taxed - result.gross).toBeCloseTo(450_000, 2)
  })

  it('explains numbers that cannot be', () => {
    expect(() => pay({ ctc: 0 })).toThrow(/CTC/)
    expect(() => pay({ basicPct: 90, hraPct: 50 })).toThrow(/more than the CTC/)
    expect(() => pay({ basicPct: 0 })).toThrow(/Basic pay/)
    expect(() => pay({ otherMonthly: 200_000 })).toThrow(/More is taken off/)
  })
})

describe('gratuity', () => {
  it('is fifteen days of a 26-day month for each year', () => {
    expect(Math.round(job({ years: 10, basic: 50_000 }).amount)).toBe(288_462)
    expect(Math.round(job().amount)).toBe(161_538)
  })

  it('uses half of the whole pay when basic pay is less', () => {
    expect(Math.round(job({ basic: 40_000, total: 100_000, years: 10 }).amount)).toBe(288_462)
    expect(Math.round(job({ basic: 15_000, total: 50_000, years: 8 }).amount)).toBe(115_385)
    expect(job({ basic: 30_000, total: 60_000 }).wages).toBe(30_000)
  })

  it('counts more than six months as a year', () => {
    expect(job({ years: 7, months: 6 }).counted).toBe(7)
    expect(job({ years: 7, months: 7 }).counted).toBe(8)
  })

  it('needs five years, or one for a fixed term, or none after a death', () => {
    expect(job({ years: 4, months: 11 })).toMatchObject({ eligible: false, amount: 0, counted: 5 })
    expect(job({ years: 5 }).eligible).toBe(true)
    expect(job({ years: 2, forced: true })).toMatchObject({ eligible: true, counted: 2 })
    expect(job({ years: 1, months: 6, kind: 'fixed' })).toMatchObject({ eligible: true, counted: 1.5 })
    expect(job({ years: 0, months: 11, kind: 'fixed' }).eligible).toBe(false)
  })

  it('stops at 20 lakh', () => {
    expect(job({ basic: 300_000, years: 20 })).toMatchObject({ amount: 2_000_000, capped: true })
  })

  it('gives half a month a year where the law does not apply', () => {
    expect(job({ kind: 'outside', years: 7, months: 11 })).toMatchObject({ amount: 140_000, counted: 7 })
  })

  it('explains numbers that cannot be', () => {
    expect(() => job({ basic: 0 })).toThrow(/basic pay/)
    expect(() => job({ total: 10_000 })).toThrow(/less than the basic/)
    expect(() => job({ years: 0 })).toThrow(/how long/)
  })
})
