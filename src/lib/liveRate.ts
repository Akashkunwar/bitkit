import { MoneyError } from './moneyError'

/** Reference rates of central banks, gathered by an open source project. No key, no account. */
const ADDRESS = 'https://api.frankfurter.dev/v2/rate'
export const RATE_SOURCE = 'Frankfurter'

const LONGEST_WAIT = 12_000

export type LiveRate = { rate: number; /** The day the rate is for, as 2026-12-30. */ day: string }

/**
 * Asks for the rate of one pair. The address holds the two currency codes and
 * nothing else: no amount, no page, no cookies.
 */
export async function fetchRate(from: string, to: string, request: typeof fetch = fetch): Promise<LiveRate> {
  let response: Response
  try {
    response = await request(`${ADDRESS}/${from}/${to}`, {
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(LONGEST_WAIT),
    })
  } catch {
    throw new MoneyError(
      'The rate could not be fetched. Check your connection, or type the rate yourself.',
      'दर नहीं मिल सकी। इंटरनेट जाँचें, या दर ख़ुद लिखें।',
    )
  }
  if (response.status === 404 || response.status === 422) {
    throw new MoneyError(
      `${RATE_SOURCE} has no rate for ${from} and ${to}. Type it yourself.`,
      `${RATE_SOURCE} के पास ${from} और ${to} की दर नहीं है। दर ख़ुद लिखें।`,
    )
  }
  const answer = response.ok
    ? ((await response.json().catch(() => null)) as { rate?: unknown; date?: unknown } | null)
    : null
  const { rate, date } = answer ?? {}
  if (typeof rate !== 'number' || !(rate > 0) || !Number.isFinite(rate) || !/^\d{4}-\d{2}-\d{2}$/.test(String(date))) {
    throw new MoneyError(
      `${RATE_SOURCE} did not answer properly. Try again later, or type the rate yourself.`,
      `${RATE_SOURCE} से सही जवाब नहीं आया। थोड़ी देर बाद कोशिश करें, या दर ख़ुद लिखें।`,
    )
  }
  return { rate, day: String(date) }
}
