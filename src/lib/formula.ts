import { plainDigits } from './digits'
import { showNumber } from './numberStyle'

export type FormulaField = {
  id: string
  label: string
  placeholder?: string
  sample?: string
  area?: boolean
  /** Takes words, or signs such as : and /, so a phone shows its full keyboard. */
  text?: boolean
  /** A number that may be below zero: the number pad, with a ± button beside the box on a phone. */
  signed?: boolean
  /** Offered while typing in a text field. */
  suggest?: string[]
  /** Renders a date input. */
  date?: boolean
  options?: { value: string; label: string }[]
}

export type FormulaResult = {
  label: string
  value: string
  /** What the copy button copies, when that is not the value as shown. */
  copy?: string
}

export type Formula = {
  id: string
  label: string
  hint: string
  fields: FormulaField[]
  run: (raw: Record<string, string>) => FormulaResult[]
}

export function readNumber(raw: string | undefined, label: string): number {
  const text = plainDigits(String(raw ?? ''))
    .replace(/,/g, '')
    .trim()
  // Number('') is 0, and an empty box is not a zero.
  const n = text ? Number(text) : NaN
  if (!Number.isFinite(n)) throw new Error(`Enter a number for ${label}.`)
  return n
}

/**
 * An amount of money: every digit, and paise when there are any. 1,79,08,47,697 and never 1.7908e+9.
 */
export function formatMoney(value: number): string {
  if (!Number.isFinite(value)) return '—'
  if (Math.abs(value) >= 1e21) return formatQuantity(value)
  const cents = Math.abs(value * 100 - Math.round(value) * 100) >= 0.5
  const text = showNumber(value, { minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: 2 })
  // Less than half a paisa below zero is zero.
  return text === '-0' ? '0' : text
}

/** What to copy: a lone number goes without its commas, so a spreadsheet can add it up. */
export function copyableValue({ value, copy }: FormulaResult): string {
  return copy ?? (/^-?\d{1,3}(?:,\d{2,3})+(?:\.\d+)?$/.test(value) ? value.replace(/,/g, '') : value)
}

/**
 * Stable, readable quantity. Whole-number digits are never dropped up to 1e15,
 * so a sum of 1,77,00,00,000 does not turn into 1.77e+9; beyond that, and below
 * 0.0001, the value takes scientific form. Small quantities keep four figures:
 * 0.004653 per gram is not 0.0047. Money asks for 2 decimals and gets 2.
 */
export function formatQuantity(value: number, digits = 4): string {
  if (!Number.isFinite(value)) return '—'
  const abs = Math.abs(value)
  if (abs !== 0 && (abs < 0.0001 || abs >= 1e15)) {
    return value.toExponential(4)
  }
  const places = digits > 2 && abs !== 0 && abs < 1 ? Math.max(digits, 3 - Math.floor(Math.log10(abs))) : digits
  return showNumber(value, { maximumFractionDigits: places })
}

export function samplesOf(formula: Formula): Record<string, string> {
  const raw: Record<string, string> = {}
  for (const field of formula.fields) if (field.sample !== undefined) raw[field.id] = field.sample
  return raw
}
