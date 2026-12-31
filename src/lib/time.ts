import { plainDigits } from './digits'

const TZ_FALLBACK = 'UTC'

export const COMMON_ZONES = [
  'UTC',
  'Asia/Kolkata',
  'Asia/Dubai',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Europe/London',
  'Europe/Paris',
  'Europe/Berlin',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'America/Sao_Paulo',
  'Australia/Sydney',
  'Pacific/Auckland',
] as const

export type Instant = {
  date: Date
  unixSec: number
  unixMs: number
  iso: string
}

/** What a bare number counts, from 1 January 1970. */
export const UNIX_UNITS = ['s', 'ms', 'us', 'ns'] as const
export type UnixUnit = (typeof UNIX_UNITS)[number]

/** 09/03/2026 is 9 March in most of the world and 3 September in the United States. */
export type DateOrder = 'dmy' | 'mdy'

export type Reading =
  | { kind: 'now' }
  /** `meant` is the date the number could be instead: 2026 or 20260309. */
  | { kind: 'unix'; unit: UnixUnit; meant: string | null }
  /** `zone` is null when the text names its own. `unsure` when day and month could be the other way round. */
  | { kind: 'date'; zone: string | null; order: DateOrder | null; unsure: boolean }

export type TimeProblem = 'unclear' | 'impossible' | 'range'

export type Moment = { instant: Instant; reading: Reading; problem: null } | { instant: null; problem: TimeProblem }

type Options = { now?: Date; zone?: string; order?: DateOrder; unit?: UnixUnit }

const MONTHS =
  'jan जन|feb फ़र फर|mar मार्च|apr अप्र|may मई|jun जून|jul जुल|aug अग|sep सित|oct अक्तू अक्टू|nov नव|dec दिस'
    .split('|')
    .map((names) => names.split(' '))

/** The furthest a date can be from 1970 in a browser. */
const FURTHEST = 8.64e15

/** 17:30, 17:30:05.123, 5:30 pm or 5 pm. */
const TIME = String.raw`(\d{1,2})(?::(\d{2})(?::(\d{2})(?:[.,](\d+))?)?|(?=\s*[ap]\.?m))\s*([ap]\.?m\.?)?`
const ZONE = String.raw`(z|ist|(?:utc|gmt)?\s*[+-]\d{1,2}(?::?\d{2})?|utc|gmt)?`
const CLOCK = String.raw`(?:(?:\s*t\s*|\s*,?\s+(?:at\s+)?)${TIME}\s*${ZONE})?`
const NAME = String.raw`([\p{L}\p{M}.]+)`

const YEAR_FIRST = new RegExp(String.raw`^(\d{4})[-/.](\d{1,2})(?:[-/.](\d{1,2})${CLOCK})?$`, 'iu')
const YEAR_LAST = new RegExp(String.raw`^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})${CLOCK}$`, 'iu')
const DAY_NAME = new RegExp(String.raw`^(\d{1,2})(?:st|nd|rd|th)?[-/\s]+${NAME}[-/,\s]+(\d{4}|\d{2})${CLOCK}$`, 'iu')
const NAME_DAY = new RegExp(String.raw`^${NAME}\s+(\d{1,2})(?:st|nd|rd|th)?[,\s]+(\d{4})${CLOCK}$`, 'iu')
/** What `date` prints: Mar 9 12:00:00 UTC 2026. */
const UNIX_DATE = new RegExp(String.raw`^${NAME}\s+(\d{1,2})\s+${TIME}\s*${ZONE}\s+(\d{4})$`, 'iu')

function unixMs(digits: string, unit: UnixUnit): number {
  if (unit === 's') {
    const [whole, part = ''] = digits.split('.')
    // Digit by digit: 1710000000.123 × 1000 is not a whole number on its own.
    const ms = Number(whole) * 1000 + (digits.startsWith('-') ? -1 : 1) * Number(`${part}000`.slice(0, 3))
    return ms
  }
  const value = Number(digits)
  return Math.floor(unit === 'ms' ? value : value / (unit === 'us' ? 1e3 : 1e6))
}

