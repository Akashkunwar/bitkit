import { dateLocale } from './numberStyle'

export type DateParts = { years: number; months: number; days: number }

export type DateSpan = {
  /** Calendar-aware breakdown, the way people say an age out loud. */
  parts: DateParts
  totalDays: number
  totalWeeks: number
  totalMonths: number
  totalHours: number
  totalMinutes: number
  weekdays: number
  weekendDays: number
}

/** Midnight local time, so day arithmetic never trips over DST or a stray clock. */
export function atMidnight(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

export function parseDate(value: string): Date | null {
  if (!value) return null
  const [y, m, d] = value.split('-').map(Number)
  if (!y || !m || !d) return null
  const date = new Date(y, m - 1, d)
  // Rejects impossible dates like 2026-02-31, which Date would roll forward.
  return date.getMonth() === m - 1 && date.getDate() === d ? date : null
}

export function toInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export type CalendarCell = { iso: string; inMonth: boolean }

/** Six weeks starting on Sunday, so the grid lines up the way a wall calendar does. */
export function calendarCells(year: number, month: number): CalendarCell[] {
  const first = new Date(year, month, 1)
  const start = new Date(year, month, 1 - first.getDay())
  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + index)
    return { iso: toInput(date), inMonth: date.getMonth() === month }
  })
}

export function daysInMonth(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate()
}

/**
 * Years/months/days between two dates, borrowing from the *previous* month the
 * way a person counts. "1 Jan to 1 Mar" is two months, not 59 days rounded.
 */
/** Adds whole months, clamping the day so 31 Jan + 1 month is 28 Feb, not 3 Mar. */
export function addMonthsClamped(date: Date, months: number): Date {
  const anchor = new Date(date.getFullYear(), date.getMonth() + months, 1)
  anchor.setDate(Math.min(date.getDate(), daysInMonth(anchor.getFullYear(), anchor.getMonth())))
  return anchor
}

export function breakdown(from: Date, to: Date): DateParts {
  let start = atMidnight(from)
  let end = atMidnight(to)
  if (start > end) [start, end] = [end, start]

  // Count whole months by advancing the start date rather than subtracting
  // day-of-month fields: a single "borrow" from the previous month is not
  // always enough (31 Jan to 1 Mar borrows 28 and is still short).
  let months = (end.getFullYear() - start.getFullYear()) * 12 + (end.getMonth() - start.getMonth())
  if (addMonthsClamped(start, months) > end) months -= 1

  const anchor = addMonthsClamped(start, months)
  const days = Math.round((end.getTime() - anchor.getTime()) / 86_400_000)

  return { years: Math.floor(months / 12), months: months % 12, days }
}

export function countWeekdays(from: Date, to: Date): { weekdays: number; weekendDays: number } {
  let start = atMidnight(from)
  let end = atMidnight(to)
  if (start > end) [start, end] = [end, start]
  const days = Math.round((end.getTime() - start.getTime()) / 86_400_000)
  // Whole weeks hold two weekend days each, so only the rest is looked at.
  let weekendDays = Math.floor(days / 7) * 2
  for (let extra = 0; extra < days % 7; extra += 1) {
    const day = (start.getDay() + extra) % 7
    if (day === 0 || day === 6) weekendDays += 1
  }
  return { weekdays: days - weekendDays, weekendDays }
}

export function span(from: Date, to: Date): DateSpan {
  const start = atMidnight(from)
  const end = atMidnight(to)
  const ms = Math.abs(end.getTime() - start.getTime())
  const totalDays = Math.round(ms / 86_400_000)
  const parts = breakdown(start, end)
  const { weekdays, weekendDays } = countWeekdays(start, end)
  return {
    parts,
    totalDays,
    totalWeeks: Math.floor(totalDays / 7),
    totalMonths: parts.years * 12 + parts.months,
    totalHours: totalDays * 24,
    totalMinutes: totalDays * 24 * 60,
    weekdays,
    weekendDays,
  }
}

/** The next time this month/day comes around, and how far off it is. */
export function nextAnniversary(birth: Date, from = new Date()): { date: Date; daysAway: number; turning: number } {
  const today = atMidnight(from)
  const month = birth.getMonth()
  const day = birth.getDate()
  let next = new Date(today.getFullYear(), month, day)
  // 29 February in a common year rolls to 1 March; land it on the 28th instead.
  if (next.getMonth() !== month) next = new Date(today.getFullYear(), month, day - 1)
  if (next < today) {
    next = new Date(today.getFullYear() + 1, month, day)
    if (next.getMonth() !== month) next = new Date(today.getFullYear() + 1, month, day - 1)
  }
  const daysAway = Math.round((next.getTime() - today.getTime()) / 86_400_000)
  return { date: next, daysAway, turning: next.getFullYear() - birth.getFullYear() }
}

// --- working-day maths ---

export type WorkWeek = boolean[]

/** Monday–Friday, indexed by Date#getDay so Sunday is 0. */
export const MON_TO_FRI: WorkWeek = [false, true, true, true, true, true, false]

/** The holidays of a month (0 to 11): day of the month to name. */
export type HolidaysOf = (year: number, month: number) => ReadonlyMap<number, string>

