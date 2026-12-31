/**
 * Regular investing beyond a fixed monthly amount: a rise each year, one sum
 * left alone, taking money out every month, and working back from a target.
 * Same convention as `sip`: a twelfth of the yearly return each month, money
 * goes in at the start of a month and comes out at its end.
 */
import type { GrowthResult } from './finance'
import { MoneyError } from './moneyError'

/**
 * What "12% a year" means for one month. A twelfth is 1%, which comes to 12.68%
 * after a year. Exact is 0.949%, which comes to 12% after a year. Calculators
 * use one or the other, so the same SIP shows two values.
 */
export const RATE_WAYS = ['twelfth', 'exact'] as const
export type RateWay = (typeof RATE_WAYS)[number]

/** The return of one month as a fraction: 0.01 for 1%. */
export const monthlyRate = (annualPct: number, way: RateWay = 'twelfth'): number =>
  way === 'exact' ? (1 + annualPct / 100) ** (1 / 12) - 1 : annualPct / 1200

const wholeMonths = (years: number): number => {
  const months = Math.round(years * 12)
  if (!(months >= 1)) throw new MoneyError('Enter a period of at least one month.', 'कम से कम एक महीने का समय भरें।')
  if (months > 1200) throw new MoneyError('Use a time of up to 100 years.', '100 साल तक का समय भरें।')
  return months
}

const check = (value: number): number => {
  if (Number.isFinite(value)) return value
  throw new MoneyError(
    'That grows past any number this page can show. Use a lower return or fewer years.',
    'यह रकम इतनी बड़ी हो जाती है कि दिखाई नहीं जा सकती। कम रिटर्न या कम साल भरें।',
  )
}

/** A monthly investment that goes up by `stepPct` once a year. */
export function stepUpSip(
  monthly: number,
  stepPct: number,
  annualPct: number,
  years: number,
  way: RateWay = 'twelfth',
): GrowthResult {
  if (!(monthly > 0)) throw new MoneyError('Enter a monthly amount above zero.', 'मासिक रकम शून्य से ज़्यादा भरें।')
  const months = wholeMonths(years)
  const i = monthlyRate(annualPct, way)
  let value = 0
  let invested = 0
  const yearly: GrowthResult['yearly'] = []
  for (let month = 1; month <= months; month += 1) {
    const pay = monthly * (1 + stepPct / 100) ** Math.floor((month - 1) / 12)
    invested += pay
    value = (value + pay) * (1 + i)
    if (month % 12 === 0 || month === months) yearly.push({ year: Math.ceil(month / 12), invested, value })
  }
  check(value)
  return { invested, value, gains: value - invested, yearly }
}

/** One sum, left alone. The return is for a whole year, so 12% is exactly 12% after one. */
export function lumpsum(amount: number, annualPct: number, years: number): GrowthResult {
  if (!(amount > 0)) throw new MoneyError('Enter an amount above zero.', 'रकम शून्य से ज़्यादा भरें।')
  wholeMonths(years)
  const at = (t: number) => amount * (1 + annualPct / 100) ** t
  const yearly = Array.from({ length: Math.ceil(years) }, (_, index) => {
    const t = Math.min(index + 1, years)
    return { year: index + 1, invested: amount, value: at(t) }
  })
  const value = check(at(years))
  return { invested: amount, value, gains: value - amount, yearly }
}

export type Withdrawal = {
  taken: number
  left: number
  /** The month the money ran out in, or null if it lasted. */
  emptyAfter: number | null
  yearly: { year: number; taken: number; left: number }[]
  /** What could be taken out every month, the first year, to end at zero exactly. */
  sustainable: number
}

/** A sum that stays invested while money is taken out at the end of every month. */
export function withdrawPlan(
  start: number,
  monthly: number,
  stepPct: number,
  annualPct: number,
  years: number,
  way: RateWay = 'twelfth',
): Withdrawal {
  if (!(start > 0) || !(monthly > 0)) {
    throw new MoneyError('Enter both amounts, above zero.', 'दोनों रकम शून्य से ज़्यादा भरें।')
  }
  const months = wholeMonths(years)
  const i = monthlyRate(annualPct, way)
  const rise = (month: number) => (1 + stepPct / 100) ** Math.floor((month - 1) / 12)
  let left = start
  let taken = 0
  let emptyAfter: number | null = null
  /** What one unit of monthly money is worth today. */
  let worth = 0
  const yearly: Withdrawal['yearly'] = []
  let takenThisYear = 0
  for (let month = 1; month <= months; month += 1) {
    worth += rise(month) / (1 + i) ** month
    if (emptyAfter === null) {
      left *= 1 + i
      const out = Math.min(left, monthly * rise(month))
      left -= out
      taken += out
      takenThisYear += out
      if (left <= start * 1e-9) {
        left = 0
        if (month < months || out < monthly * rise(month) * (1 - 1e-9)) emptyAfter = month
      }
    }
    if (month % 12 === 0 || month === months) {
      yearly.push({ year: Math.ceil(month / 12), taken: takenThisYear, left })
      takenThisYear = 0
    }
  }
  check(left)
  return { taken, left, emptyAfter, yearly, sustainable: start / worth }
}

export type GoalPlan = {
  /** The target after prices have risen. */
  needed: number
  /** To invest every month, in the first year. */
  monthly: number
  /** Or once, today. */
  once: number
  plan: GrowthResult
}

/** What to invest to reach a target. `inflationPct` turns today's price into the price then. */
export function goalPlan(
  target: number,
  years: number,
  annualPct: number,
  stepPct: number,
  inflationPct: number,
  way: RateWay = 'twelfth',
): GoalPlan {
  if (!(target > 0)) throw new MoneyError('Enter a target above zero.', 'लक्ष्य की रकम शून्य से ज़्यादा भरें।')
  wholeMonths(years)
  const needed = check(target * (1 + inflationPct / 100) ** years)
  const monthly = needed / stepUpSip(1, stepPct, annualPct, years, way).value
  return {
    needed,
    monthly,
    once: needed / (1 + annualPct / 100) ** years,
    plan: stepUpSip(monthly, stepPct, annualPct, years, way),
  }
}
