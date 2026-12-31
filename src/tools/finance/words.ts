import { showNumber } from '../../lib/numberStyle'

export type Words = (en: string, hi: string) => string

/** "3 years 6 months" for a number of months. */
export function termText(months: number, L: Words): string {
  const whole = Math.max(0, Math.round(months))
  const years = Math.floor(whole / 12)
  const rest = whole % 12
  const parts = [
    years ? L(`${years} ${years === 1 ? 'year' : 'years'}`, `${years} साल`) : '',
    rest || !years ? L(`${rest} ${rest === 1 ? 'month' : 'months'}`, `${rest} महीने`) : '',
  ]
  return parts.filter(Boolean).join(' ')
}

/** "2.5 times" for how much an amount has grown. */
export function timesText(times: number, L: Words): string {
  const shown = showNumber(times, { maximumFractionDigits: 2 })
  return L(`${shown} times`, `${shown} गुना`)
}
