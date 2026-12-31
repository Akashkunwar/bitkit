import { startCurrency, MONEY_CODES } from '../../lib/currency'
import type { ExtraEffect } from '../../lib/loan'
import { parseDate } from '../../lib/dates'
import type { SettingRules } from '../../lib/prefs'
import { MOST_MONEY, MOST_YEARS, type TimeUnit } from '../finance/settings'

export type MortgageSettings = {
  price: number
  down: number
  rate: number
  years: number
  unit: TimeUnit
  /** The day of the first payment. Empty means the first of next month. */
  start: string
  tax: number
  insurance: number
  other: number
  /** Mortgage insurance, percent of the loan a year. */
  pmi: number
  extraMonthly: number
  extraYearly: number
  /** Calendar month of the yearly extra, 0 for January. */
  extraYearlyIn: number
  extraOnce: number
  /** Empty means a year after the first payment. */
  extraOnceOn: string
  effect: ExtraEffect
  view: TimeUnit
}

const COMMON = {
  start: '',
  other: 0,
  unit: 'years' as TimeUnit,
  extraMonthly: 0,
  extraYearly: 0,
  extraYearlyIn: 3,
  extraOnce: 0,
  extraOnceOn: '',
  effect: 'sooner' as ExtraEffect,
  view: 'months' as TimeUnit,
}

/** A usual home loan where the visitor lives, so the first answer looks familiar. */
export function mortgageDefaults(): MortgageSettings {
  return startCurrency(MONEY_CODES) === 'INR'
    ? { ...COMMON, price: 5_000_000, down: 1_000_000, rate: 8.5, years: 20, tax: 0, insurance: 0, pmi: 0 }
    : { ...COMMON, price: 400_000, down: 80_000, rate: 6.5, years: 30, tax: 4_800, insurance: 1_800, pmi: 0.5 }
}

const AMOUNT = { min: 0, max: MOST_MONEY }
const day = (text: string) => text === '' || (parseDate(text)?.getFullYear() ?? 0) >= 1900

export const MORTGAGE_RULES: SettingRules<MortgageSettings> = {
  price: AMOUNT,
  down: AMOUNT,
  rate: { min: 0, max: 100 },
  years: { min: 0, max: MOST_YEARS },
  unit: ['years', 'months'],
  start: day,
  tax: AMOUNT,
  insurance: AMOUNT,
  other: AMOUNT,
  pmi: { min: 0, max: 10 },
  extraMonthly: AMOUNT,
  extraYearly: AMOUNT,
  extraYearlyIn: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
  extraOnce: AMOUNT,
  extraOnceOn: day,
  effect: ['sooner', 'smaller'],
  view: ['months', 'years'],
}
