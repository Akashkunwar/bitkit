import { MoneyError } from './moneyError'

/** The first ones in the list: the currencies people in India change most. */
const COMMON = 'INR USD EUR GBP AED SAR JPY CNY AUD CAD SGD CHF'.split(' ')

/** Every currency of ISO 4217 that is money people pay with today. */
const OTHERS = `
AFN ALL AMD AOA ARS AWG AZN BAM BBD BDT BHD BIF BMD BND BOB BRL BSD BTN BWP BYN BZD CDF CLP COP CRC CUP CVE CZK
DJF DKK DOP DZD EGP ERN ETB FJD FKP GEL GHS GIP GMD GNF GTQ GYD HKD HNL HTG HUF IDR ILS IQD IRR ISK JMD JOD KES KGS
KHR KMF KPW KRW KWD KYD KZT LAK LBP LKR LRD LSL LYD MAD MDL MGA MKD MMK MNT MOP MRU MUR MVR MWK MXN MYR MZN NAD NGN
NIO NOK NPR NZD OMR PAB PEN PGK PHP PKR PLN PYG QAR RON RSD RUB RWF SBD SCR SDG SEK SHP SLE SOS SRD SSP STN SYP SZL
THB TJS TMT TND TOP TRY TTD TWD TZS UAH UGX UYU UZS VES VND VUV WST XAF XCD XCG XOF XPF YER ZAR ZMW ZWG`
  .trim()
  .split(/\s+/)

export const EXCHANGE_CODES = [...COMMON, ...OTHERS]

export type Currency = {
  code: string
  name: string
  /** Everything a search may match, in small letters. */ find: string
}

/** Too new for the name lists of some browsers. */
const NEW_NAMES: Record<string, [string, string]> = {
  SLE: ['Sierra Leonean Leone', 'सिएरा लियोन लियोन'],
  XCG: ['Caribbean guilder', 'कैरिबियन गिल्डर'],
  ZWG: ['Zimbabwe Gold', 'ज़िंबाब्वे गोल्ड'],
}

/** Countries that pay with a currency not named after them, so that Germany finds the euro. */
const ALSO_USED_IN: Record<string, string> = {
  AUD: 'KI NR TV',
  CHF: 'LI',
  EUR: 'AD AT BE BG CY DE EE ES FI FR GR HR IE IT LT LU LV MC ME MT NL PT SI SK SM VA XK',
  ILS: 'PS',
  USD: 'EC FM MH PA PR PW SV TL',
  XAF: 'CF CG CM GA GQ TD',
  XCD: 'AG DM GD KN LC VC',
  XCG: 'CW SX',
  XOF: 'BF BJ CI GW ML NE SN TG',
  XPF: 'NC PF WF',
}

/** What people call a place when it is not the official name. */
const EVERYDAY: Record<string, string> = {
  AED: 'uae dubai abu dhabi यूएई दुबई अबू धाबी',
  EUR: 'europe holland यूरोप',
  GBP: 'uk england britain scotland london यूके इंग्लैंड ब्रिटेन लंदन',
  USD: 'usa america अमेरिका अमरीका',
}

const namesIn = (language: string, type: 'currency' | 'region') => {
  const names = new Intl.DisplayNames([language], { type, fallback: 'none' })
  return (code: string) => names.of(code) ?? ''
}

/** What each currency is called, from the browser's own lists. Both languages can be searched, and so can the country. */
export function currencies(language: 'en' | 'hi'): Currency[] {
  const [en, hi] = [namesIn('en', 'currency'), namesIn('hi', 'currency')]
  const [inEnglish, inHindi] = [namesIn('en', 'region'), namesIn('hi', 'region')]
  return EXCHANGE_CODES.map((code) => {
    const [english, hindi] = [en(code) || NEW_NAMES[code]?.[0] || '', hi(code) || NEW_NAMES[code]?.[1] || '']
    // The first two letters are the country, apart from the shared ones that start with X.
    const places = [...(code.startsWith('X') ? [] : [code.slice(0, 2)]), ...(ALSO_USED_IN[code]?.split(' ') ?? [])]
    return {
      code,
      name: (language === 'hi' ? hindi : english) || code,
      find: [code, english, hindi, ...places.flatMap((place) => [inEnglish(place), inHindi(place)]), EVERYDAY[code]]
        .join(' ')
        .toLowerCase(),
    }
  })
}

