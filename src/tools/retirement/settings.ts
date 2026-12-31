import type { SettingRules } from '../../lib/prefs'
import { NPS_JOBS, type NpsJob } from '../../lib/retirement'

export const MODES = ['need', 'nps'] as const
export type Mode = (typeof MODES)[number]

export const NEED = {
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
}

export const NPS = {
  npsAge: 30,
  npsRetireAt: 60,
  npsMonthly: 5_000,
  npsStep: 5,
  npsBalance: 0,
  npsReturn: 9,
  npsJob: 'other' as NpsJob,
  npsAnnuity: 40,
  npsRate: 6,
  npsInflation: 6,
}

export const DEFAULTS = { mode: 'need' as Mode, ...NEED, ...NPS }
export type Settings = typeof DEFAULTS
export type Update = (patch: Partial<Settings>) => void

const AMOUNT = { min: 0, max: 1e12 }
const RATE = { min: 0, max: 30 }
const AGE = { min: 0, max: 110 }

export const RULES: SettingRules<Settings> = {
  mode: [...MODES],
  age: AGE,
  retireAt: AGE,
  until: { min: 1, max: 120 },
  spending: AMOUNT,
  income: AMOUNT,
  inflation: RATE,
  returnBefore: RATE,
  returnAfter: RATE,
  savings: AMOUNT,
  investing: AMOUNT,
  step: RATE,
  npsAge: { min: 0, max: 84 },
  npsRetireAt: { min: 60, max: 85 },
  npsMonthly: AMOUNT,
  npsStep: RATE,
  npsBalance: AMOUNT,
  npsReturn: RATE,
  npsJob: [...NPS_JOBS],
  npsAnnuity: { min: 0, max: 100 },
  npsRate: RATE,
  npsInflation: RATE,
}
