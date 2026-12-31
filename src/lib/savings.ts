/**
 * Indian savings: fixed and recurring deposits, PPF, EPF and Sukanya
 * Samriddhi. Each follows the way banks, India Post and EPFO credit interest,
 * so the answers can be held against a real account.
 */
import { addMonthsClamped, atMidnight } from './dates'
import { MoneyError } from './moneyError'

/** The day somebody last looked the rates below up. Change it together with them. */
export const RATES_CHECKED = '2026-12-31'

export const OFFICIAL_RATES = {
  /** October to December 2026, set by the Ministry of Finance every three months. */
  ppf: 7.1,
  ssy: 8.2,
  /** For 2025-26, the latest year EPFO has declared. */
  epf: 8.25,
}

export const PPF_YEARLY = { min: 500, max: 150_000 }
export const SSY_YEARLY = { min: 250, max: 150_000 }
/** Monthly pay that provident fund and pension have to be paid on, since 17 September 2026. */
export const EPF_WAGE_LIMIT = 25_000

const DAY = 86_400_000
const MOST_MONTHS = 1200

const daysBetween = (from: Date, to: Date) => Math.round((atMidnight(to).getTime() - atMidnight(from).getTime()) / DAY)

const needsAmount = () => new MoneyError('Enter an amount above zero.', 'रकम शून्य से ज़्यादा भरें।')

function checkRate(rate: number): void {
  if (!(rate >= 0 && rate <= 100)) {
    throw new MoneyError('Enter a rate from 0 to 100%.', '0 से 100% के बीच की दर भरें।')
  }
}

// --- fixed deposit ---

export type Term = { years: number; months: number; days: number }

export function maturityDate(start: Date, term: Term): Date {
  const date = addMonthsClamped(start, Math.round(term.years) * 12 + Math.round(term.months))
  date.setDate(date.getDate() + Math.round(term.days))
  return date
}

export const PAYOUTS = { maturity: 0, monthly: 1, quarterly: 3, 'half-yearly': 6, yearly: 12 } as const
export type Payout = keyof typeof PAYOUTS

export type FixedDeposit = {
  matures: Date
  days: number
  interest: number
  /** What the bank gives back on the last day. With payouts that is the deposit and the last bit of interest. */
  value: number
  /** Each regular payout, or null when everything comes at the end. */
  payout: number | null
  payouts: number
  /** Interest for the days left over after the last full period. */
  rest: number
  /** What the deposit earns as a plain yearly rate, compounding included. Null under a year. */
  yieldPct: number | null
  /** Six months or less: banks add no interest on interest. */
  simple: boolean
}

/** Banks add interest every three months, and pay plain interest by the day on what is left over. */
export function fixedDeposit(
  principal: number,
  rate: number,
  start: Date,
  term: Term,
  payoutKind: Payout = 'maturity',
): FixedDeposit {
  if (!(principal > 0)) throw needsAmount()
  checkRate(rate)
  if (Object.values(term).some((part) => !(part >= 0))) {
    throw new MoneyError('The time cannot be negative.', 'समय शून्य से कम नहीं हो सकता।')
  }
  if (term.years * 12 + term.months + term.days / 30 > MOST_MONTHS) {
    throw new MoneyError('Use a time of up to 100 years.', '100 साल तक का समय भरें।')
  }
  const matures = maturityDate(start, term)
  const days = daysBetween(start, matures)
  if (Number.isNaN(days)) throw new MoneyError('Pick a start date.', 'शुरू की तारीख़ चुनें।')
  if (days < 1) throw new MoneyError('Enter a time of at least one day.', 'कम से कम एक दिन का समय भरें।')

  const byDay = (sum: number, from: Date) => (sum * rate * daysBetween(from, matures)) / 36_500
  const step = PAYOUTS[payoutKind]
  const wholePeriods = (size: number) => {
    let count = 0
    while (addMonthsClamped(start, (count + 1) * size) <= matures) count += 1
    return count
  }

  if (step) {
    const payout = principal * ((1 + rate / 400) ** (step / 3) - 1)
    const payouts = wholePeriods(step)
    const rest = byDay(principal, addMonthsClamped(start, payouts * step))
    const interest = payout * payouts + rest
    return {
      matures,
      days,
      interest,
      value: principal + rest,
      payout,
      payouts,
      rest,
      yieldPct: null,
      simple: false,
    }
  }

  const simple = matures < addMonthsClamped(start, 6)
  const quarters = simple ? 0 : wholePeriods(3)
  const grown = principal * (1 + rate / 400) ** quarters
  const rest = byDay(grown, addMonthsClamped(start, quarters * 3))
  const value = grown + rest
  return {
    matures,
    days,
    interest: value - principal,
    value,
    payout: null,
    payouts: 0,
    rest,
    yieldPct: days >= 365 ? ((value / principal) ** (365.25 / days) - 1) * 100 : null,
    simple,
  }
}

