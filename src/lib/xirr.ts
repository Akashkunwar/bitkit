import { parseDate, toInput } from './dates'
import { MoneyError } from './moneyError'
import { readMoment, type DateOrder } from './time'
import { typedNumber } from './typedNumber'

/** One amount on one day. `way` is seen from the person's pocket: money put in, or money that came back. */
export type Flow = { day: string; way: 'in' | 'out'; amount: number }

export const MOST_FLOWS = 500

export const EXAMPLE_FLOWS: Flow[] = [
  { day: '2024-01-10', way: 'in', amount: 100_000 },
  { day: '2024-08-05', way: 'in', amount: 50_000 },
  { day: '2025-06-20', way: 'out', amount: 30_000 },
  { day: '2026-12-31', way: 'out', amount: 170_000 },
]

/** One text for settings and links: 2024-01-10,-100000;2026-12-31,170000. Money put in has a minus, as in Excel. */
export const writeFlows = (flows: Flow[]): string =>
  flows.map(({ day, way, amount }) => `${day},${way === 'in' ? '-' : ''}${amount}`).join(';')

export function readFlows(text: unknown): Flow[] | null {
  if (typeof text !== 'string') return null
  if (!text) return []
  const parts = text.split(';')
  if (parts.length > MOST_FLOWS) return null
  const flows: Flow[] = []
  for (const part of parts) {
    const [, day, minus, amount] = /^(\d{4}-\d{2}-\d{2}|),(-?)(\d+(?:\.\d+)?(?:e\+?\d+)?)$/.exec(part) ?? []
    if (day === undefined || (day && !parseDate(day)) || !(Number(amount) <= 1e12)) return null
    flows.push({ day, way: minus ? 'in' : 'out', amount: Number(amount) })
  }
  return flows
}

export type Pasted = { flows: Flow[]; /** The lines that could not be read, as they were. */ skipped: string[] }

/**
 * Rows copied from a sheet or typed: a date, then an amount. A minus is money
 * put in. When no amount has one, everything is taken as money put in, since
 * that is what a list of SIP payments looks like.
 */
export function pasteFlows(text: string, order: DateOrder): Pasted {
  const skipped: string[] = []
  const signed: { day: string; amount: number }[] = []
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue
    const [, date = '', sum = ''] =
      /^\s*"?([^"\t]+?)"?\s*\t\s*"?([^"\t]+?)"?\s*(?:\t.*)?$/.exec(line) ??
      /^\s*"?(.*\d{4}|\d{1,2}[-/.]\d{1,2}[-/.]\d{2}|\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[-/ ]\p{L}[\p{L}\p{M}.]+[-/ ]\d{2})"?\s*(?:[,;]|\s)\s*"?([^"]+?)"?\s*$/u.exec(
        line,
      ) ??
      []
    const read = readMoment(date, { zone: 'UTC', order })
    // Banks write what was taken out as (5,000).
    const amount = typedNumber(sum.replace(/^\((.+)\)$/, '-$1'))
    if (read.problem !== null || read.reading.kind !== 'date' || !amount || Math.abs(amount) > 1e12) {
      skipped.push(line.trim())
      continue
    }
    signed.push({ day: read.instant.iso.slice(0, 10), amount })
  }
  const minus = signed.some(({ amount }) => amount < 0)
  return {
    flows: signed.map(({ day, amount }) => ({
      day,
      way: !minus || amount < 0 ? 'in' : 'out',
      amount: Math.abs(amount),
    })),
    skipped,
  }
}

/** The same day one month later, for the next row of a monthly plan. */
export function nextMonth(day: string): string {
  const date = parseDate(day)
  if (!date) return toInput(new Date())
  const last = new Date(date.getFullYear(), date.getMonth() + 2, 0).getDate()
  return toInput(new Date(date.getFullYear(), date.getMonth() + 1, Math.min(date.getDate(), last)))
}

export type XirrResult = {
  /** 0.12 for 12% a year. */
  rate: number
  put: number
  back: number
  gain: number
  days: number
  /** More than one yearly return fits these amounts; `rate` is the one nearest to zero. */
  several: boolean
}

const DAY = 86_400_000
const YEAR = 365

/**
 * The yearly return that makes dated amounts come out even: XIRR as Excel and
 * Google Sheets work it out, with 365 days to a year. Looked for step by step
 * over the whole range and then narrowed down, so it does not depend on a first
 * guess the way a spreadsheet does.
 */
export function xirr(flows: Flow[]): XirrResult {
  const used = flows.filter(({ amount }) => amount > 0)
  if (used.some(({ day }) => !parseDate(day))) {
    throw new MoneyError('Give every amount a date.', 'हर रकम की तारीख़ भरें।')
  }
  const sum = (way: Flow['way']) => used.reduce((all, flow) => all + (flow.way === way ? flow.amount : 0), 0)
  const [put, back] = [sum('in'), sum('out')]
  if (!put) throw new MoneyError('Add at least one amount you put in.', 'कम से कम एक लगाई हुई रकम जोड़ें।')
  if (!back) {
    throw new MoneyError(
      'Add what came back: money you took out, or what it is all worth now.',
      'जो वापस आया वह जोड़ें: निकाली गई रकम, या आज की कुल कीमत।',
    )
  }
  const at = used.map(({ day }) => Date.parse(`${day}T00:00:00Z`) / DAY)
  const first = Math.min(...at)
  const days = Math.max(...at) - first
  if (!days) {
    throw new MoneyError('The amounts need at least two different days.', 'रकमें कम से कम दो अलग दिनों की होनी चाहिए।')
  }
  const times = at.map((day) => (day - first) / YEAR)
  const amounts = used.map(({ way, amount }) => (way === 'in' ? -amount : amount) / (put + back))
  // In terms of x = ln(1 + rate) the sum is smooth, and any rate above −100% can be tried.
  const worth = (x: number) => amounts.reduce((all, amount, i) => all + amount * Math.exp(-x * times[i]), 0)

  const years = days / YEAR
  // Beyond e^700 a number is infinite, and two of those have no difference.
  const reach = Math.min(40 / years + 10, 700 / years)
  const steps = 4000
  const roots: number[] = []
  let x0 = -reach
  let y0 = worth(x0)
  for (let step = 1; step <= steps; step += 1) {
    const x1 = -reach + (2 * reach * step) / steps
    const y1 = worth(x1)
    if (y1 === 0) roots.push(x1)
    else if (y0 !== 0 && y0 < 0 !== y1 < 0) roots.push(narrow(worth, x0, x1))
    x0 = x1
    y0 = y1
  }
  const x = roots.sort((a, b) => Math.abs(a) - Math.abs(b))[0]
  if (x === undefined || x > 23) {
    throw new MoneyError(
      'No yearly return fits these amounts. Check the dates, and which ones came back.',
      'इन रकमों पर कोई सालाना रिटर्न नहीं बैठता। तारीख़ें देखें, और यह भी कि कौन सी रकम वापस आई।',
    )
  }
  return { rate: Math.exp(x) - 1, put, back, gain: back - put, days, several: roots.length > 1 }
}

function narrow(of: (x: number) => number, from: number, to: number): number {
  let [low, high] = [from, to]
  const below = of(low) < 0
  for (let turn = 0; turn < 100; turn += 1) {
    const middle = (low + high) / 2
    if (of(middle) < 0 === below) low = middle
    else high = middle
  }
  return (low + high) / 2
}
