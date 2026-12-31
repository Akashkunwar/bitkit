import { exact, toMoney, type Exact } from './exact'

export type WordScale = 'indian' | 'international'

const ONES = [
  'zero',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
  'thirteen',
  'fourteen',
  'fifteen',
  'sixteen',
  'seventeen',
  'eighteen',
  'nineteen',
]

const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']

function underThousand(n: number): string {
  if (n < 20) return ONES[n]
  if (n < 100) {
    const rest = n % 10
    return TENS[Math.floor(n / 10)] + (rest ? `-${ONES[rest]}` : '')
  }
  const rest = n % 100
  return `${ONES[Math.floor(n / 100)]} hundred${rest ? ` and ${underThousand(rest)}` : ''}`
}

/** Indian grouping: thousand, lakh, crore, then crore stacks (arab is written as hundred crore). */
function indianWords(n: number): string {
  if (n === 0) return 'zero'
  const parts: string[] = []
  const crore = Math.floor(n / 10_000_000)
  const lakh = Math.floor((n % 10_000_000) / 100_000)
  const thousand = Math.floor((n % 100_000) / 1000)
  const rest = n % 1000

  if (crore) parts.push(`${crore > 99 ? indianWords(crore) : underThousand(crore)} crore`)
  if (lakh) parts.push(`${underThousand(lakh)} lakh`)
  if (thousand) parts.push(`${underThousand(thousand)} thousand`)
  if (rest) parts.push(rest < 100 && parts.length ? `and ${underThousand(rest)}` : underThousand(rest))
  return parts.join(' ')
}

const SHORT_SCALE = ['', 'thousand', 'million', 'billion', 'trillion', 'quadrillion', 'quintillion']
const HINDI_SHORT_SCALE = ['', 'हज़ार', 'मिलियन', 'बिलियन', 'ट्रिलियन', 'क्वाड्रिलियन', 'क्विंटिलियन']

function internationalWords(n: number, language: WordLanguage): string {
  const hindi = language === 'hi'
  if (n === 0) return hindi ? HINDI[0] : 'zero'
  const groups: number[] = []
  let rest = n
  while (rest > 0) {
    groups.push(rest % 1000)
    rest = Math.floor(rest / 1000)
  }
  const parts: string[] = []
  for (let i = groups.length - 1; i >= 0; i -= 1) {
    const value = groups[i]
    if (!value) continue
    const word = (hindi ? HINDI_SHORT_SCALE : SHORT_SCALE)[i]
    const scale = word ? ` ${word}` : ''
    const lead = !hindi && i === 0 && value < 100 && parts.length ? 'and ' : ''
    parts.push(`${lead}${hindi ? hindiBelowThousand(value) : underThousand(value)}${scale}`)
  }
  return parts.join(' ')
}

const HINDI = [
  'शून्य',
  'एक',
  'दो',
  'तीन',
  'चार',
  'पाँच',
  'छह',
  'सात',
  'आठ',
  'नौ',
  'दस',
  'ग्यारह',
  'बारह',
  'तेरह',
  'चौदह',
  'पंद्रह',
  'सोलह',
  'सत्रह',
  'अठारह',
  'उन्नीस',
  'बीस',
  'इक्कीस',
  'बाईस',
  'तेईस',
  'चौबीस',
  'पच्चीस',
  'छब्बीस',
  'सत्ताईस',
  'अट्ठाईस',
  'उनतीस',
  'तीस',
  'इकतीस',
  'बत्तीस',
  'तैंतीस',
  'चौंतीस',
  'पैंतीस',
  'छत्तीस',
  'सैंतीस',
  'अड़तीस',
  'उनतालीस',
  'चालीस',
  'इकतालीस',
  'बयालीस',
  'तैंतालीस',
  'चौवालीस',
  'पैंतालीस',
  'छियालीस',
  'सैंतालीस',
  'अड़तालीस',
  'उनचास',
  'पचास',
  'इक्यावन',
  'बावन',
  'तिरपन',
  'चौवन',
  'पचपन',
  'छप्पन',
  'सत्तावन',
  'अट्ठावन',
  'उनसठ',
  'साठ',
  'इकसठ',
  'बासठ',
  'तिरसठ',
  'चौंसठ',
  'पैंसठ',
  'छियासठ',
  'सड़सठ',
  'अड़सठ',
  'उनहत्तर',
  'सत्तर',
  'इकहत्तर',
  'बहत्तर',
  'तिहत्तर',
  'चौहत्तर',
  'पचहत्तर',
  'छिहत्तर',
  'सतहत्तर',
  'अठहत्तर',
  'उन्यासी',
  'अस्सी',
  'इक्यासी',
  'बयासी',
  'तिरासी',
  'चौरासी',
  'पचासी',
  'छियासी',
  'सत्तासी',
  'अट्ठासी',
  'नवासी',
  'नब्बे',
  'इक्यानवे',
  'बानवे',
  'तिरानवे',
  'चौरानवे',
  'पंचानवे',
  'छियानवे',
  'सत्तानवे',
  'अट्ठानवे',
  'निन्यानवे',
]

function hindiBelowThousand(n: number): string {
  if (n < 100) return HINDI[n]
  const hundred = Math.floor(n / 100)
  const rest = n % 100
  const head = `${HINDI[hundred]} सौ`
  return rest ? `${head} ${HINDI[rest]}` : head
}