// --- recurring deposit ---

export type YearRow = { year: number; paidIn: number; interest: number; balance: number }

export type RecurringDeposit = {
  matures: Date
  invested: number
  value: number
  interest: number
  rows: YearRow[]
}

/** Each instalment earns interest for the months left to it, compounded every quarter, as at India Post. */
export function recurringDeposit(monthly: number, rate: number, months: number, start: Date): RecurringDeposit {
  if (!(monthly > 0)) throw needsAmount()
  checkRate(rate)
  const n = Math.round(months)
  if (!(n >= 1)) throw new MoneyError('Enter a time of at least one month.', 'कम से कम एक महीने का समय भरें।')
  if (n > MOST_MONTHS) throw new MoneyError('Use a time of up to 100 years.', '100 साल तक का समय भरें।')
  const growth = (1 + rate / 400) ** (1 / 3)
  const rows: YearRow[] = []
  let balance = 0
  let before = 0
  for (let month = 1; month <= n; month += 1) {
    balance = (balance + monthly) * growth
    if (month % 12 === 0 || month === n) {
      const paidIn = monthly * (month - rows.length * 12)
      rows.push({ year: rows.length + 1, paidIn, interest: balance - before - paidIn, balance })
      before = balance
    }
  }
  const invested = monthly * n
  return { matures: addMonthsClamped(start, n), invested, value: balance, interest: balance - invested, rows }
}

// --- PPF and Sukanya Samriddhi ---

export type Rhythm = 'yearly' | 'monthly'

export type Scheme = { invested: number; interest: number; value: number; rows: YearRow[] }

/**
 * Money paid in by the 5th earns interest for that month. Interest is added
 * once, at the end of the year. `deposit` is for one payment: a year or a month.
 */
function yearlyScheme(opening: number, deposit: number, rhythm: Rhythm, rate: number, paying: number, years: number) {
  const rows: YearRow[] = []
  let balance = opening
  let invested = 0
  for (let year = 1; year <= years; year += 1) {
    const each = year <= paying ? deposit : 0
    const paidIn = rhythm === 'monthly' ? each * 12 : each
    // With monthly payments the first earns for 12 months and the last for one: 78 month-payments.
    const earning = rhythm === 'monthly' ? balance + (each * 78) / 12 : balance + paidIn
    const interest = (earning * rate) / 100
    balance += paidIn + interest
    invested += paidIn
    rows.push({ year, paidIn, interest, balance })
  }
  return { invested, interest: balance - invested - opening, value: balance, rows }
}

function checkYearly(deposit: number, rhythm: Rhythm, limits: { min: number; max: number }): void {
  const total = rhythm === 'monthly' ? deposit * 12 : deposit
  if (total > limits.max) {
    const each =
      rhythm === 'monthly' ? ['₹12,500 a month', 'महीने के ₹12,500'] : ['₹1,50,000 a year', 'साल के ₹1,50,000']
    throw new MoneyError(
      `You can pay in up to ₹1,50,000 in a year. Enter ${each[0]} or less.`,
      `एक साल में ₹1,50,000 तक ही जमा हो सकते हैं। ${each[1]} या उससे कम भरें।`,
    )
  }
  // A twelfth of the least, in whole paise, can add up to a few paise short.
  if (Math.round(total) < limits.min) {
    throw new MoneyError(
      `The account needs at least ₹${limits.min} a year.`,
      `खाते में साल में कम से कम ₹${limits.min} जमा करने होते हैं।`,
    )
  }
}

