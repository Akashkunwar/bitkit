/**
 * Loans month by month: extra payments, home-owner costs, flat rates and the
 * rate a loan really costs once its fee is counted. Interest is charged each
 * month on what is still owed, at a twelfth of the yearly rate, as in `emi`.
 */
import { emi } from './finance'
import { MoneyError } from './moneyError'

export const MAX_LOAN_MONTHS = 1200

/** Extra money paid towards the loan. Months count from 1, the first instalment. */
export type Extra = {
  monthly: number
  yearly: number
  /** The first instalment the yearly extra goes with; the next is twelve later. */
  yearlyFrom: number
  once: number
  onceAt: number
}

export const NO_EXTRA: Extra = { monthly: 0, yearly: 0, yearlyFrom: 12, once: 0, onceAt: 12 }

/** What an extra payment does: end the loan sooner, or make later instalments smaller. */
export type ExtraEffect = 'sooner' | 'smaller'

export type LoanMonth = {
  month: number
  /** The regular instalment, without anything extra. */
  payment: number
  interest: number
  principal: number
  extra: number
  balance: number
}

export type LoanPlan = {
  /** The first regular instalment. */
  payment: number
  rows: LoanMonth[]
  totalInterest: number
  totalExtra: number
  /** The same loan with nothing extra. */
  plainInterest: number
  plainMonths: number
  interestSaved: number
  monthsSaved: number
}

const amount = (n: number) => (Number.isFinite(n) ? Math.max(0, n) : 0)

export function loanPlan(
  principal: number,
  annualRatePct: number,
  months: number,
  extra: Extra = NO_EXTRA,
  effect: ExtraEffect = 'sooner',
): LoanPlan {
  const n = Math.round(months)
  if (n > MAX_LOAN_MONTHS) {
    throw new MoneyError('Use a time of up to 100 years.', '100 साल तक का समय भरें।')
  }
  const plain = emi(principal, annualRatePct, n)
  const r = annualRatePct / 12 / 100
  const rows: LoanMonth[] = []
  let payment = plain.emi
  let balance = principal
  // Below this what is left is only the dust of floating point.
  const dust = principal * 1e-10
  for (let month = 1; month <= n && balance > dust; month += 1) {
    const interest = balance * r
    const towards = month === n ? balance : Math.min(balance, payment - interest)
    let left = balance - towards
    let more = amount(extra.monthly)
    if (month >= extra.yearlyFrom && (month - extra.yearlyFrom) % 12 === 0) more += amount(extra.yearly)
    if (month === extra.onceAt) more += amount(extra.once)
    more = Math.min(more, left)
    left -= more
    if (left <= dust) left = 0
    rows.push({ month, payment: towards + interest, interest, principal: towards, extra: more, balance: left })
    balance = left
    if (effect === 'smaller' && more > 0 && balance > 0 && month < n)
      payment = emi(balance, annualRatePct, n - month).emi
  }
  const totalInterest = rows.reduce((sum, row) => sum + row.interest, 0)
  return {
    payment: plain.emi,
    rows,
    totalInterest,
    totalExtra: rows.reduce((sum, row) => sum + row.extra, 0),
    plainInterest: plain.totalInterest,
    plainMonths: n,
    interestSaved: Math.max(0, plain.totalInterest - totalInterest),
    monthsSaved: n - rows.length,
  }
}

export type LoanYear = Omit<LoanMonth, 'month'> & { year: number }

/** Twelve instalments to a row, counted from the first one. */
export function byYear(rows: readonly LoanMonth[]): LoanYear[] {
  const years: LoanYear[] = []
  for (const row of rows) {
    const year = Math.ceil(row.month / 12)
    let sum = years.at(-1)
    if (sum?.year !== year) {
      sum = { year, payment: 0, interest: 0, principal: 0, extra: 0, balance: 0 }
      years.push(sum)
    }
    sum.payment += row.payment
    sum.interest += row.interest
    sum.principal += row.principal
    sum.extra += row.extra
    sum.balance = row.balance
  }
  return years
}

/**
 * How many instalments carry mortgage insurance: until what is owed has come
 * down to 80% of the price, which is when a borrower may ask to drop it.
 */