function hindiIndian(n: number): string {
  if (n === 0) return HINDI[0]
  const parts: string[] = []
  const crore = Math.floor(n / 10_000_000)
  const lakh = Math.floor((n % 10_000_000) / 100_000)
  const thousand = Math.floor((n % 100_000) / 1000)
  const rest = n % 1000
  if (crore) parts.push(`${crore > 99 ? hindiIndian(crore) : hindiBelowThousand(crore)} करोड़`)
  if (lakh) parts.push(`${hindiBelowThousand(lakh)} लाख`)
  if (thousand) parts.push(`${hindiBelowThousand(thousand)} हज़ार`)
  if (rest) parts.push(hindiBelowThousand(rest))
  return parts.join(' ')
}

export type WordLanguage = 'en' | 'hi'

export function integerToWords(n: number, scale: WordScale = 'indian', language: WordLanguage = 'en'): string {
  if (!Number.isFinite(n)) throw new Error('That is not a number.')
  const whole = Math.abs(Math.trunc(n))
  if (whole > Number.MAX_SAFE_INTEGER) throw new Error('That number is too large to spell out exactly.')
  const indian = language === 'hi' ? hindiIndian : indianWords
  const words = scale === 'indian' ? indian(whole) : internationalWords(whole, language)
  if (language === 'hi' && n < 0) return `ऋण ${words}`
  return n < 0 ? `minus ${words}` : words
}

export type MoneyOptions = {
  scale?: WordScale
  language?: WordLanguage
  /** e.g. "rupees" / "paise", "dollars" / "cents". */
  major?: string
  minor?: string
  /** Adds the "Only" that cheques and invoices expect. */
  chequeStyle?: boolean
}

/** By the word for many: the word for exactly one, and both of them in Hindi. */
const MONEY_WORDS: Record<string, { one: string; hi: string; hiOne: string }> = {
  rupees: { one: 'rupee', hi: 'रुपये', hiOne: 'रुपया' },
  paise: { one: 'paisa', hi: 'पैसे', hiOne: 'पैसा' },
  dollars: { one: 'dollar', hi: 'डॉलर', hiOne: 'डॉलर' },
  cents: { one: 'cent', hi: 'सेंट', hiOne: 'सेंट' },
  euros: { one: 'euro', hi: 'यूरो', hiOne: 'यूरो' },
  pounds: { one: 'pound', hi: 'पाउंड', hiOne: 'पाउंड' },
  pence: { one: 'penny', hi: 'पेंस', hiOne: 'पेनी' },
  dirhams: { one: 'dirham', hi: 'दिरहम', hiOne: 'दिरहम' },
  fils: { one: 'fils', hi: 'फ़िल्स', hiOne: 'फ़िल्स' },
}

/** "rupees", or "rupee" when there is exactly one. A name that is not in the list stays as it is. */
export function moneyWord(name: string, count: number, language: WordLanguage = 'en'): string {
  const known = MONEY_WORDS[name]
  if (!known) return name
  if (language === 'hi') return count === 1 ? known.hiOne : known.hi
  return count === 1 ? known.one : name
}

export function amountToWords(value: number | Exact, options: MoneyOptions = {}): string {
  const { scale = 'indian', language = 'en', major = 'rupees', minor = 'paise', chequeStyle = true } = options
  if (typeof value === 'number' && !Number.isFinite(value)) throw new Error('That is not a number.')
  // Rounded as written: 1.005 is 1.01, and 1.999 carries over into 2.
  const money = toMoney(typeof value === 'number' ? exact(value) : value)
  const negative = money.startsWith('-')
  const [whole, fraction] = money.replace('-', '').split('.').map(Number)

  const say = (count: number, name: string) =>
    `${integerToWords(count, scale, language)} ${moneyWord(name, count, language)}`
  const parts: string[] = []
  // 0.50 is "fifty paise", but 0 is still "zero rupees".
  if (whole || !fraction) parts.push(say(whole, major))
  if (fraction) parts.push(say(fraction, minor))
  let out = parts.join(language === 'hi' ? ' और ' : ' and ')
  if (chequeStyle) out += language === 'hi' ? ' मात्र' : ' only'
  if (negative) out = language === 'hi' ? `ऋण ${out}` : `minus ${out}`
  return out
}

export function titleCase(input: string): string {
  return input.replace(/(^|[\s-])([a-z])/g, (_m, lead: string, ch: string) => lead + ch.toUpperCase())
}

/** Digit grouping: 12,34,567 for the Indian scale, 1,234,567 otherwise. */
export function groupDigits(value: number | Exact, scale: WordScale = 'indian'): string {
  if (typeof value === 'number' && !Number.isFinite(value)) return String(value)
  const money = toMoney(typeof value === 'number' ? exact(value) : value)
  const negative = money.startsWith('-')
  const [whole, decimals] = money.replace('-', '').split('.')
  let grouped: string
  if (scale === 'indian') {
    const last3 = whole.slice(-3)
    const rest = whole.slice(0, -3)
    grouped = rest ? `${rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',')},${last3}` : last3
  } else {
    grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  }
  const out = decimals === '00' ? grouped : `${grouped}.${decimals}`
  return negative ? `-${out}` : out
}

export const CURRENCIES = [
  { code: 'INR', symbol: '₹', major: 'rupees', minor: 'paise', scale: 'indian' as WordScale },
  { code: 'USD', symbol: '$', major: 'dollars', minor: 'cents', scale: 'international' as WordScale },
  { code: 'EUR', symbol: '€', major: 'euros', minor: 'cents', scale: 'international' as WordScale },
  { code: 'GBP', symbol: '£', major: 'pounds', minor: 'pence', scale: 'international' as WordScale },
  { code: 'AED', symbol: 'د.إ', major: 'dirhams', minor: 'fils', scale: 'international' as WordScale },
]
