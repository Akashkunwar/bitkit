import { isoWeek } from './dateMath'
import { typedCalendar, type TypedHoliday } from './holidays'
import { holidaysIn, type HolidayList } from './holidayLists'

/** Weekday a row starts on. Sunday is 0, as in `Date.getDay`. */
export type WeekStart = 0 | 1 | 6
export const WEEK_STARTS: WeekStart[] = [0, 1, 6]

/** `Date` takes 0 to 99 for the years of the last century. */
export const FIRST_YEAR = 100
export const LAST_YEAR = 9999

/** Weeks for a month, one row each. Empty cells are null. Month is 0–11. */
export function monthWeeks(year: number, month: number, start: WeekStart = 0): (number | null)[][] {
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 0 || month > 11) {
    throw new Error('Pick a real month.')
  }
  const lead = (new Date(year, month, 1).getDay() - start + 7) % 7
  const days = new Date(year, month + 1, 0).getDate()
  const cells: (number | null)[] = Array.from({ length: lead }, () => null)
  for (let day = 1; day <= days; day += 1) cells.push(day)
  while (cells.length % 7 !== 0) cells.push(null)
  const weeks: (number | null)[][] = []
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7))
  return weeks
}

/**
 * The number of a week that begins on this day. From Monday it is the ISO
 * number, where week 1 has the first Thursday. From Sunday or Saturday it is
 * the one used in North America, where week 1 has 1 January.
 */
export function weekNumber(first: Date, start: WeekStart): number {
  if (start === 1) return isoWeek(first).week
  const last = new Date(first.getFullYear(), first.getMonth(), first.getDate() + 6)
  if (last.getFullYear() !== first.getFullYear()) return 1
  const newYear = new Date(first.getFullYear(), 0, 1)
  const lead = (newYear.getDay() - start + 7) % 7
  const passed = Math.round((first.getTime() - newYear.getTime()) / 86_400_000)
  return (passed + lead) / 7 + 1
}

/** The numbers beside the rows that `monthWeeks` gives. */
export function weekNumbers(year: number, month: number, start: WeekStart): number[] {
  const lead = (new Date(year, month, 1).getDay() - start + 7) % 7
  return monthWeeks(year, month, start).map((_, row) => weekNumber(new Date(year, month, 1 - lead + row * 7), start))
}

/** Where people start the week, by country. Everywhere else it is Monday. */
const SUNDAY =
  'AG AS AU BD BR BS BT BW BZ CA CO DM DO ET GT GU HK HN ID IL IN JM JP KE KH KR LA MH MM MO MT MX MZ NI NP PA PE PH PK PR PT PY SA SG SV TH TT TW UM US VE VI WS YE ZA ZW'
const SATURDAY = 'AE AF BH DJ DZ EG IQ IR JO KW LY OM QA SD SY'

export function usualStart(country: string | null | undefined): WeekStart {
  if (!country || SUNDAY.split(' ').includes(country)) return 0
  return SATURDAY.split(' ').includes(country) ? 6 : 1
}

/** A day with something on it. */
export type Mark = { day: number; names: string[] }

type Naming = {
  /** The name of a holiday in the language of the page. */
  nameOf: (name: { en: string; hi: string }, moved: boolean) => string
  /** For an own day that was typed without a name. */
  unnamed: string
}

/** The holidays of a country and the visitor's own days in one year, month by month and in order. */
export function marksOf(
  year: number,
  list: HolidayList | null,
  own: readonly TypedHoliday[],
  { nameOf, unnamed }: Naming,
): Mark[][] {
  const months = Array.from({ length: 12 }, () => new Map<number, string[]>())
  const put = (month: number, day: number, name: string) => {
    const names = months[month].get(day) ?? []
    if (!names.includes(name)) names.push(name)
    months[month].set(day, names)
  }
  if (list)
    for (const { name, date, moved } of holidaysIn(list, year))
      put(date.getMonth(), date.getDate(), nameOf(name, moved))
  // One calendar for each line: a calendar has a single name for a day, and two birthdays can share one.
  for (const line of own) {
    const typed = typedCalendar([line])
    for (let month = 0; month < 12; month += 1) {
      const days = new Date(year, month + 1, 0).getDate()
      for (const [day, name] of typed(year, month)) if (day <= days) put(month, day, name || unnamed)
    }
  }
  return months.map((days) => [...days].map(([day, names]) => ({ day, names })).sort((a, b) => a.day - b.day))
}
