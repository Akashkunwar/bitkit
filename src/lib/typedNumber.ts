import { plainDigits } from './digits'
import { parseExact, toNumber, type Exact } from './exact'
import type { Language } from './i18n'

/** 1,00,000 or 100,000: commas that group digits, with a point for decimals. 0,125 is no such number. */
const GROUPED = /^[+-]?[1-9]\d{0,2}(?:,\d{2,3})*,\d{3}(?:\.\d*)?$/

/**
 * A number as people type or paste it: 1,00,000 or 100,000, ₹ 1200.50, Rs 500/-,
 * −3 or १२०. Null when it is not a number, or when a comma could be a decimal
 * one, as in 12,5: a wrong answer is worse than a question.
 */
export function readTyped(typed: string): Exact | null {
  let text = plainDigits(typed)
    .replace(/[−–]/g, '-')
    // Between digits these come from a number some program has grouped.
    .replace(/(?<=\d)[\u00a0\u202f\u2009](?=\d{3})/g, '')
    .trim()
    // 500/- is how many people in India end an amount.
    .replace(/\/-?$/, '')
    .trim()
  text = text.replace(/^([+-]?)\s*(?:[₹$€£¥]|rs\.?|inr)\s*(?=[\d.+-])/i, '$1')
  if (text.includes(',')) {
    if (!GROUPED.test(text)) return null
    text = text.replace(/,/g, '')
  }
  return parseExact(text)
}

/** The same as an ordinary number, or NaN. */
export function typedNumber(typed: string): number {
  const value = readTyped(typed)
  return value ? toNumber(value) : Number.NaN
}

/** What to say when a box holds something readTyped cannot read. */
export function unreadWords(typed: string, language: Language): string {
  if (/\d,\d/.test(typed))
    return language === 'hi' ? 'दशमलव के लिए बिंदु लिखें, जैसे 12.5।' : 'Use a point for decimals, as in 12.5.'
  return language === 'hi' ? 'सिर्फ़ संख्या लिखें, जैसे 1,00,000।' : 'Type a number, such as 1,00,000.'
}

/** Puts a minus in front of what is typed, or takes it away. The number pad of an iPhone has no minus key. */
export function flipSign(text: string): string {
  const minus = /^\s*[-−–]\s*/
  return minus.test(text) ? text.replace(minus, '') : `-${text.replace(/^\s*\+?\s*/, '')}`
}
