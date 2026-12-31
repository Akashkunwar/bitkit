import { describe, expect, it } from 'vitest'
import { JOB_HELP } from '../content/jobHelp'
import { JOB_HELP_HI } from '../content/jobHelpHi'
import { exact } from '../lib/exact'
import { compound, emi, sip } from '../lib/finance'
import { gratuity } from '../lib/gratuity'
import { gstBill, readAmount, rupees } from '../lib/gst'
import { ASIAN_BANDS, bandFor, bmi, BMI_BANDS, bmiText } from '../lib/health'
import { inHand } from '../lib/inHand'
import { stepUpSip } from '../lib/invest'
import { npsPlan } from '../lib/retirement'
import { percentChange, percentOf, whatPercent } from '../lib/units'
import { xirr } from '../lib/xirr'
import { IN_HAND } from '../tools/salary/settings'

/** Each example's own numbers, worked out by the code the page opens. */
const whole = (value: number) => rupees(readAmount(String(Math.round(value)))!).replace('.00', '')

const home = emi(1_000_000, 8.5, 240)
const fund = sip(10_000, 12, 10)
const deposit = (often: 'quarterly' | 'yearly') => compound(100_000, 7, 5, often).value
const added = gstBill(exact(1000), exact(18), { inside: false, sameState: true })
const taken = gstBill(exact(1180), exact(18), { inside: true, sameState: true })
const dated = xirr([
  { day: '2025-01-01', way: 'in', amount: 100_000 },
  { day: '2025-07-01', way: 'in', amount: 50_000 },
  { day: '2026-01-01', way: 'out', amount: 165_000 },
])
const pay = inHand(IN_HAND)
const leaving = (months: number) =>
  gratuity({ basic: 40_000, total: 0, years: 7, months, kind: 'regular', forced: false }).amount
const nps = npsPlan({
  ...{ age: 30, retireAt: 60, monthly: 5_000, step: 0, balance: 0, annualReturn: 9 },
  ...{ job: 'other' as const, annuityPct: 40, annuityRate: 6, inflation: 6 },
})
const plain = (value: Parameters<typeof rupees>[0]) => rupees(value).replace('.00', '')

const WORKED: Record<string, string[]> = {
  '/emi-calculator': [whole(home.emi), whole(home.totalPayment), whole(home.totalInterest), '0.0070833', '5.4412'],
  '/sip-calculator': [whole(fund.value), whole(fund.invested), whole(fund.gains), (1.01 ** 120).toFixed(4)],
  '/xirr-calculator': [
    `${(dated.rate * 100).toFixed(2)}%`,
    whole(100_000 * (1 + dated.rate)),
    whole(50_000 * (1 + dated.rate) ** (184 / 365)),
  ],
  '/in-hand-salary-calculator': [
    ...[IN_HAND.ctc, pay.basic, pay.employerPf, pay.gratuity, pay.gross].map(whole),
    ...[pay.professionalTax, pay.yearly, pay.monthly].map(whole),
  ],
  '/gratuity-calculator': [whole(leaving(0)), whole(leaving(8))],
  '/nps-calculator': [nps.invested, nps.corpus, nps.lump, nps.annuity, nps.pension, nps.pensionToday].map(whole),
  '/compound-interest-calculator': [
    whole(deposit('quarterly')),
    whole(deposit('quarterly') - 100_000),
    whole(deposit('yearly')),
    (1.0175 ** 20).toFixed(5),
  ],
  '/gst-calculator': [plain(added.tax), plain(added.half!), plain(added.total), plain(taken.tax), plain(taken.base)],
  '/percentage-calculator': [
    String(percentOf(exact(18), exact(1000)).n),
    `${whatPercent(exact(180), exact(1000)).n}%`,
    `${percentChange(exact(80), exact(100)).n}%`,
  ],
  '/bmi-calculator': [bmiText(bmi(70, 170), BMI_BANDS)],
}

describe('the calculators with a page of their own', () => {
  it('show an example that is what the calculator says', () => {
    for (const [path, numbers] of Object.entries(WORKED)) {
      for (const help of [JOB_HELP[path], JOB_HELP_HI[path]]) {
        const example = help.formula?.example.join(' ') ?? ''
        for (const number of numbers) expect(example, path).toContain(number)
      }
    }
    for (const help of [JOB_HELP['/sip-calculator'], JOB_HELP_HI['/sip-calculator']]) {
      expect(JSON.stringify(help.questions)).toContain(whole(stepUpSip(10_000, 0, 12, 10, 'exact').value))
    }
    expect(bandFor(bmi(70, 170), BMI_BANDS).label).toBe('Healthy')
    expect(bandFor(bmi(70, 170), ASIAN_BANDS).label).toBe('Overweight')
  })

  it('say the same in both languages', () => {
    for (const path of Object.keys(WORKED)) {
      const [en, hi] = [JOB_HELP[path].formula!, JOB_HELP_HI[path].formula!]
      expect(hi.example.length, path).toBe(en.example.length)
      expect(hi.sum.length, path).toBe(en.sum.length)
      expect(hi.letters?.length, path).toBe(en.letters?.length)
    }
  })
})