/** `paying` years of deposits out of `years`; an account can also be left to grow. */
export function ppf(opening: number, deposit: number, rhythm: Rhythm, rate: number, years: number): Scheme {
  checkRate(rate)
  const n = Math.round(years)
  if (!(n >= 1 && n <= 100)) throw new MoneyError('Enter from 1 to 100 years.', '1 से 100 साल के बीच भरें।')
  if (!(opening >= 0)) throw new MoneyError('The balance cannot be negative.', 'बैलेंस शून्य से कम नहीं हो सकता।')
  checkYearly(deposit, rhythm, PPF_YEARLY)
  return yearlyScheme(opening, deposit, rhythm, rate, n, n)
}

export const SSY_PAYING_YEARS = 15
export const SSY_YEARS = 21

/** Fifteen years of deposits, then six more of interest. */
export function sukanya(deposit: number, rhythm: Rhythm, rate: number): Scheme {
  checkRate(rate)
  checkYearly(deposit, rhythm, SSY_YEARLY)
  return yearlyScheme(0, deposit, rhythm, rate, SSY_PAYING_YEARS, SSY_YEARS)
}

// --- EPF ---

export type EpfInput = {
  /** Monthly basic pay and dearness allowance. */
  basic: number
  balance: number
  age: number
  retireAt: number
  /** Yearly rise in pay, percent. */
  raise: number
  /** Percent of pay the employee puts in: 12, or more with a voluntary part. */
  own: number
  rate: number
  /** Many employers pay only on the wage limit, not on the whole basic pay. */
  limited: boolean
  /** Member of the pension scheme, which takes 8.33% out of the employer's part. */
  pension: boolean
}

export type EpfYear = { age: number; own: number; employer: number; interest: number; balance: number }

export type EpfResult = {
  value: number
  own: number
  employer: number
  interest: number
  /** Paid to the pension scheme instead. It is not part of the balance. */
  pension: number
  rows: EpfYear[]
  first: { own: number; employer: number; pension: number }
}

/** What goes in for one month of pay. EPFO rounds each part to a whole rupee. */
export function epfMonth(basic: number, input: Pick<EpfInput, 'own' | 'limited' | 'pension'>) {
  const wage = input.limited ? Math.min(basic, EPF_WAGE_LIMIT) : basic
  const own = Math.round((wage * input.own) / 100)
  const pension = input.pension ? Math.round((Math.min(basic, EPF_WAGE_LIMIT) * 8.33) / 100) : 0
  return { own, pension, employer: Math.max(0, Math.round(wage * 0.12) - pension) }
}

export function epf(input: EpfInput): EpfResult {
  const { basic, balance: opening, age, retireAt, raise, rate, own: share } = input
  if (!(basic > 0)) throw new MoneyError('Enter your monthly basic pay.', 'अपना मासिक मूल वेतन भरें।')
  checkRate(rate)
  if (!(opening >= 0)) throw new MoneyError('The balance cannot be negative.', 'बैलेंस शून्य से कम नहीं हो सकता।')
  if (!(share >= 0 && share <= 100)) {
    throw new MoneyError('Your share is a percentage from 0 to 100.', 'आपका हिस्सा 0 से 100 प्रतिशत के बीच होता है।')
  }
  const years = Math.round(retireAt) - Math.round(age)
  if (!(years >= 1)) {
    throw new MoneyError(
      'The age you stop working has to be above your age now.',
      'काम छोड़ने की उम्र आपकी अभी की उम्र से ज़्यादा होनी चाहिए।',
    )
  }
  if (years > 80) throw new MoneyError('Check the two ages.', 'दोनों उम्र जाँचें।')
  let balance = opening
  const total = { own: 0, employer: 0, interest: 0, pension: 0 }
  const rows: EpfYear[] = []
  for (let year = 0; year < years; year += 1) {
    const month = epfMonth(basic * (1 + raise / 100) ** year, input)
    const paid = month.own + month.employer
    // Interest is worked out on each month's opening balance, so a payment starts earning the month after.
    const interest = Math.round(((balance * 12 + paid * 66) * rate) / 1200)
    balance += paid * 12 + interest
    total.own += month.own * 12
    total.employer += month.employer * 12
    total.pension += month.pension * 12
    total.interest += interest
    rows.push({
      age: Math.round(age) + year + 1,
      own: month.own * 12,
      employer: month.employer * 12,
      interest,
      balance,
    })
  }
  return { value: balance, ...total, rows, first: epfMonth(basic, input) }
}
