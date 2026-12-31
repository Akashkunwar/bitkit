/**
 * Money for the years after work: what a person will need, whether today's
 * plan gets there, and what NPS pays out. Returns are for a whole year, so 10%
 * is exactly 10% after twelve months (see `monthlyRate`).
 */
import { monthlyRate, stepUpSip } from './invest'
import { MoneyError } from './moneyError'

/** The day the NPS rules here were last compared with the published ones. */
export const NPS_CHECKED = '2026-12-31'

export type NeedInput = {
  age: number
  retireAt: number
  /** The age the money has to last to. */
  until: number
  /** A month, in today's prices. */
  spending: number
  /** Pension, rent and the like after work. A month, in today's prices. */
  income: number
  inflation: number
  returnBefore: number
  returnAfter: number
  savings: number
  /** What goes in every month now, and by how much that rises each year. */
  investing: number
  step: number
}

export type RetirementYear = { age: number; put: number; taken: number; left: number }

export type Need = {
  /** Monthly spending in the first month without work, less the other income. */
  spendingThen: number
  /** What has to be there on the first day without work. */
  corpus: number
  /** What the plan of today comes to on that day. */
  reached: number
  /** To put in each month from now, first year, to reach the corpus. Null when work ends now. */
  monthly: number | null
  /** Or once, today, on top of the savings. */
  once: number
  /** Whole years of age the money of today's plan lasts to. */
  lastsTo: number
  enough: boolean
  rows: RetirementYear[]
}

const wholeAge = (value: number) => {
  if (Number.isInteger(value) && value >= 0 && value <= 120) return
  throw new MoneyError('Write the ages as whole years, up to 120.', 'उम्र पूरे सालों में लिखें, 120 तक।')
}

export function retirementNeed(input: NeedInput): Need {
  const { age, retireAt, until, spending, income, inflation, returnBefore, returnAfter, savings, investing, step } =
    input
  ;[age, retireAt, until].forEach(wholeAge)
  if (retireAt < age) {
    throw new MoneyError(
      'Stopping work has to come after your age now.',
      'काम छोड़ने की उम्र अभी की उम्र से कम नहीं हो सकती।',
    )
  }
  if (until <= retireAt) {
    throw new MoneyError(
      'The money has to last to an age after you stop working.',
      'पैसा जिस उम्र तक चलाना है, वह काम छोड़ने के बाद की होनी चाहिए।',
    )
  }
  if (!(spending > 0)) throw new MoneyError('Enter what you spend in a month.', 'महीने का ख़र्च भरें।')
  const working = retireAt - age
  const resting = until - retireAt
  const spendingThen = Math.max(0, spending - income) * (1 + inflation / 100) ** working

  // Each month's money is taken out at its start, and rises with prices once a year.
  const after = monthlyRate(returnAfter, 'exact')
  const before = monthlyRate(returnBefore, 'exact')
  const takenIn = (month: number) => spendingThen * (1 + inflation / 100) ** Math.floor(month / 12)
  let corpus = 0
  for (let month = 0; month < resting * 12; month += 1) corpus += takenIn(month) / (1 + after) ** month

  const rows: RetirementYear[] = []
  let left = savings
  for (let year = 0; year < working; year += 1) {
    const each = investing * (1 + step / 100) ** year
    for (let month = 0; month < 12; month += 1) left = (left + each) * (1 + before)
    rows.push({ age: age + year + 1, put: each * 12, taken: 0, left })
  }
  const reached = left
  let lastsTo = until
  let short = false
  for (let year = 0; year < resting; year += 1) {
    let taken = 0
    for (let month = 0; month < 12; month += 1) {
      const wanted = takenIn(year * 12 + month)
      const out = Math.min(left, wanted)
      if (!short && out < wanted * (1 - 1e-9)) {
        short = true
        lastsTo = retireAt + year
      }
      taken += out
      left = (left - out) * (1 + after)
    }
    if (left < corpus * 1e-9) left = 0
    rows.push({ age: retireAt + year + 1, put: 0, taken, left })
  }
  if (!Number.isFinite(corpus) || !Number.isFinite(reached) || rows.some((row) => !Number.isFinite(row.left))) {
    throw new MoneyError(
      'That grows past any number this page can show. Use smaller rates.',
      'यह रकम इतनी बड़ी हो जाती है कि दिखाई नहीं जा सकती। कम दर भरें।',
    )
  }
  const gap = Math.max(0, corpus - savings * (1 + returnBefore / 100) ** working)
  return {
    spendingThen,
    corpus,
    reached,
    monthly: working ? gap / stepUpSip(1, step, returnBefore, working, 'exact').value : null,
    once: gap / (1 + returnBefore / 100) ** working,
    lastsTo,
    enough: !short,
    rows,
  }
}

