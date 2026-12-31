import { useCallback, useState } from 'react'
import type { MoneyFormat } from './finance'
import { moneyLocale } from './numberStyle'
import { deviceRegion } from './region'

/**
 * The currency every money tool starts in. It comes from the device, and once
 * the visitor picks another one in any tool, the others start in that one too.
 */

export const CURRENCY_KEY = 'bitkit-currency'

const OF_REGION: Record<string, string> = {
  IN: 'INR',
  US: 'USD',
  GB: 'GBP',
  AE: 'AED',
  SG: 'SGD',
  AU: 'AUD',
  CA: 'CAD',
  CH: 'CHF',
  SA: 'SAR',
  JP: 'JPY',
  CN: 'CNY',
}
const EURO = 'AT BE CY DE EE ES FI FR GR HR IE IT LT LU LV MT NL PT SI SK'
for (const region of EURO.split(' ')) OF_REGION[region] = 'EUR'

export type MoneyChoice = MoneyFormat & { symbol: string; label: { en: string; hi: string } }

const choice = (locale: string, currency: string, symbol: string, en: string, hi: string): MoneyChoice => ({
  locale,
  currency,
  symbol,
  label: { en: `${symbol.trim()} ${en}`, hi: `${symbol.trim()} ${hi}` },
})

/** What the calculators offer. */
export const MONEY: Record<string, MoneyChoice> = {
  INR: choice('en-IN', 'INR', '₹', 'Rupee', 'रुपया'),
  USD: choice('en-US', 'USD', '$', 'US dollar', 'अमेरिकी डॉलर'),
  EUR: choice('en-IE', 'EUR', '€', 'Euro', 'यूरो'),
  GBP: choice('en-GB', 'GBP', '£', 'Pound', 'पाउंड'),
  AED: choice('en-AE', 'AED', 'AED ', 'Dirham', 'दिरहम'),
  SGD: choice('en-SG', 'SGD', 'S$', 'Singapore dollar', 'सिंगापुर डॉलर'),
  AUD: choice('en-US', 'AUD', 'A$', 'Australian dollar', 'ऑस्ट्रेलियाई डॉलर'),
  CAD: choice('en-US', 'CAD', 'CA$', 'Canadian dollar', 'कनाडाई डॉलर'),
  NONE: { locale: 'en-US', currency: null, symbol: '', label: { en: 'No symbol', hi: 'बिना चिह्न' } },
}

export const MONEY_CODES = Object.keys(MONEY)

/** The chosen currency, ready for `formatMoney`. Digits follow the setting in Data & settings. */
export function moneyFormat(code: string): MoneyChoice {
  const found = MONEY[code] ?? MONEY.USD
  return { ...found, locale: moneyLocale(found.locale) }
}

function savedCurrency(): string | null {
  try {
    return localStorage.getItem(CURRENCY_KEY)
  } catch {
    return null
  }
}

export function saveCurrency(code: string): void {
  try {
    localStorage.setItem(CURRENCY_KEY, code)
  } catch {
    /* private mode */
  }
}

/** The one to start in, out of those a tool knows. */
export function startCurrency(codes: readonly string[]): string {
  const wanted = [savedCurrency(), OF_REGION[deviceRegion() ?? ''], 'USD']
  return wanted.find((code) => code && codes.includes(code)) ?? codes[0]
}

/** For tools with a box for the sign instead of a menu. */
export const startSymbol = (): string => MONEY[startCurrency(MONEY_CODES.filter((code) => code !== 'NONE'))].symbol

export function saveSymbol(typed: string): void {
  const code = MONEY_CODES.find((item) => MONEY[item].symbol && MONEY[item].symbol.trim() === typed.trim())
  if (code) saveCurrency(code)
}

/**
 * State for a currency menu. `set` is for the visitor's own choice and is
 * remembered for every tool; `show` is for a shared link and is not.
 */
export function useCurrency(codes: readonly string[]) {
  const [code, show] = useState(() => startCurrency(codes))
  const set = useCallback((next: string) => {
    show(next)
    saveCurrency(next)
  }, [])
  return { code, set, show }
}