/** Seconds have 10 digits today, and each finer unit three more. */
function likelyUnit(digits: string): UnixUnit {
  const { length } = digits.replace(/^-/, '').split('.')[0].replace(/^0+/, '')
  if (length <= 10 || digits.includes('.')) return 's'
  return length <= 14 ? 'ms' : length <= 17 ? 'us' : 'ns'
}

function meantDate(digits: string): string | null {
  if (/^(?:19|20)\d{2}$/.test(digits)) return `${digits}-01-01`
  const [, year, month, day] = /^((?:19|20)\d{2})(\d{2})(\d{2})$/.exec(digits) ?? []
  return year && isDay(Number(year), Number(month), Number(day)) ? `${year}-${month}-${day}` : null
}

const isDay = (year: number, month: number, day: number) =>
  month >= 1 && month <= 12 && day >= 1 && day <= new Date(Date.UTC(2000 + (year % 400), month, 0)).getUTCDate()

function monthOf(name: string): number {
  const low = name.toLowerCase()
  return MONTHS.findIndex((starts) => starts.some((start) => low.startsWith(start))) + 1
}

/** How far the clocks of a zone are ahead of UTC at a moment, in milliseconds. */
function zoneAhead(ms: number, zone: string): number {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      hourCycle: 'h23',
      era: 'short',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    })
      .formatToParts(ms)
      .map(({ type, value }) => [type, value]),
  )
  const year = parts.era?.startsWith('B') ? 1 - Number(parts.year) : Number(parts.year)
  const wall = utc(year, Number(parts.month), Number(parts.day), [
    Number(parts.hour),
    Number(parts.minute),
    Number(parts.second),
  ])
  return wall - Math.floor(ms / 1000) * 1000
}

/** Date.UTC takes the years 0 to 99 for 1900 to 1999. */
function utc(year: number, month: number, day: number, [hour, minute, second]: number[]): number {
  const date = new Date(0)
  date.setUTCFullYear(year, month - 1, day)
  date.setUTCHours(hour, minute, second)
  return date.getTime()
}

type Clock = { time: number[]; ms: number; ahead: number | null }

/** The groups of TIME and ZONE. Null when there is no such time of day. */
function readClock(groups: (string | undefined)[]): Clock | null {
  const [hour, minute = '0', second = '0', fraction = '', half, zone] = groups
  if (hour === undefined) return { time: [0, 0, 0], ms: 0, ahead: null }
  let h = Number(hour)
  if (half) {
    if (h < 1 || h > 12) return null
    h = (h % 12) + (/^p/i.test(half) ? 12 : 0)
  }
  if (h > 23 || Number(minute) > 59 || Number(second) > 59) return null
  let ahead: number | null = null
  if (zone) {
    const [, sign, hours, minutes = '0'] = /([+-])(\d{1,2}):?(\d{2})?$/.exec(zone) ?? []
    if (/^ist$/i.test(zone)) ahead = 330
    else ahead = sign ? (sign === '-' ? -1 : 1) * (Number(hours) * 60 + Number(minutes)) : 0
    if (Math.abs(ahead) > 14 * 60) return null
  }
  return { time: [h, Number(minute), Number(second)], ms: Number(`${fraction}000`.slice(0, 3)), ahead }
}

type Written = { year: number; month: number; day: number; clock: (string | undefined)[]; order: DateOrder | null }

/** 24 is 2024 and 85 is 1985. */
const fullYear = (year: string) => Number(year) + (year.length === 4 ? 0 : Number(year) < 70 ? 2000 : 1900)

/** The day, month and year in a text, before anyone has checked that there is such a day. */
function readWritten(text: string, order: DateOrder): (Written & { unsure: boolean }) | null {
  let found = YEAR_FIRST.exec(text)
  if (found) {
    const [, year, month, day = '1', ...clock] = found
    return { year: Number(year), month: Number(month), day: Number(day), clock, order: null, unsure: false }
  }
  found = YEAR_LAST.exec(text)
  if (found) {
    const [, one, two, last, ...clock] = found
    const [a, b] = [Number(one), Number(two)]
    const either = a <= 12 && b <= 12
    const used: DateOrder = either ? order : b > 12 && a <= 12 ? 'mdy' : 'dmy'
    const [day, month] = used === 'dmy' ? [a, b] : [b, a]
    return { year: fullYear(last), month, day, clock, order: used, unsure: either && a !== b }
  }
  found = DAY_NAME.exec(text)
  if (found) {
    const [, day, name, year, ...clock] = found
    return named(year, name, day, clock)
  }
  found = NAME_DAY.exec(text)
  if (found) {
    const [, name, day, year, ...clock] = found
    return named(year, name, day, clock)
  }
  found = UNIX_DATE.exec(text)
  if (!found) return null
  const [, name, day, ...rest] = found
  return named(rest.pop()!, name, day, rest)
}

