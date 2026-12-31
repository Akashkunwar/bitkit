import { getPref, updatePref } from './db'
import { oneOf, usableSettings, type SettingRules } from './prefs'
import { RENT_CITIES, TAX_YEARS, type AgeBand, type RentCity, type TaxYear } from './tax'

/** What the income-tax page remembers. */
export const TAX_DEFAULTS = {
  gross: 1_275_000,
  basic: 600_000,
  hra: 0,
  rent: 0,
  oldDeductions: 150_000,
  age: 'below60' as AgeBand,
  resident: true,
  salaried: true,
}

/** Added after the page got an address of its own; kept apart so that older links still open. */
export const TAX_MORE = {
  year: TAX_YEARS[0] as TaxYear,
  city: 'first' as RentCity,
}

/** The deductions by section, added later still. */
export const TAX_SECTIONS = {
  /** −1 until 80C has a number of its own: then `oldDeductions` still holds everything together, as it used to. */
  c80: -1,
  ownNps: 0,
  health: 0,
  parentsHealth: 0,
  parentsSenior: false,
  homeLoan: 0,
  professionalTax: 0,
  employerNps: 0,
  government: false,
}

export const TAX_ALL = { ...TAX_DEFAULTS, ...TAX_MORE, ...TAX_SECTIONS }
export type TaxSettings = typeof TAX_ALL

const AMOUNT = { min: 0, max: 1e12 }

export const TAX_RULES: SettingRules<TaxSettings> = {
  gross: AMOUNT,
  basic: AMOUNT,
  hra: AMOUNT,
  rent: AMOUNT,
  oldDeductions: AMOUNT,
  c80: { min: -1, max: 1e12 },
  ownNps: AMOUNT,
  health: AMOUNT,
  parentsHealth: AMOUNT,
  homeLoan: AMOUNT,
  professionalTax: AMOUNT,
  employerNps: AMOUNT,
  age: oneOf<AgeBand>({ below60: 1, senior: 1, super: 1 }),
  year: [...TAX_YEARS],
  city: [...RENT_CITIES],
}

/**
 * One amount used to stand for every old-regime deduction. Until 80C is typed on
 * its own, the part of that amount that fits the limit of 80C is shown there and
 * the rest as other deductions, so an earlier visit or link gives the same tax.
 */
export function splitDeductions({ c80, oldDeductions }: Pick<TaxSettings, 'c80' | 'oldDeductions'>) {
  if (c80 >= 0) return { c80, oldDeductions }
  const first = Math.min(oldDeductions, 150_000)
  return { c80: first, oldDeductions: oldDeductions - first }
}

/** The numbers as the old tab on the finance page kept them. Null when it never did. */
export function fromFinance(stored: unknown): Partial<TaxSettings> | null {
  if (!stored || typeof stored !== 'object' || !Object.hasOwn(stored, 'gross')) return null
  const { metro } = stored as { metro?: unknown }
  return { ...usableSettings(stored, TAX_ALL, TAX_RULES), city: metro === false ? 'other' : 'first' }
}

/**
 * Income tax used to be a tab of the finance page and was saved with it. Copies
 * its numbers to the page of its own, once, and returns them when it did.
 */
export async function moveTaxSettings(): Promise<Partial<TaxSettings> | null> {
  try {
    const old = fromFinance(await getPref<unknown>('tool-settings:finance', null))
    if (!old) return null
    let moved = false
    await updatePref<Partial<TaxSettings> | null>('tool-settings:incometax', null, (now) => {
      moved = now === null
      return now ?? old
    })
    return moved ? old : null
  } catch {
    // Without storage there is nothing to bring along.
    return null
  }
}