/* ---------- NPS ---------- */

export const NPS_JOBS = ['other', 'government'] as const
export type NpsJob = (typeof NPS_JOBS)[number]

/** Up to the first amount everything can be taken out; up to the second, a fixed sum can when that is more than the usual share. */
export const NPS_SMALL = 800_000
export const NPS_MIDDLE = 1_200_000
export const NPS_MIDDLE_LUMP = 600_000
/** The part of the money that the tax law plainly leaves free. */
export const NPS_TAX_FREE = 0.6

/** The least share, from 0 to 1, that has to go into a pension at 60. */
export function leastAnnuity(corpus: number, job: NpsJob): number {
  if (corpus <= NPS_SMALL) return 0
  const usual = job === 'government' ? 0.4 : 0.2
  return corpus <= NPS_MIDDLE ? Math.min(usual, 1 - NPS_MIDDLE_LUMP / corpus) : usual
}

export type NpsInput = {
  age: number
  retireAt: number
  /** A month, from the person and the employer together. */
  monthly: number
  step: number
  balance: number
  annualReturn: number
  job: NpsJob
  /** Share of the money for the pension, in percent. */
  annuityPct: number
  /** What the pension pays in a year, in percent of the money put into it. */
  annuityRate: number
  inflation: number
}

export type Nps = {
  corpus: number
  invested: number
  gains: number
  /** From 0 to 1, after the least share of the rules. */
  share: number
  least: number
  annuity: number
  lump: number
  /** The part of the lump sum that is free of tax without doubt. */
  taxFree: number
  pension: number
  /** The pension in today's prices. */
  pensionToday: number
  rows: { age: number; invested: number; value: number }[]
}

export function npsPlan(input: NpsInput): Nps {
  const { age, retireAt, monthly, step, balance, annualReturn, job, annuityPct, annuityRate, inflation } = input
  ;[age, retireAt].forEach(wholeAge)
  if (retireAt <= age) {
    throw new MoneyError(
      'The age for taking it out has to be after your age now.',
      'पैसा निकालने की उम्र अभी की उम्र से ज़्यादा होनी चाहिए।',
    )
  }
  if (!(monthly > 0 || balance > 0)) {
    throw new MoneyError(
      'Enter what goes in each month, or what is there already.',
      'हर महीने की रकम या अभी की जमा रकम भरें।',
    )
  }
  const years = retireAt - age
  const plan = monthly > 0 ? stepUpSip(monthly, step, annualReturn, years, 'exact') : null
  const rows = Array.from({ length: years }, (_, index) => ({
    age: age + index + 1,
    invested: balance + (plan?.yearly[index].invested ?? 0),
    value: balance * (1 + annualReturn / 100) ** (index + 1) + (plan?.yearly[index].value ?? 0),
  }))
  const { value: corpus, invested } = rows[rows.length - 1]
  if (!Number.isFinite(corpus)) {
    throw new MoneyError(
      'That grows past any number this page can show. Use smaller rates.',
      'यह रकम इतनी बड़ी हो जाती है कि दिखाई नहीं जा सकती। कम दर भरें।',
    )
  }
  const least = leastAnnuity(corpus, job)
  const share = Math.max(least, annuityPct / 100)
  const annuity = corpus * share
  const lump = corpus - annuity
  const pension = (annuity * annuityRate) / 1200
  return {
    corpus,
    invested,
    gains: corpus - invested,
    share,
    least,
    annuity,
    lump,
    taxFree: Math.min(lump, corpus * NPS_TAX_FREE),
    pension,
    pensionToday: pension / (1 + inflation / 100) ** years,
    rows,
  }
}
