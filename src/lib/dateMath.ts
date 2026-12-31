import { breakdown } from './dates'
import { plainDigits } from './digits'
import { type Formula } from './formula'
import type { Language } from './i18n'
import { dateLocale, showNumber } from './numberStyle'

export function parseDate(value: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim())
  if (!match) throw new Error('Choose a date.')
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  if (date.getFullYear() !== Number(match[1]) || date.getMonth() !== Number(match[2]) - 1) {
    throw new Error('That date is not valid.')
  }
  return date
}

export function formatLongDate(date: Date, locale = 'en-GB'): string {
  return date.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
}

export function isLeapYear(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
}

/** Calendar days from `start` to `end`, using local dates and ignoring clock time and DST. */
export function calendarDaysBetween(start: Date, end: Date): number {
  const from = Date.UTC(start.getFullYear(), start.getMonth(), start.getDate())
  const to = Date.UTC(end.getFullYear(), end.getMonth(), end.getDate())
  return Math.round((to - from) / 86_400_000)
}

export function dayOfYear(date: Date): number {
  const start = new Date(date.getFullYear(), 0, 1)
  return calendarDaysBetween(start, date) + 1
}

/** ISO-8601 week: weeks start on Monday, and week 1 contains the first Thursday. */
export function isoWeek(date: Date): { year: number; week: number } {
  const utc = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()))
  const day = utc.getUTCDay() || 7
  utc.setUTCDate(utc.getUTCDate() + 4 - day)
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1))
  const week = Math.ceil(((utc.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7)
  return { year: utc.getUTCFullYear(), week }
}

export function addCalendar(date: Date, years: number, months: number, days: number): Date {
  const next = new Date(date.getFullYear() + years, date.getMonth(), 1)
  next.setMonth(next.getMonth() + months)
  const last = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate()
  next.setDate(Math.min(date.getDate(), last))
  next.setDate(next.getDate() + days)
  return next
}

/** The gap in days, and in calendar years, months and days. All of them are negative when `end` comes first. */
export function spanBetween(start: Date, end: Date): { days: number; years: number; months: number; rest: number } {
  const { years, months, days: rest } = breakdown(start, end)
  const days = calendarDaysBetween(start, end)
  const signed = (value: number) => (days < 0 && value ? -value : value)
  return { days, years: signed(years), months: signed(months), rest: signed(rest) }
}

function readInt(raw: string | undefined, label: string): number {
  const text = plainDigits(String(raw ?? '')).trim()
  if (!/^-?\d+$/.test(text)) throw new Error(`Enter a whole number for ${label}.`)
  return Number(text)
}

/* ---------- Relative time ---------- */

export type RelUnit = 'second' | 'minute' | 'hour' | 'day' | 'week' | 'month' | 'year'

const MS: Record<RelUnit, number> = {
  second: 1000,
  minute: 60_000,
  hour: 3_600_000,
  day: 86_400_000,
  week: 604_800_000,
  month: 30.436875 * 86_400_000,
  year: 365.2425 * 86_400_000,
}

/**
 * How far `target` is from `now`, in one unit. Under 24 hours it counts
 * clock time; from a day up it counts calendar days, so a date two midnights
 * away is "in 2 days" whatever the hour. `auto` picks the largest sensible
 * unit and a whole number; a chosen unit keeps one decimal.
 */
export function relativeParts(
  target: Date,
  now: Date,
  unit: RelUnit | 'auto' = 'auto',
): { value: number; unit: RelUnit } {
  const ms = target.getTime() - now.getTime()
  const days = calendarDaysBetween(now, target)
  const one = (n: number) => Math.round(n * 10) / 10
  if (unit === 'auto') {
    const abs = Math.abs(ms)
    if (abs < MS.minute) return { value: Math.round(ms / MS.second), unit: 'second' }
    if (abs < MS.hour) return { value: Math.round(ms / MS.minute), unit: 'minute' }
    if (abs < MS.day || days === 0) return { value: Math.round(ms / MS.hour), unit: 'hour' }
    const d = Math.abs(days)
    if (d < 7) return { value: days, unit: 'day' }
    if (d < 30) return { value: Math.round(days / 7), unit: 'week' }
    if (d < 365) return { value: Math.round(days / 30.436875), unit: 'month' }
    return { value: Math.round(days / 365.2425), unit: 'year' }
  }
  if (unit === 'second' || unit === 'minute' || unit === 'hour') return { value: one(ms / MS[unit]), unit }
  if (unit === 'day') return { value: days, unit }
  return { value: one((days * MS.day) / MS[unit]), unit }
}

export function relativeTime(
  target: Date,
  now: Date,
  unit: RelUnit | 'auto' = 'auto',
  locale = 'en',
  numeric: 'always' | 'auto' = 'always',
): string {
  const parts = relativeParts(target, now, unit)
  return new Intl.RelativeTimeFormat(locale, { numeric }).format(parts.value, parts.unit)
}

const WORD_NUMBERS: Record<string, number> = {
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  couple: 2,
  few: 3,
  half: 0.5,
  एक: 1,
  दो: 2,
  तीन: 3,
  चार: 4,
  पाँच: 5,
  पांच: 5,
  छह: 6,
  सात: 7,
  आठ: 8,
  नौ: 9,
  दस: 10,
}

const UNIT_WORDS: [RegExp, RelUnit | 'fortnight'][] = [
  [/^(s|secs?|seconds?|सेकंड|सेकेंड)$/, 'second'],
  [/^(m|mins?|minutes?|मिनट)$/, 'minute'],
  [/^(h|hrs?|hours?|घंटे|घंटा|घण्टे)$/, 'hour'],
  [/^(d|days?|दिन|दिनों)$/, 'day'],
  [/^(w|wks?|weeks?|हफ़्ते|हफ्ते|हफ़्ता|हफ्ता|हफ़्तों|हफ्तों|सप्ताह)$/, 'week'],
  [/^(fortnights?)$/, 'fortnight'],
  [/^(mo|mos|months?|महीने|महीना|महीनों|माह)$/, 'month'],
  [/^(y|yrs?|years?|साल|सालों|वर्ष|बरस)$/, 'year'],
]

function unitOf(word: string): RelUnit | 'fortnight' | null {
  for (const [pattern, unit] of UNIT_WORDS) if (pattern.test(word)) return unit
  return null
}

/** Adds calendar months, keeping the clock time and clamping 31 Jan + 1 month to the month's last day. */
function addMonthsKeepTime(date: Date, months: number): Date {
  const whole = Math.trunc(months)
  const next = new Date(date)
  next.setDate(1)
  next.setMonth(next.getMonth() + whole)
  const last = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate()
  next.setDate(Math.min(date.getDate(), last))
  const rest = months - whole
  if (rest) next.setTime(next.getTime() + rest * MS.month)
  return next
}

function shift(date: Date, amount: number, unit: RelUnit | 'fortnight'): Date {
  if (unit === 'fortnight') return shift(date, amount * 2, 'week')
  if (unit === 'year') return addMonthsKeepTime(date, amount * 12)
  if (unit === 'month') return addMonthsKeepTime(date, amount)
  if (unit === 'day' || unit === 'week') {
    const days = amount * (unit === 'week' ? 7 : 1)
    const next = new Date(date)
    const whole = Math.trunc(days)
    next.setDate(next.getDate() + whole)
    if (days !== whole) next.setTime(next.getTime() + (days - whole) * MS.day)
    return next
  }
  return new Date(date.getTime() + amount * MS[unit])
}

/**
 * Turns "3 days ago", "in 2 weeks", "1 year 2 months from now", "next month",
 * "tomorrow", or Hindi such as "3 दिन पहले" / "2 हफ़्ते बाद" into a date.
 */
export function parseRelative(text: string, now: Date): Date {
  const input = plainDigits(text)
    .trim()
    .toLowerCase()
    .replace(/[.,!]+$/g, '')
    .replace(/\s+/g, ' ')
  if (!input) throw new Error('Type something like “3 days ago” or “in 2 weeks”.')
  const fixed: Record<string, [number, RelUnit]> = {
    now: [0, 'second'],
    'just now': [0, 'second'],
    'right now': [0, 'second'],
    today: [0, 'day'],
    अभी: [0, 'second'],
    आज: [0, 'day'],
    tomorrow: [1, 'day'],
    yesterday: [-1, 'day'],
    'day after tomorrow': [2, 'day'],
    'the day after tomorrow': [2, 'day'],
    'day before yesterday': [-2, 'day'],
    'the day before yesterday': [-2, 'day'],
  }
  if (fixed[input]) return shift(now, fixed[input][0], fixed[input][1])
  const nextLast = /^(next|last|previous|this coming|agle|pichhle)\s+(\S+)$/.exec(input)
  if (nextLast) {
    const unit = unitOf(nextLast[2])
    if (unit) return shift(now, /^(last|previous|pichhle)$/.test(nextLast[1]) ? -1 : 1, unit)
  }

  let body = input
  let sign = 0
  const before = /\s*(ago|before|earlier|back|पहले|पूर्व)$/
  const after = /\s*(from now|from today|later|hence|after|बाद|में|मे)$/
  if (before.test(body)) {
    sign = -1
    body = body.replace(before, '')
  } else if (after.test(body)) {
    sign = 1
    body = body.replace(after, '')
  }
  if (/^in\s+/.test(body)) {
    if (sign === -1) throw new Error('Use either “in …” or “… ago”, not both.')
    sign = 1
    body = body.replace(/^in\s+/, '')
  }
  if (!sign) throw new Error('Add “ago” or “in” so the direction is clear, for example “in 3 days”.')

  const tokens = body
    .replace(/(\d)(?=[^\d\s.,])/g, '$1 ')
    .split(/\s+|,\s*/)
    .filter((t) => t && t !== 'and' && t !== 'और' && t !== 'of')
  let date = new Date(now)
  let pending: number | null = null
  let used = 0
  for (const token of tokens) {
    const n = /^\d+(\.\d+)?$/.test(token) ? Number(token) : WORD_NUMBERS[token]
    if (n !== undefined && pending === null) {
      pending = n
      continue
    }
    const unit = unitOf(token)
    if (!unit) throw new Error(`“${token}” is not a unit this understands.`)
    date = shift(date, sign * (pending ?? 1), unit)
    pending = null
    used += 1
  }
  if (!used) throw new Error('Add a unit, such as days, weeks, or months.')
  return date
}

/* ---------- ISO 8601 ---------- */

export function parseClock(value: string): { h: number; m: number; s: number } {
  const text = plainDigits(value).trim()
  if (!text) return { h: 0, m: 0, s: 0 }
  const match = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(text)
  if (!match) throw new Error('Write the time as HH:MM or HH:MM:SS.')
  const [h, m, s] = [Number(match[1]), Number(match[2]), Number(match[3] ?? 0)]
  if (h > 23 || m > 59 || s > 59) throw new Error('That time is not valid.')
  return { h, m, s }
}

export function formatOffset(minutes: number): string {
  const sign = minutes < 0 ? '-' : '+'
  const abs = Math.abs(minutes)
  return `${sign}${String(Math.floor(abs / 60)).padStart(2, '0')}:${String(abs % 60).padStart(2, '0')}`
}

export type IsoForms = {
  date: string
  local: string
  utc: string
  week: string
  ordinal: string
  basic: string
  unix: number
}

/** A wall-clock date and time at a UTC offset (in minutes east of UTC), in the common ISO 8601 forms. */
export function isoForms(date: Date, clock: { h: number; m: number; s: number }, offsetMinutes: number): IsoForms {
  const y = date.getFullYear()
  const mo = date.getMonth()
  const d = date.getDate()
  const pad = (n: number, w = 2) => String(n).padStart(w, '0')
  const day = `${y}-${pad(mo + 1)}-${pad(d)}`
  const time = `${pad(clock.h)}:${pad(clock.m)}:${pad(clock.s)}`
  const instant = Date.UTC(y, mo, d, clock.h, clock.m, clock.s) - offsetMinutes * 60_000
  const week = isoWeek(date)
  const weekday = date.getDay() || 7
  return {
    date: day,
    local: `${day}T${time}${formatOffset(offsetMinutes)}`,
    utc: new Date(instant).toISOString().replace('.000Z', 'Z'),
    week: `${week.year}-W${pad(week.week)}-${weekday}`,
    ordinal: `${y}-${pad(dayOfYear(date), 3)}`,
    basic: `${day.replace(/-/g, '')}T${time.replace(/:/g, '')}${formatOffset(offsetMinutes).replace(':', '')}`,
    unix: Math.floor(instant / 1000),
  }
}

export type DurationParts = {
  negative: boolean
  years: number
  months: number
  weeks: number
  days: number
  hours: number
  minutes: number
  seconds: number
}

const DURATION_KEYS: (keyof Omit<DurationParts, 'negative'>)[] = [
  'years',
  'months',
  'weeks',
  'days',
  'hours',
  'minutes',
  'seconds',
]

export function parseIsoDuration(text: string): DurationParts {
  const num = '(\\d+(?:[.,]\\d+)?)'
  const pattern = new RegExp(
    `^([+-])?P(?:${num}Y)?(?:${num}M)?(?:${num}W)?(?:${num}D)?(?:T(?:${num}H)?(?:${num}M)?(?:${num}S)?)?$`,
    'i',
  )
  const value = text.trim()
  const match = pattern.exec(value)
  if (!match || /T$/i.test(value) || /^[+-]?P$/i.test(value)) {
    throw new Error('Use an ISO 8601 duration such as P1Y2M10DT2H30M or PT45S.')
  }
  const read = (i: number) => (match[i] ? Number(match[i].replace(',', '.')) : 0)
  return {
    negative: match[1] === '-',
    years: read(2),
    months: read(3),
    weeks: read(4),
    days: read(5),
    hours: read(6),
    minutes: read(7),
    seconds: read(8),
  }
}

/** Total seconds, counting a year as 365 days and a month as 30. */
export function durationSeconds(parts: DurationParts): number {
  const total =
    parts.years * 365 * 86_400 +
    parts.months * 30 * 86_400 +
    parts.weeks * 7 * 86_400 +
    parts.days * 86_400 +
    parts.hours * 3600 +
    parts.minutes * 60 +
    parts.seconds
  return parts.negative ? -total : total
}

const DURATION_HI: Record<string, string> = {
  years: 'साल',
  months: 'महीने',
  weeks: 'हफ़्ते',
  days: 'दिन',
  hours: 'घंटे',
  minutes: 'मिनट',
  seconds: 'सेकंड',
}

export function durationText(parts: DurationParts, language: Language = 'en'): string {
  if (language === 'hi') {
    const pieces = DURATION_KEYS.filter((key) => parts[key]).map((key) => `${parts[key]} ${DURATION_HI[key]}`)
    if (!pieces.length) return 'शून्य'
    const joined = pieces.length > 1 ? `${pieces.slice(0, -1).join(', ')} और ${pieces.at(-1)}` : pieces[0]
    return parts.negative ? `ऋण ${joined}` : joined
  }
  const names: Record<string, string> = {
    years: 'year',
    months: 'month',
    weeks: 'week',
    days: 'day',
    hours: 'hour',
    minutes: 'minute',
    seconds: 'second',
  }
  const pieces = DURATION_KEYS.filter((key) => parts[key]).map(
    (key) => `${parts[key]} ${names[key]}${parts[key] === 1 ? '' : 's'}`,
  )
  if (!pieces.length) return 'zero'
  const joined = pieces.length > 1 ? `${pieces.slice(0, -1).join(', ')} and ${pieces[pieces.length - 1]}` : pieces[0]
  return parts.negative ? `minus ${joined}` : joined
}

export function buildIsoDuration(parts: Partial<Omit<DurationParts, 'negative'>>): string {
  const n = (key: keyof Omit<DurationParts, 'negative'>) => {
    const value = parts[key] ?? 0
    if (!Number.isFinite(value) || value < 0) throw new Error('Use zero or more for each part.')
    return value
  }
  const date = [
    ['Y', n('years')],
    ['M', n('months')],
    ['W', n('weeks')],
    ['D', n('days')],
  ] as const
  const time = [
    ['H', n('hours')],
    ['M', n('minutes')],
    ['S', n('seconds')],
  ] as const
  const head = date
    .filter(([, v]) => v)
    .map(([k, v]) => `${v}${k}`)
    .join('')
  const tail = time
    .filter(([, v]) => v)
    .map(([k, v]) => `${v}${k}`)
    .join('')
  if (!head && !tail) return 'PT0S'
  return `P${head}${tail ? `T${tail}` : ''}`
}

/* ---------- Countdown ---------- */

export type Countdown = {
  past: boolean
  days: number
  hours: number
  minutes: number
  seconds: number
  totalMs: number
}

/** Whole days, hours, minutes and seconds to `target`, or since it once it has passed. */
export function countdownParts(target: number, now: number): Countdown {
  const diff = target - now
  const past = diff < 0
  // Count up in whole seconds once past, so 0:00:00 is shown for exactly one second.
  const total = past ? Math.floor(-diff / 1000) : Math.ceil(diff / 1000)
  return {
    past,
    days: Math.floor(total / 86_400),
    hours: Math.floor((total % 86_400) / 3600),
    minutes: Math.floor((total % 3600) / 60),
    seconds: total % 60,
    totalMs: Math.abs(diff),
  }
}

const OFFSETS = [
  -720, -660, -600, -540, -480, -420, -360, -300, -240, -210, -180, -120, -60, 0, 60, 120, 180, 210, 240, 270, 300, 330,
  345, 360, 390, 420, 480, 540, 570, 600, 660, 720, 780,
]

const L_YES = { en: 'Yes', hi: 'हाँ' }
const L_NO = { en: 'No', hi: 'नहीं' }

/** The calculators of /dates, with their words in one language. */
export function dateFormulas(language: Language): Formula[] {
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const locale = dateLocale(language)
  const yesNo = (yes: boolean) => (yes ? L_YES : L_NO)[language]
  const formulas: Formula[] = [
    {
      id: 'inspect',
      label: L('Week and day of year', 'सप्ताह और साल का दिन'),
      hint: L(
        'ISO week number, weekday, and how far the date sits into its year.',
        'ISO सप्ताह संख्या, वार, और साल में यह कौन-सा दिन है।',
      ),
      fields: [{ id: 'date', label: L('Date', 'तारीख'), date: true, sample: '2026-01-01' }],
      run: (raw) => {
        const date = parseDate(raw.date ?? '')
        const week = isoWeek(date)
        const day = dayOfYear(date)
        const length = isLeapYear(date.getFullYear()) ? 366 : 365
        return [
          { label: L('Weekday', 'वार'), value: date.toLocaleDateString(locale, { weekday: 'long' }) },
          { label: L('ISO week', 'ISO सप्ताह'), value: `${week.year}-W${String(week.week).padStart(2, '0')}` },
          { label: L('Day of year', 'साल का दिन'), value: L(`${day} of ${length}`, `${length} में से ${day}`) },
          { label: L('Leap year', 'लीप वर्ष'), value: yesNo(isLeapYear(date.getFullYear())) },
        ]
      },
    },
    {
      id: 'add',
      label: L('Add or subtract', 'जोड़ें या घटाएँ'),
      hint: L(
        'Moves a calendar date by years, months, and days. Month ends clamp, so 31 January plus one month is 28 or 29 February.',
        'तारीख को साल, महीने और दिन से आगे या पीछे ले जाता है। महीने का आख़िरी दिन वहीं रुकता है, इसलिए 31 जनवरी में एक महीना जोड़ने पर 28 या 29 फ़रवरी आती है।',
      ),
      fields: [
        { id: 'date', label: L('Start', 'शुरू'), date: true, sample: '2026-01-31' },
        { id: 'years', label: L('Years', 'साल'), sample: '0', signed: true },
        { id: 'months', label: L('Months', 'महीने'), sample: '1', signed: true },
        { id: 'days', label: L('Days', 'दिन'), sample: '0', signed: true },
      ],
      run: (raw) => {
        const next = addCalendar(
          parseDate(raw.date ?? ''),
          readInt(raw.years, 'years'),
          readInt(raw.months, 'months'),
          readInt(raw.days, 'days'),
        )
        return [{ label: L('Result', 'नतीजा'), value: formatLongDate(next, locale) }]
      },
    },
    {
      id: 'between',
      label: L('Between two dates', 'दो तारीखों के बीच'),
      hint: L(
        'Total days, and the same span in calendar years, months, and days.',
        'कुल दिन, और वही अंतर साल, महीने और दिन में।',
      ),
      fields: [
        { id: 'from', label: L('From', 'कब से'), date: true, sample: '2024-02-29' },
        { id: 'to', label: L('To', 'कब तक'), date: true, sample: '2026-03-01' },
      ],
      run: (raw) => {
        const span = spanBetween(parseDate(raw.from ?? ''), parseDate(raw.to ?? ''))
        const sign = span.days < 0 ? '−' : ''
        return [
          { label: L('Days', 'दिन'), value: String(span.days) },
          {
            label: L('Calendar', 'साल, महीने, दिन'),
            value: L(
              `${sign}${Math.abs(span.years)}y ${Math.abs(span.months)}m ${Math.abs(span.rest)}d`,
              `${sign}${Math.abs(span.years)} साल ${Math.abs(span.months)} महीने ${Math.abs(span.rest)} दिन`,
            ),
          },
        ]
      },
    },
    {
      id: 'leap',
      label: L('Leap year', 'लीप वर्ष'),
      hint: L(
        'A year is a leap year when it is divisible by 4, except century years, which must be divisible by 400.',
        'जो साल 4 से बँट जाए, वह लीप वर्ष है। सौ पर ख़त्म होने वाले साल 400 से बँटने चाहिए।',
      ),
      fields: [{ id: 'year', label: L('Year', 'साल'), sample: '2028' }],
      run: (raw) => {
        const year = readInt(raw.year, 'year')
        return [
          { label: L('Leap year', 'लीप वर्ष'), value: yesNo(isLeapYear(year)) },
          { label: L('Days', 'दिन'), value: isLeapYear(year) ? '366' : '365' },
        ]
      },
    },
    {
      id: 'relative',
      label: L('Relative time', 'कितने समय पहले या बाद'),
      hint: L(
        'How far a date is from now, in words such as “3 days ago” or “in 2 weeks”. Under a day it counts hours; from a day up it counts calendar days.',
        'तारीख अभी से कितनी दूर है, जैसे “3 दिन पहले” या “2 हफ़्ते में”। एक दिन से कम हो तो घंटे गिने जाते हैं, उससे ज़्यादा हो तो दिन।',
      ),
      fields: [
        { id: 'date', label: L('Date', 'तारीख'), date: true, sample: '2026-12-25' },
        { id: 'time', label: L('Time (HH:MM, optional)', 'समय (HH:MM, चाहें तो)'), sample: '09:00', text: true },
        {
          id: 'unit',
          label: L('Unit', 'इकाई'),
          sample: 'auto',
          options: [
            { value: 'auto', label: L('Best fit', 'जो सबसे ठीक हो') },
            { value: 'second', label: L('Seconds', 'सेकंड') },
            { value: 'minute', label: L('Minutes', 'मिनट') },
            { value: 'hour', label: L('Hours', 'घंटे') },
            { value: 'day', label: L('Days', 'दिन') },
            { value: 'week', label: L('Weeks', 'हफ़्ते') },
            { value: 'month', label: L('Months', 'महीने') },
            { value: 'year', label: L('Years', 'साल') },
          ],
        },
        {
          id: 'locale',
          label: L('Language', 'भाषा'),
          sample: language,
          options: [
            { value: 'en', label: 'English' },
            { value: 'hi', label: 'हिन्दी' },
          ],
        },
        {
          id: 'numeric',
          label: L('Style', 'शैली'),
          sample: 'always',
          options: [
            { value: 'always', label: L('Numbers (1 day ago)', 'संख्या (1 दिन पहले)') },
            { value: 'auto', label: L('Words (yesterday)', 'शब्द (कल)') },
          ],
        },
      ],
      run: (raw) => {
        const date = parseDate(raw.date ?? '')
        const clock = parseClock(raw.time ?? '')
        date.setHours(clock.h, clock.m, clock.s)
        const now = new Date()
        const unit = (raw.unit || 'auto') as RelUnit | 'auto'
        const numeric = raw.numeric === 'auto' ? 'auto' : 'always'
        return [
          { label: L('Relative', 'अभी से'), value: relativeTime(date, now, unit, raw.locale || 'en', numeric) },
          {
            label: L('Other language', 'दूसरी भाषा में'),
            value: relativeTime(date, now, unit, raw.locale === 'hi' ? 'en' : 'hi', numeric),
          },
          { label: L('Exact days', 'ठीक दिन'), value: String(calendarDaysBetween(now, date)) },
        ]
      },
    },
    {
      id: 'from-relative',
      label: L('Relative text to date', 'शब्दों से तारीख'),
      hint: L(
        'Type “3 days ago”, “in 2 weeks”, “1 year 2 months from now”, “next month”, or Hindi such as “3 दिन पहले”. Counted from now.',
        '“3 दिन पहले”, “2 हफ़्ते बाद” लिखें, या अंग्रेज़ी में “in 2 weeks”, “next month”। गिनती अभी से होती है।',
      ),
      fields: [{ id: 'text', label: L('When', 'कब'), sample: L('in 2 weeks', '2 हफ़्ते बाद'), text: true }],
      run: (raw) => {
        const now = new Date()
        const date = parseRelative(raw.text ?? '', now)
        const time = date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
        return [
          { label: L('Date', 'तारीख'), value: formatLongDate(date, locale) },
          { label: L('Time', 'समय'), value: time },
          { label: 'ISO', value: date.toISOString().replace(/\.\d{3}Z$/, 'Z') },
        ]
      },
    },
    {
      id: 'iso',
      label: L('ISO 8601 formats', 'ISO 8601 के रूप'),
      hint: L(
        'A date and time written in the common ISO 8601 forms: calendar date, date-time with offset, UTC, week date, and ordinal date.',
        'तारीख और समय ISO 8601 के आम रूपों में: तारीख, UTC अंतर के साथ तारीख-समय, UTC, सप्ताह वाली तारीख और साल के दिन वाली तारीख।',
      ),
      fields: [
        { id: 'date', label: L('Date', 'तारीख'), date: true, sample: '2026-12-01' },
        { id: 'time', label: L('Time (HH:MM:SS)', 'समय (HH:MM:SS)'), sample: '10:30:00', text: true },
        {
          id: 'offset',
          label: L('UTC offset', 'UTC से अंतर'),
          sample: 'local',
          options: [
            { value: 'local', label: L('This device', 'यह डिवाइस') },
            ...OFFSETS.map((m) => ({ value: String(m), label: `UTC${formatOffset(m)}` })),
          ],
        },
      ],
      run: (raw) => {
        const date = parseDate(raw.date ?? '')
        if (!(raw.time ?? '').trim()) throw new Error('Enter a time. For midnight, type 00:00.')
        const clock = parseClock(raw.time ?? '')
        const offset =
          !raw.offset || raw.offset === 'local'
            ? -new Date(
                date.getFullYear(),
                date.getMonth(),
                date.getDate(),
                clock.h,
                clock.m,
                clock.s,
              ).getTimezoneOffset()
            : Number(raw.offset)
        const forms = isoForms(date, clock, offset)
        return [
          { label: L('Date', 'तारीख'), value: forms.date },
          { label: L('Date-time with offset', 'अंतर के साथ तारीख-समय'), value: forms.local },
          { label: 'UTC', value: forms.utc },
          { label: L('Week date', 'सप्ताह वाली तारीख'), value: forms.week },
          { label: L('Ordinal date', 'साल के दिन वाली तारीख'), value: forms.ordinal },
          { label: L('Basic (compact)', 'छोटा रूप'), value: forms.basic },
          { label: L('Unix seconds', 'Unix सेकंड'), value: String(forms.unix) },
        ]
      },
    },
    {
      id: 'duration',
      label: L('Read an ISO duration', 'ISO अवधि पढ़ें'),
      hint: L(
        'Reads PnYnMnWnDTnHnMnS into words and seconds. For seconds, a year counts as 365 days and a month as 30.',
        'PnYnMnWnDTnHnMnS को शब्दों और सेकंड में बताता है। सेकंड के लिए साल 365 दिन और महीना 30 दिन का माना जाता है।',
      ),
      fields: [{ id: 'text', label: L('Duration', 'अवधि'), sample: 'P1Y2M10DT2H30M', text: true }],
      run: (raw) => {
        const parts = parseIsoDuration(raw.text ?? '')
        const seconds = durationSeconds(parts)
        return [
          { label: L('In words', 'शब्दों में'), value: durationText(parts, language) },
          { label: L('Seconds', 'सेकंड'), value: showNumber(seconds, { maximumFractionDigits: 3 }) },
          { label: L('Days', 'दिन'), value: showNumber(seconds / 86_400, { maximumFractionDigits: 4 }) },
        ]
      },
    },
    {
      id: 'build-duration',
      label: L('Build an ISO duration', 'ISO अवधि बनाएँ'),
      hint: L('Fill in any parts; empty ones are left out.', 'जो हिस्से चाहिए, भरें। ख़ाली हिस्से छोड़ दिए जाते हैं।'),
      fields: [
        { id: 'years', label: L('Years', 'साल'), sample: '0' },
        { id: 'months', label: L('Months', 'महीने'), sample: '0' },
        { id: 'weeks', label: L('Weeks', 'हफ़्ते'), sample: '0' },
        { id: 'days', label: L('Days', 'दिन'), sample: '1' },
        { id: 'hours', label: L('Hours', 'घंटे'), sample: '2' },
        { id: 'minutes', label: L('Minutes', 'मिनट'), sample: '30' },
        { id: 'seconds', label: L('Seconds', 'सेकंड'), sample: '0' },
      ],
      run: (raw) => {
        const read = (key: string) => {
          const text = plainDigits(raw[key] ?? '').trim()
          if (!text) return 0
          const n = Number(text)
          if (!Number.isFinite(n) || n < 0) throw new Error(`Enter zero or more for ${key}.`)
          return n
        }
        const parts = {
          years: read('years'),
          months: read('months'),
          weeks: read('weeks'),
          days: read('days'),
          hours: read('hours'),
          minutes: read('minutes'),
          seconds: read('seconds'),
        }
        const iso = buildIsoDuration(parts)
        const full = { ...parts, negative: false }
        return [
          { label: 'ISO 8601', value: iso },
          { label: L('In words', 'शब्दों में'), value: durationText(full, language) },
          { label: L('Seconds', 'सेकंड'), value: showNumber(durationSeconds(full)) },
        ]
      },
    },
  ]
  if (language !== 'hi') return formulas
  return formulas.map((formula) => ({
    ...formula,
    run: (raw) => {
      try {
        return formula.run(raw)
      } catch (error) {
        throw new Error(errorInHindi(error instanceof Error ? error.message : ''))
      }
    },
  }))
}

export const DATE_FORMULAS: Formula[] = dateFormulas('en')

const PART_HI: Record<string, string> = { ...DURATION_HI, year: 'साल' }

const ERRORS_HI: [RegExp, string | ((part: string) => string)][] = [
  [/^Choose a date/, 'तारीख चुनें।'],
  [/^That date is not valid/, 'यह तारीख सही नहीं है।'],
  [/^Enter a whole number for (.+)\.$/, (part) => `${PART_HI[part] ?? part} में पूरी संख्या लिखें।`],
  [/^Type something like/, '“3 दिन पहले” या “2 हफ़्ते बाद” जैसा कुछ लिखें।'],
  [/^Use either “in/, '“in …” या “… ago” में से एक ही लिखें, दोनों नहीं।'],
  [/^Add “ago” or “in”/, '“पहले” या “बाद” भी लिखें, जैसे “3 दिन बाद”।'],
  [/^“(.+)” is not a unit/, (word) => `“${word}” कौन-सी इकाई है, यह समझ नहीं आया।`],
  [/^Add a unit/, 'इकाई भी लिखें, जैसे दिन, हफ़्ते या महीने।'],
  [/^Write the time as/, 'समय HH:MM या HH:MM:SS में लिखें।'],
  [/^That time is not valid/, 'यह समय सही नहीं है।'],
  [/^Use an ISO 8601 duration/, 'ISO 8601 अवधि लिखें, जैसे P1Y2M10DT2H30M या PT45S।'],
  [/^Use zero or more/, 'हर हिस्से में शून्य या उससे ज़्यादा लिखें।'],
  [/^Enter a time\. For midnight/, 'समय लिखें। आधी रात के लिए 00:00 लिखें।'],
  [/^Enter zero or more for (.+)\.$/, (part) => `${PART_HI[part] ?? part} में शून्य या उससे ज़्यादा लिखें।`],
]

function errorInHindi(message: string): string {
  for (const [pattern, hindi] of ERRORS_HI) {
    const found = pattern.exec(message)
    if (found) return typeof hindi === 'string' ? hindi : hindi(found[1])
  }
  return 'इसका हिसाब नहीं लग सका।'
}
