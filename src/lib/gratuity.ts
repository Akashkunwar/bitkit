/**
 * Gratuity in India under the Code on Social Security, 2020, in force since
 * 21 November 2025: fifteen days of the last wages for every year of service.
 */
import { MoneyError } from './moneyError'

export const GRATUITY_LIMIT = 2_000_000
/** The day the rules here were last compared with the published ones. */
export const GRATUITY_CHECKED = '2026-12-31'

export const JOB_KINDS = ['regular', 'fixed', 'outside'] as const
/** `outside` is an employer the law does not cover, with fewer than ten people. */
export type JobKind = (typeof JOB_KINDS)[number]

export type GratuityInput = {
  /** Monthly basic pay with dearness allowance. */
  basic: number
  /** Everything paid in a month, for the rule that wages are at least half of it. */
  total: number
  years: number
  months: number
  kind: JobKind
  /** The job ended through death or disablement, so five years are not needed. */
  forced: boolean
}

export type Gratuity = {
  eligible: boolean
  /** Monthly wages the sum is worked out on. */
  wages: number
  /** Years that count, after rounding. */
  counted: number
  /** By the formula, before the limit. */
  full: number
  amount: number
  /** What the law makes the employer pay is no more than the limit. */
  capped: boolean
}

export function gratuity({ basic, total, years, months, kind, forced }: GratuityInput): Gratuity {
  if (!(basic > 0)) throw new MoneyError('Enter the monthly basic pay.', 'महीने का मूल वेतन भरें।')
  if (total > 0 && total < basic) {
    throw new MoneyError(
      'The whole monthly pay cannot be less than the basic pay.',
      'महीने का पूरा वेतन मूल वेतन से कम नहीं हो सकता।',
    )
  }
  const served = years * 12 + months
  if (!(served > 0)) throw new MoneyError('Enter how long you have worked.', 'बताएँ कि कितने समय काम किया।')
  const whole = Math.floor(served / 12)
  const rest = served % 12

  if (kind === 'outside') {
    // Half a month's pay for each full year, the rule the income-tax law uses for these jobs.
    const full = (basic / 2) * whole
    return {
      eligible: whole >= 1,
      wages: basic,
      counted: whole,
      full,
      amount: Math.min(full, GRATUITY_LIMIT),
      capped: full > GRATUITY_LIMIT,
    }
  }
  const wages = Math.max(basic, total / 2)
  const eligible = forced || served >= (kind === 'fixed' ? 12 : 60)
  const counted = kind === 'fixed' ? served / 12 : whole + (rest > 6 ? 1 : 0)
  const full = (wages * 15 * counted) / 26
  return {
    eligible,
    wages,
    counted,
    full,
    amount: eligible ? Math.min(full, GRATUITY_LIMIT) : 0,
    capped: full > GRATUITY_LIMIT,
  }
}
