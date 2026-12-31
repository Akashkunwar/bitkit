import { amountInWords, formatMoney } from '../../lib/finance'
import { moneyFormat, MONEY_CODES, useCurrency } from '../../lib/currency'
import { useI18n } from '../../lib/i18n'
import { useNumberStyle } from '../../lib/numberStyle'

export type Money = {
  code: string
  symbol: string
  /** The locale digits are grouped in. */
  locale: string
  show: (value: number) => string
  /** With paise or cents always, for a price at the till. */
  exact: (value: number) => string
  /** "12.5 lakh", or an empty string for a small amount. */
  words: (value: number) => string
}

/**
 * Banks quote loans and deposits in whole rupees, and in dollars and cents
 * elsewhere. A few rupees still show their paise, so a small amount is not ₹0.
 */
export function shownDigits(code: string, value: number): number {
  if (code !== 'INR') return 2
  return Math.abs(value) < 100 && Math.round(value * 100) % 100 !== 0 ? 2 : 0
}

/** Ways to write an amount in one currency, following the number style in Data & settings. */
export function useMoney(code: string): Money {
  const { language } = useI18n()
  useNumberStyle()
  const format = moneyFormat(code)
  return {
    code,
    symbol: format.symbol,
    locale: format.locale,
    show: (value) => formatMoney(value, format, shownDigits(code, value)),
    exact: (value) => formatMoney(value, format, 2),
    words: (value) => amountInWords(value, format.locale, language),
  }
}

/** The currency menu's state together with the ways to write in it. */
export function useMoneyMenu() {
  const currency = useCurrency(MONEY_CODES)
  return { currency, money: useMoney(currency.code) }
}