const NO_HOLIDAYS: ReadonlyMap<number, string> = new Map()

function monthsOf(holidays: ReadonlySet<string> | HolidaysOf): HolidaysOf {
  if (typeof holidays === 'function') return holidays
  const months = new Map<string, Map<number, string>>()
  for (const iso of holidays) {
    const month = months.get(iso.slice(0, 7)) ?? new Map<number, string>()
    months.set(iso.slice(0, 7), month.set(Number(iso.slice(8)), ''))
  }
  return (year, month) => months.get(toInput(new Date(year, month, 1)).slice(0, 7)) ?? NO_HOLIDAYS
}

export type HolidayHit = { date: Date; name: string }

/** The years a date can be picked in. A sum that leaves them has no answer. */
const FIRST_YEAR = 1000
const LAST_YEAR = 9999

/**
 * Goes through the days a month at a time, without a Date for each day, so that
 * thousands of years take a moment. `visit` ends the walk by returning true.
 */
function walk(
  from: Date,
  step: 1 | -1,
  week: WorkWeek,
  holidays: ReadonlySet<string> | HolidaysOf,
  saturdaysOff: readonly number[],
  visit: (year: number, month: number, day: number, works: boolean, holiday: string | undefined) => boolean,
): void {
  const inMonth = monthsOf(holidays)
  let year = from.getFullYear()
  let month = from.getMonth()
  let day = from.getDate()
  let weekday = from.getDay()
  while (year >= FIRST_YEAR && year <= LAST_YEAR) {
    const last = daysInMonth(year, month)
    if (day === 0) day = last
    const off = inMonth(year, month)
    for (; day >= 1 && day <= last; day += step) {
      const open = week[weekday] && !(weekday === 6 && saturdaysOff.includes(Math.ceil(day / 7)))
      const holiday = open ? off.get(day) : undefined
      if (visit(year, month, day, open && holiday === undefined, holiday)) return
      weekday = (weekday + step + 7) % 7
    }
    day = step === 1 ? 1 : 0
    month += step
    if (month === 12 || month === -1) {
      year += step
      month = step === 1 ? 0 : 11
    }
  }
}

/**
 * Adds (or subtracts) working days. Day zero is the start date itself, so
 * "2 working days from Friday" lands on Tuesday, matching how deadlines are quoted.
 * `saturdaysOff` names the Saturdays of a month that are free: [2, 4] for Indian banks.
 * Gives an invalid date when the answer lies outside the years 1000 to 9999.
 */
export function addWorkingDays(
  start: Date,
  count: number,
  week: WorkWeek = MON_TO_FRI,
  holidays: ReadonlySet<string> | HolidaysOf = new Set(),
  saturdaysOff: readonly number[] = [],
  /** Hears of each holiday that was skipped. */
  onHoliday?: (hit: HolidayHit) => void,
): Date {
  const from = atMidnight(start)
  // A week with no working days at all has no answer to give.
  if (count === 0 || !week.some(Boolean)) return from
  const step = count > 0 ? 1 : -1
  let remaining = Math.abs(count)
  let result = new Date(NaN)
  const first = new Date(from.getFullYear(), from.getMonth(), from.getDate() + step)
  walk(first, step, week, holidays, saturdaysOff, (year, month, day, works, name) => {
    if (name !== undefined) onHoliday?.({ date: new Date(year, month, day), name })
    if (works) remaining -= 1
    if (remaining > 0) return false
    result = new Date(year, month, day)
    return true
  })
  return result
}

export function countWorkingDays(
  from: Date,
  to: Date,
  week: WorkWeek = MON_TO_FRI,
  holidays: ReadonlySet<string> | HolidaysOf = new Set(),
  saturdaysOff: readonly number[] = [],
  onHoliday?: (hit: HolidayHit) => void,
): { working: number; off: number; holidaysHit: number } {
  let start = atMidnight(from)
  let end = atMidnight(to)
  if (start > end) [start, end] = [end, start]
  let working = 0
  let holidaysHit = 0
  // Inclusive of both ends, which is how "how many working days do I have" reads.
  let left = Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1
  const total = left
  walk(start, 1, week, holidays, saturdaysOff, (year, month, day, works, name) => {
    if (works) working += 1
    if (name !== undefined) {
      holidaysHit += 1
      onHoliday?.({ date: new Date(year, month, day), name })
    }
    left -= 1
    return left === 0
  })
  return { working, off: total - working, holidaysHit }
}

export const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

export function formatLong(date: Date): string {
  return date.toLocaleDateString(dateLocale(), {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  })
}

/** Where an arrow key takes you in the grid: days, weeks, or months with Page Up and Page Down. */
export function dateAfterKey(iso: string, key: string): string | null {
  const date = parseDate(iso)
  if (!date) return null
  const days: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }
  if (key in days) return toInput(new Date(date.getFullYear(), date.getMonth(), date.getDate() + days[key]))
  if (key === 'PageUp') return toInput(addMonthsClamped(date, -1))
  if (key === 'PageDown') return toInput(addMonthsClamped(date, 1))
  return null
}
