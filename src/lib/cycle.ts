import { calendarDaysBetween } from './dateMath'
import { parseDate, toInput } from './dates'

/**
 * Calendar-method estimates for periods, ovulation and the fertile window.
 *
 * Ovulation is taken as 14 days before the next period, and the fertile window
 * as the five days before it and the day itself. Real bodies vary, so callers
 * must show these as estimates and never as birth control.
 */

/** Stored list of first days, as YYYY-MM-DD. It goes into the backup file like every other saved value. */
export const STARTS_KEY = 'cycle-starts'

export const DAYS_BEFORE_NEXT = 14
export const FERTILE_BEFORE = 5
export const CYCLE_LIMITS = { min: 20, max: 60 }
export const PERIOD_LIMITS = { min: 1, max: 10 }

/** Two first days closer than this cannot be two periods. */
const CLOSEST_STARTS = 10
/** A longer gap usually means a period that was not written down, so it is left out of the average. */
const LONGEST_GAP = CYCLE_LIMITS.max
/** Only recent cycles say much about the next one. */
const CYCLES_AVERAGED = 6
/** Beyond this spread, one predicted date is not honest and a range is shown. */
const STEADY_SPREAD = 2
/** A period this many days late says more about a missing entry than about the cycle. */
export const LOST_TRACK = 21

export const addDays = (date: Date, days: number) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate() + days)

/** Real dates only, oldest first, each once. Takes anything, because it also reads storage and restored backups. */
export function cleanStarts(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const dates = value.filter(
    (item): item is string => typeof item === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item) && Boolean(parseDate(item)),
  )
  return [...new Set(dates)].sort()
}

export type StartProblem = 'invalid' | 'future' | 'old' | 'same' | 'close'

/** Why a date cannot be added as the first day of a period, or null when it can. */
export function startProblem(iso: string, starts: readonly string[], today: Date): StartProblem | null {
  const date = parseDate(iso)
  if (!date) return 'invalid'
  if (date > today) return 'future'
  if (calendarDaysBetween(date, today) > 366 * 5) return 'old'
  if (starts.includes(iso)) return 'same'
  const close = starts.some((other) => {
    const day = parseDate(other)
    return day !== null && Math.abs(calendarDaysBetween(day, date)) < CLOSEST_STARTS
  })
  return close ? 'close' : null
}

export type CycleLength = {
  days: number
  /** How many past cycles the length comes from. 0 when it is the number the visitor typed. */
  from: number
  shortest: number
  longest: number
  /** Cycles left out because the gap is too long to be one cycle. */
  skipped: number
}

/** Average of the last few logged cycles, or the typed length until there is at least one. */
export function cycleLength(starts: readonly string[], typed: number): CycleLength {
  const dates = cleanStarts(starts).map((iso) => parseDate(iso)!)
  const gaps = dates.slice(1).map((date, index) => calendarDaysBetween(dates[index], date))
  const likely = gaps.filter((gap) => gap >= CLOSEST_STARTS && gap <= LONGEST_GAP)
  const recent = likely.slice(-CYCLES_AVERAGED)
  if (!recent.length) return { days: typed, from: 0, shortest: typed, longest: typed, skipped: gaps.length }
  return {
    days: Math.round(recent.reduce((sum, gap) => sum + gap, 0) / recent.length),
    from: recent.length,
    shortest: Math.min(...recent),
    longest: Math.max(...recent),
    skipped: gaps.filter((gap) => gap > LONGEST_GAP).length,
  }
}

export type Forecast = {
  fertileFrom: Date
  /** The estimated day of ovulation, which is also the last fertile day. */
  ovulation: Date
  /** First and last day of the period that ends this cycle. */
  start: Date
  end: Date
}

export type CyclePlan = {
  last: Date
  length: CycleLength
  /** Day of the cycle today; the first day of a period is day 1. */
  day: number
  /** Days since the next period was expected: 0 when it is today, below 0 when it is still to come. */
  late: number
  /** Where the next period could fall when past cycles differ, or null when they are steady. */
  range: { from: Date; to: Date } | null
  /** Expected cycles, this one first. A late period still ends this one, until it is so late that it was probably not written down. */
  cycles: Forecast[]
}

export function planCycle(
  starts: readonly string[],
  typedLength: number,
  periodDays: number,
  today: Date,
  count = 6,
): CyclePlan | null {
  const newest = cleanStarts(starts).at(-1)
  const last = newest ? parseDate(newest) : null
  if (!last) return null
  const length = cycleLength(starts, typedLength)
  const elapsed = Math.max(0, calendarDaysBetween(last, today))
  const late = elapsed - length.days
  const passed = late > LOST_TRACK ? Math.floor(elapsed / length.days) : 0
  const cycles = Array.from({ length: count }, (_, index) => {
    const start = addDays(last, (passed + index + 1) * length.days)
    const ovulation = addDays(start, -DAYS_BEFORE_NEXT)
    return { fertileFrom: addDays(ovulation, -FERTILE_BEFORE), ovulation, start, end: addDays(start, periodDays - 1) }
  })
  return {
    last,
    length,
    day: elapsed + 1,
    late,
    range:
      length.longest - length.shortest > STEADY_SPREAD
        ? { from: addDays(last, length.shortest), to: addDays(last, length.longest) }
        : null,
    cycles,
  }
}

export type DayKind = 'logged' | 'period' | 'fertile' | 'ovulation'

/** What each date in the calendar stands for. Logged days win over predicted ones. */
export function calendarMarks(starts: readonly string[], plan: CyclePlan | null, periodDays: number) {
  const marks = new Map<string, DayKind>()
  for (const cycle of plan?.cycles ?? []) {
    for (let day = cycle.fertileFrom; day < cycle.ovulation; day = addDays(day, 1)) marks.set(toInput(day), 'fertile')
    marks.set(toInput(cycle.ovulation), 'ovulation')
  }
  for (const cycle of plan?.cycles ?? []) {
    for (let day = cycle.start; day <= cycle.end; day = addDays(day, 1)) marks.set(toInput(day), 'period')
  }
  for (const iso of cleanStarts(starts)) {
    const start = parseDate(iso)!
    for (let index = 0; index < periodDays; index += 1) marks.set(toInput(addDays(start, index)), 'logged')
  }
  return marks
}
