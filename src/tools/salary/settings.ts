import { JOB_KINDS, type JobKind } from '../../lib/gratuity'
import { PF_WAYS, type PfWay } from '../../lib/inHand'
import type { SettingRules } from '../../lib/prefs'
import { RENT_CITIES, type RentCity } from '../../lib/tax'

/** What the two tabs about jobs in India remember. */
export const IN_HAND = {
  ctc: 1_200_000,
  basicPct: 50,
  hraPct: 40,
  bonus: 0,
  pf: 'limit' as PfWay,
  pfInside: true,
  gratuityInside: true,
  insurance: 0,
  npsPct: 0,
  professionalTax: 2_400,
  otherMonthly: 0,
  regime: 'new' as 'new' | 'old',
  rent: 0,
  city: 'first' as RentCity,
  savings80c: 0,
  health: 0,
  homeLoan: 0,
  otherDeductions: 0,
}

export const GRATUITY = {
  gBasic: 40_000,
  gTotal: 80_000,
  gYears: 7,
  gMonths: 0,
  gKind: 'regular' as JobKind,
  gForced: false,
}

export const INDIA = { ...IN_HAND, ...GRATUITY }
export type IndiaSettings = typeof INDIA
export type UpdateIndia = (patch: Partial<IndiaSettings>) => void

const AMOUNT = { min: 0, max: 1e12 }
const PERCENT = { min: 0, max: 100 }

export const INDIA_RULES: SettingRules<IndiaSettings> = {
  ctc: AMOUNT,
  basicPct: PERCENT,
  hraPct: PERCENT,
  bonus: AMOUNT,
  pf: [...PF_WAYS],
  insurance: AMOUNT,
  npsPct: PERCENT,
  professionalTax: { min: 0, max: 2_500 },
  otherMonthly: AMOUNT,
  regime: ['new', 'old'],
  rent: AMOUNT,
  city: [...RENT_CITIES],
  savings80c: AMOUNT,
  health: AMOUNT,
  homeLoan: AMOUNT,
  otherDeductions: AMOUNT,
  gBasic: AMOUNT,
  gTotal: AMOUNT,
  gYears: { min: 0, max: 60 },
  gMonths: { min: 0, max: 11 },
  gKind: [...JOB_KINDS],
}