function named(year: string, name: string, day: string, clock: (string | undefined)[]) {
  const month = monthOf(name)
  return month ? { year: fullYear(year), month, day: Number(day), clock, order: null, unsure: false } : null
}

/**
 * Reads a Unix time or a written date and says how it was read, because the
 * same text can mean two things. A date without a time zone is taken to be in
 * `zone`. A day that does not exist, such as 30 February, is refused instead
 * of being moved to the next month.
 */
export function readMoment(input: string, options: Options = {}): Moment {
  const { now = new Date(), zone = Intl.DateTimeFormat().resolvedOptions().timeZone || TZ_FALLBACK } = options
  const text = plainDigits(input)
    .replace(/[\u2212\u2013]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
  if (!text) return { instant: fromDate(now), reading: { kind: 'now' }, problem: null }

  const digits = text.replace(/(?<=\d)[,_](?=\d{2,3}(?:\D|$))/g, '').replace(/^\+/, '')
  if (/^-?\d+(?:\.\d+)?$/.test(digits)) {
    const unit = options.unit ?? likelyUnit(digits)
    const ms = unixMs(digits, unit)
    if (!(Math.abs(ms) <= FURTHEST)) return { instant: null, problem: 'range' }
    return { instant: fromDate(new Date(ms)), reading: { kind: 'unix', unit, meant: meantDate(digits) }, problem: null }
  }

  const written = readWritten(
    text
      // "Mon, 09 Mar", "(India Standard Time)" and the colon of a server log say nothing new.
      .replace(/^(?:sun|mon|tue|wed|thu|fri|sat)[a-z]*,?\s+/i, '')
      .replace(/\s*\([^)]*\)$/, '')
      .replace(/^(\d{1,2}\/[a-z]{3}\/\d{4}):/i, '$1 '),
    options.order ?? 'dmy',
  )
  if (!written) return { instant: null, problem: 'unclear' }
  const { year, month, day, order, unsure } = written
  const clock = readClock(written.clock)
  if (!clock || !isDay(year, month, day)) return { instant: null, problem: 'impossible' }
  const wall = utc(year, month, day, clock.time)
  let ms = wall - (clock.ahead ?? 0) * 60_000
  if (clock.ahead === null) {
    // The clocks may have changed between the first guess and the real moment.
    ms = wall - zoneAhead(wall, zone)
    ms = wall - zoneAhead(ms, zone)
  }
  return {
    instant: fromDate(new Date(ms + clock.ms)),
    reading: { kind: 'date', zone: clock.ahead === null ? zone : null, order, unsure },
    problem: null,
  }
}

export const parseInstant = (input: string, now = new Date()): Instant | null => readMoment(input, { now }).instant

/** The order the visitor's own dates are written in. */
export function usualOrder(locale: string): DateOrder {
  const parts = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'numeric', year: 'numeric' }).formatToParts()
  return parts.findIndex(({ type }) => type === 'month') < parts.findIndex(({ type }) => type === 'day') ? 'mdy' : 'dmy'
}

export function fromDate(date: Date): Instant {
  return {
    date,
    unixSec: Math.floor(date.getTime() / 1000),
    unixMs: date.getTime(),
    iso: date.toISOString(),
  }
}

export function formatInZone(date: Date, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: timeZone || TZ_FALLBACK,
      weekday: 'short',
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
      timeZoneName: 'short',
    }).format(date)
  } catch {
    return formatInZone(date, TZ_FALLBACK)
  }
}

export function zoneOffset(date: Date, timeZone: string): string {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      timeZoneName: 'shortOffset',
      hour: '2-digit',
    }).formatToParts(date)
    return parts.find((p) => p.type === 'timeZoneName')?.value ?? timeZone
  } catch {
    return timeZone
  }
}
