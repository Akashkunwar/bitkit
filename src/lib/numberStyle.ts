import { useSyncExternalStore } from 'react'
import { deviceRegion } from './region'

/**
 * One way to write numbers and dates in every tool. India and its neighbours
 * group digits as 10,00,000 and most others as 1,000,000, so it follows the
 * device until the visitor chooses in Data & settings.
 */

export const NUMBER_STYLES = ['auto', 'indian', 'international'] as const
export type NumberStyle = (typeof NUMBER_STYLES)[number]

export const NUMBER_STYLE_KEY = 'bitkit-numbers'

/** Where lakh and crore are everyday words. */
const LAKHS = new Set(['IN', 'PK', 'BD', 'NP', 'LK', 'BT'])

const listeners = new Set<() => void>()

export function numberStyle(): NumberStyle {
  if (typeof window === 'undefined') return 'auto'
  try {
    const saved = localStorage.getItem(NUMBER_STYLE_KEY)
    return NUMBER_STYLES.find((style) => style === saved) ?? 'auto'
  } catch {
    return 'auto'
  }
}

export function setNumberStyle(style: NumberStyle): void {
  try {
    if (style === 'auto') localStorage.removeItem(NUMBER_STYLE_KEY)
    else localStorage.setItem(NUMBER_STYLE_KEY, style)
  } catch {
    /* private mode */
  }
  for (const listener of listeners) listener()
}

export function useNumberStyle(): NumberStyle {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      window.addEventListener('storage', listener)
      return () => {
        listeners.delete(listener)
        window.removeEventListener('storage', listener)
      }
    },
    numberStyle,
    () => 'auto',
  )
}

let found: { indian: boolean } | null = null

/** For `Intl`, when `showNumber` is not enough. */
export function numberLocale(): 'en-IN' | 'en-US' {
  const style = numberStyle()
  if (style !== 'auto') return style === 'indian' ? 'en-IN' : 'en-US'
  found ??= { indian: LAKHS.has(deviceRegion() ?? '') }
  return found.indian ? 'en-IN' : 'en-US'
}

/**
 * The way to write an amount of money. Rupees are grouped in lakhs and dollars
 * in millions, whatever the device, unless the visitor chose one for all.
 */
export function moneyLocale(ofCurrency: string): string {
  const style = numberStyle()
  if (style === 'indian') return 'en-IN'
  return style === 'international' && ofCurrency === 'en-IN' ? 'en-US' : ofCurrency
}

const formats = new Map<string, Intl.NumberFormat>()

/** 1234567.8 as "12,34,567.8" or "1,234,567.8". Up to three decimals, unless `options` say otherwise. */
export function showNumber(value: number | bigint, options?: Intl.NumberFormatOptions): string {
  const locale = numberLocale()
  const key = locale + (options ? JSON.stringify(options) : '')
  let format = formats.get(key)
  if (!format) {
    format = new Intl.NumberFormat(locale, options)
    formats.set(key, format)
  }
  return format.format(value)
}

/** For `Intl` and `toLocaleDateString`: the visitor's language, in the order of day and month they know. */
export function dateLocale(language = 'en'): string {
  if (language === 'hi') return 'hi-IN'
  if (numberStyle() === 'indian') return 'en-IN'
  const region = deviceRegion()
  return region ? `en-${region}` : 'en-GB'
}

export function showDate(date: Date, options: Intl.DateTimeFormatOptions, language = 'en'): string {
  return new Intl.DateTimeFormat(dateLocale(language), options).format(date)
}