/** A name that starts with the typed words comes before one that only has them inside. */
export function findCurrencies(list: Currency[], typed: string): Currency[] {
  const words = typed.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return list
  const rank = ({ code, find }: Currency) =>
    code.toLowerCase() === words[0] ? 0 : ` ${find}`.includes(` ${words[0]}`) ? 1 : 2
  return list
    .filter(({ find }) => words.every((word) => find.includes(word)))
    .map((currency) => ({ currency, at: rank(currency) }))
    .sort((a, b) => a.at - b.at)
    .map(({ currency }) => currency)
}

/** A rate as it was last typed or fetched. `day` is the day it was typed, or the day the source gives. */
export type SavedRate = { rate: number; day: string; from: 'typed' | 'fetched' }
/** Kept by pair, as USD/INR: how many INR one USD is. */
export type SavedRates = Record<string, SavedRate>

export const RATES_KEY = 'exchange-rates'

const pairKey = (from: string, to: string) => `${from}/${to}`

export function isSavedRate(value: unknown): value is SavedRate {
  const entry = value as SavedRate | null
  return (
    typeof entry === 'object' &&
    entry !== null &&
    typeof entry.rate === 'number' &&
    entry.rate > 0 &&
    Number.isFinite(entry.rate) &&
    /^\d{4}-\d{2}-\d{2}$/.test(entry.day) &&
    (entry.from === 'typed' || entry.from === 'fetched')
  )
}

export function readRates(stored: unknown): SavedRates {
  if (typeof stored !== 'object' || stored === null || Array.isArray(stored)) return {}
  return Object.fromEntries(Object.entries(stored).filter(([, entry]) => isSavedRate(entry)))
}

/** The rate kept for a pair, also when it was typed the other way round. */
export function savedRate(rates: SavedRates, from: string, to: string): SavedRate | null {
  const straight = rates[pairKey(from, to)]
  if (straight) return straight
  const back = rates[pairKey(to, from)]
  // Eight figures are enough to pay with, and the rate as it was typed is still there for the way back.
  return back ? { ...back, rate: Number(inverseRate(back.rate).toPrecision(8)) } : null
}

/** One rate for each pair, whichever way round. Null takes it out. */
export function keepRate(rates: SavedRates, from: string, to: string, entry: SavedRate | null): SavedRates {
  const others = Object.entries(rates).filter(([key]) => key !== pairKey(from, to) && key !== pairKey(to, from))
  return Object.fromEntries(entry ? [...others, [pairKey(from, to), entry]] : others)
}

export function convertAmount(amount: number, rate: number): number {
  if (!Number.isFinite(amount)) throw new MoneyError('Type an amount, such as 1,000.', 'राशि लिखें, जैसे 1,000।')
  if (!(rate > 0) || !Number.isFinite(rate)) {
    throw new MoneyError('Type a rate above zero.', 'शून्य से बड़ी दर लिखें।')
  }
  return amount * rate
}

export function inverseRate(rate: number): number {
  if (!(rate > 0) || !Number.isFinite(rate)) throw new MoneyError('Type a rate above zero.', 'शून्य से बड़ी दर लिखें।')
  return 1 / rate
}

/**
 * The rate to put in the box after swapping, written so that swapping again
 * brings back the rate that was typed: 83.12 stays 83.12, not 83.119999.
 */
export function swappedRate(rate: number): number {
  const inverse = inverseRate(rate)
  const short = Number(inverse.toPrecision(12))
  return Math.abs(1 / short - rate) < rate * 1e-14 ? short : Number(inverse.toPrecision(15))
}

/** Cents for everyday sums, and at least four figures below 1, so 0.0117 US dollars is not shown as 0.01. */
export function formatAmount(value: number, code: string, locale: string): string {
  const abs = Math.abs(value)
  const small = abs > 0 && abs < 1 ? 3 - Math.floor(Math.log10(abs)) : 2
  const cents = new Intl.NumberFormat('en', { style: 'currency', currency: code }).resolvedOptions()
  const places = cents.minimumFractionDigits ?? 2
  const maximumFractionDigits = Math.min(20, Math.max(2, places, small))
  const minimumFractionDigits = Math.min(places, maximumFractionDigits)
  return `${new Intl.NumberFormat(locale, { minimumFractionDigits, maximumFractionDigits }).format(value)} ${code}`
}
