import { addMonthsClamped, atMidnight } from './dates'

export const LIFE_YEARS = 90
/** Squares in a row. The one or two days a year has on top belong to its last square. */
export const WEEKS_PER_YEAR = 52
export const LIFE_SQUARES = LIFE_YEARS * WEEKS_PER_YEAR

const DAY = 24 * 60 * 60 * 1000

/** Counted by the calendar, so a clock change does not lose an hour and with it a day. */
const daysBetween = (from: Date, to: Date) => Math.round((atMidnight(to).getTime() - atMidnight(from).getTime()) / DAY)

export function weeksLived(birth: Date, now: Date): number {
  const days = daysBetween(birth, now)
  return days > 0 ? Math.floor(days / 7) : 0
}

/** Each row starts at a birthday: whole years so far, and the week within this one. Null before the birth. */
export function lifePlace(birth: Date, now: Date): { year: number; week: number } | null {
  const today = atMidnight(now)
  if (!(today >= atMidnight(birth))) return null
  let year = today.getFullYear() - birth.getFullYear()
  if (addMonthsClamped(birth, year * 12) > today) year -= 1
  const days = daysBetween(addMonthsClamped(birth, year * 12), today)
  return { year, week: Math.min(WEEKS_PER_YEAR - 1, Math.floor(days / 7)) }
}

/** The first and the last day of one square. */
export function squareDates(birth: Date, year: number, week: number): { from: Date; to: Date } {
  const start = addMonthsClamped(birth, year * 12)
  const day = (offset: number) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + offset)
  if (week < WEEKS_PER_YEAR - 1) return { from: day(week * 7), to: day(week * 7 + 6) }
  const next = addMonthsClamped(birth, (year + 1) * 12)
  return { from: day(week * 7), to: new Date(next.getFullYear(), next.getMonth(), next.getDate() - 1) }
}

/** The grid is drawn as dashed lines, one per year: a dash is a week. */
export const STEP = 10
export const SQUARE = 8.4
export const GRID = {
  width: WEEKS_PER_YEAR * STEP - (STEP - SQUARE),
  height: LIFE_YEARS * STEP - (STEP - SQUARE),
}

/** The lines for the squares from `start` up to, not including, `end`. */
export function squaresPath(start: number, end: number): string {
  const lines: string[] = []
  for (let at = Math.max(0, start); at < Math.min(end, LIFE_SQUARES);) {
    const row = Math.floor(at / WEEKS_PER_YEAR)
    const first = row * WEEKS_PER_YEAR
    const last = Math.min(end, first + WEEKS_PER_YEAR)
    lines.push(`M${(at - first) * STEP} ${row * STEP + SQUARE / 2}H${(last - first) * STEP - (STEP - SQUARE)}`)
    at = last
  }
  return lines.join('')
}
