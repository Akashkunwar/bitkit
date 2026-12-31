import type { Compounding } from '../../lib/finance'
import { COMPOUNDING } from '../../lib/finance'
import { RATE_WAYS, type RateWay } from '../../lib/invest'
import { DEFAULT_OFFERS, readOffers, writeOffers } from '../../lib/loan'
import type { SettingRules } from '../../lib/prefs'
import { EXAMPLE_FLOWS, readFlows, writeFlows } from '../../lib/xirr'

export const MODES = ['emi', 'compare', 'sip', 'compound', 'cagr', 'xirr', 'discount'] as const
export type Mode = (typeof MODES)[number]

/**
 * What the first version of this page could put in a link. A link has to hold
 * all of them to be opened, so a new setting goes in EXTRA.
 */
export const BASIC = {
  mode: 'emi' as Mode,
  loan: 1_000_000,
  loanRate: 8.5,
  loanYears: 20,
  sipMonthly: 10_000,
  sipRate: 12,
  sipYears: 10,
  principal: 100_000,
  rate: 7,
  years: 5,
  frequency: 'quarterly' as Compounding,
  cagrStart: 100_000,
  cagrEnd: 200_000,
  cagrYears: 5,
  price: 2_000,
  off1: 20,
  off2: 0,
}

export type TimeUnit = 'years' | 'months'

export const EXTRA = {
  loanUnit: 'years' as TimeUnit,
  loanFee: 0,
  /** The loans under Compare, see `writeOffers`. */
  offers: writeOffers(DEFAULT_OFFERS),
  sipStep: 0,
  lump: 100_000,
  drawFrom: 5_000_000,
  drawMonthly: 30_000,
  drawStep: 0,
  target: 10_000_000,
  inflation: 0,
}

/** Added after EXTRA had been in links for a while; kept apart so that those still open. */
export const LATER = {
  /** How a yearly return becomes a monthly one, see `monthlyRate`. */
  sipWay: 'twelfth' as RateWay,
  /** The dated amounts under XIRR, see `writeFlows`. */
  flows: writeFlows(EXAMPLE_FLOWS),
}

export const DEFAULTS = { ...BASIC, ...EXTRA, ...LATER }
export type Settings = typeof DEFAULTS
export type Update = (patch: Partial<Settings>) => void

export const MOST_MONEY = 1e12
export const MOST_YEARS = 100

const AMOUNT = { min: 0, max: MOST_MONEY }
const PERCENT = { min: 0, max: 100 }
/** The schedules list every month, so an endless loan would hang the page. */
const YEARS = { min: 0, max: MOST_YEARS }

export const RULES: SettingRules<Settings> = {
  mode: [...MODES],
  loan: AMOUNT,
  loanRate: PERCENT,
  loanYears: YEARS,
  loanUnit: ['years', 'months'],
  loanFee: AMOUNT,
  offers: (text) => readOffers(text) !== null,
  sipMonthly: AMOUNT,
  sipRate: PERCENT,
  sipYears: YEARS,
  sipStep: PERCENT,
  lump: AMOUNT,
  drawFrom: AMOUNT,
  drawMonthly: AMOUNT,
  drawStep: PERCENT,
  target: AMOUNT,
  sipWay: [...RATE_WAYS],
  flows: (text) => readFlows(text) !== null,
  inflation: PERCENT,
  principal: AMOUNT,
  rate: PERCENT,
  years: YEARS,
  frequency: Object.keys(COMPOUNDING) as Compounding[],
  cagrStart: AMOUNT,
  cagrEnd: AMOUNT,
  cagrYears: YEARS,
  price: AMOUNT,
  off1: PERCENT,
  off2: PERCENT,
}

/** The part of the settings that belongs to `sample`. */
export function pick<T extends object>(from: T, sample: Partial<T>): Partial<T> {
  return Object.fromEntries(Object.keys(sample).map((key) => [key, from[key as keyof T]])) as Partial<T>
}