export function insuredMonths(price: number, principal: number, rows: readonly LoanMonth[]): number {
  if (!(price > 0) || principal <= price * 0.8) return 0
  const reached = rows.find((row) => row.balance <= price * 0.8)
  return reached?.month ?? rows.length
}

/**
 * The yearly rate, charged monthly on what is still owed, that `payment` for
 * `months` months amounts to when `received` was handed over. Null when the
 * payments do not even return what was received.
 */
export function rateOf(received: number, payment: number, months: number): number | null {
  if (!(received > 0) || !(payment > 0) || !(months >= 1)) return null
  const owed = received / payment
  // Rounding alone can put a loan without interest a hair below zero.
  if (months < owed * (1 - 1e-9)) return null
  if (months <= owed * (1 + 1e-9)) return 0
  const worth = (i: number) => (1 - (1 + i) ** -months) / i
  let low = 1e-12
  let high = 1
  while (worth(high) > owed && high < 1e6) high *= 2
  for (let step = 0; step < 200; step += 1) {
    const middle = (low + high) / 2
    if (worth(middle) > owed) low = middle
    else high = middle
  }
  return ((low + high) / 2) * 1200
}

export type RateKind = 'reducing' | 'flat'

export type Offer = {
  amount: number
  /** The yearly rate as quoted. */
  rate: number
  kind: RateKind
  months: number
  /** Paid once at the start: processing, documents, and tax on them. */
  fee: number
}

export type OfferCost = {
  payment: number
  interest: number
  fee: number
  /** Interest and fee: what the loan costs beyond giving back what was borrowed. */
  cost: number
  paid: number
  /** What it comes to as a yearly rate on what is still owed, fee included. */
  trueRate: number | null
}

export function offerCost({ amount: principal, rate, kind, months, fee }: Offer): OfferCost {
  const n = Math.round(months)
  const charged = amount(fee)
  if (!(principal > 0) || n < 1) {
    throw new MoneyError('Enter a loan amount and a tenure above zero.', 'लोन की रकम और समय शून्य से ज़्यादा भरें।')
  }
  if (n > MAX_LOAN_MONTHS) throw new MoneyError('Use a time of up to 100 years.', '100 साल तक का समय भरें।')
  if (!(rate >= 0)) throw new MoneyError('The interest rate cannot be negative.', 'ब्याज दर शून्य से कम नहीं हो सकती।')
  if (charged >= principal) {
    throw new MoneyError('The fee has to be smaller than the loan.', 'फ़ीस लोन की रकम से कम होनी चाहिए।')
  }
  const interest = kind === 'flat' ? (principal * rate * n) / 1200 : emi(principal, rate, n).totalInterest
  const payment = (principal + interest) / n
  return {
    payment,
    interest,
    fee: charged,
    cost: interest + charged,
    paid: principal + interest + charged,
    trueRate: rateOf(principal - charged, payment, n),
  }
}

// --- the offers side by side, as one text a link or a saved setting can hold ---

export const DEFAULT_OFFERS: Offer[] = [
  { amount: 1_000_000, rate: 10.5, kind: 'reducing', months: 60, fee: 10_000 },
  { amount: 1_000_000, rate: 10, kind: 'reducing', months: 60, fee: 25_000 },
]

export const writeOffers = (offers: readonly Offer[]): string =>
  offers.map((offer) => [offer.amount, offer.rate, offer.kind[0], offer.months, offer.fee].join('_')).join('~')

/** Null when the text is not two or three offers this page could have written. */
export function readOffers(text: string): Offer[] | null {
  const parts = text.split('~')
  if (parts.length < 2 || parts.length > 3) return null
  const offers: Offer[] = []
  for (const part of parts) {
    const [sum, rate, kind, months, fee, ...rest] = part.split('_')
    const numbers = [sum, rate, months, fee].map((word) => (word?.trim() ? Number(word) : Number.NaN))
    const [a, b, c, d] = numbers
    if (rest.length || !['r', 'f'].includes(kind) || numbers.some((n) => !(n >= 0 && n <= 1e12))) return null
    if (b > 100 || c > MAX_LOAN_MONTHS) return null
    offers.push({ amount: a, rate: b, kind: kind === 'f' ? 'flat' : 'reducing', months: c, fee: d })
  }
  return offers
}
