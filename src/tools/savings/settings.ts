import { OFFICIAL_RATES, PAYOUTS, type Payout, type Rhythm } from '../../lib/savings'
import { parseDate } from '../../lib/dates'
import type { SettingRules } from '../../lib/prefs'
import { MOST_MONEY } from '../finance/settings'

export const MODES = ['fd', 'rd', 'ppf', 'epf', 'ssy'] as const
export type Mode = (typeof MODES)[number]

export const DEFAULTS = {
  mode: 'fd' as Mode,
  /** The day an FD or RD is opened. Empty means today. */
  start: '',
  fdAmount: 100_000,
  fdRate: 7,
  fdYears: 1,
  fdMonths: 0,
  fdDays: 0,
  fdPayout: 'maturity' as Payout,
  rdMonthly: 5_000,
  rdRate: 6.7,
  rdMonths: 60,
  ppfBalance: 0,
  ppfPay: 150_000,
  ppfRhythm: 'yearly' as Rhythm,
  ppfYears: 15,
  ppfRate: OFFICIAL_RATES.ppf,
  epfBasic: 30_000,
  epfBalance: 0,
  epfAge: 30,
  epfRetire: 58,
  epfRaise: 5,
  epfOwn: 12,
  epfRate: OFFICIAL_RATES.epf,
  epfLimited: false,
  epfPension: true,
  ssyPay: 150_000,
  ssyRhythm: 'yearly' as Rhythm,
  ssyRate: OFFICIAL_RATES.ssy,
  ssyAge: 1,
}

export type Settings = typeof DEFAULTS
export type Update = (patch: Partial<Settings>) => void

const AMOUNT = { min: 0, max: MOST_MONEY }
const PERCENT = { min: 0, max: 100 }
const whole = (min: number, max: number) => (value: number) => Number.isInteger(value) && value >= min && value <= max
const RHYTHMS: Rhythm[] = ['yearly', 'monthly']

export const RULES: SettingRules<Settings> = {
  mode: [...MODES],
  start: (text) => text === '' || (parseDate(text)?.getFullYear() ?? 0) >= 1900,
  fdAmount: AMOUNT,
  fdRate: PERCENT,
  fdYears: whole(0, 100),
  fdMonths: whole(0, 1200),
  fdDays: whole(0, 36_500),
  fdPayout: Object.keys(PAYOUTS) as Payout[],
  rdMonthly: AMOUNT,
  rdRate: PERCENT,
  rdMonths: whole(0, 1200),
  ppfBalance: AMOUNT,
  ppfPay: AMOUNT,
  ppfRhythm: RHYTHMS,
  ppfYears: whole(0, 100),
  ppfRate: PERCENT,
  epfBasic: AMOUNT,
  epfBalance: AMOUNT,
  epfAge: whole(0, 100),
  epfRetire: whole(0, 100),
  epfRaise: PERCENT,
  epfOwn: PERCENT,
  epfRate: PERCENT,
  ssyPay: AMOUNT,
  ssyRhythm: RHYTHMS,
  ssyRate: PERCENT,
  ssyAge: whole(0, 9),
}
