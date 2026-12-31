import { addWorkingDays, type WorkWeek } from '../../lib/dates'
import { holidayList } from '../../lib/holidayLists'
import type { SettingRules } from '../../lib/prefs'

/** More than 380 years. Beyond that the holidays say nothing any more. */
export const MOST_DAYS = 100_000
/** Longer than a list of all the holidays of a lifetime. */
export const MOST_TEXT = 50_000

/** What counts as a working day. Kept in this browser, in a named set and in a shared link. */
export type Calendar = {
  /** Sunday to Saturday, 1 for a working day. */
  week: string
  /** Which Saturdays of a month are free, although Saturday is a working day: "24". */
  saturdays: string
  /** A list from holidayLists.ts, or empty. */
  list: string
  /** Holidays of that list on which the visitor works. */
  off: string[]
  own: string
  /** How 05/03/2027 is read when nothing else in the list tells. */
  order: 'auto' | 'dmy' | 'mdy'
}

export const DEFAULTS: Calendar = { week: '0111110', saturdays: '', list: '', off: [], own: '', order: 'auto' }

export const RULES = {
  week: (value) => /^[01]{7}$/.test(value),
  saturdays: (value) => /^1?2?3?4?5?$/.test(value),
  list: (value) => value === '' || !!holidayList(value),
  off: (value) => value.every((id) => typeof id === 'string') && value.length <= 100,
  own: (value) => value.length <= MOST_TEXT,
  order: ['auto', 'dmy', 'mdy'],
} satisfies SettingRules<Calendar>

export const WEEKS = [
  { id: 'mon-fri', week: '0111110', saturdays: '', en: 'Monday to Friday', hi: 'सोमवार से शुक्रवार' },
  { id: 'mon-sat', week: '0111111', saturdays: '', en: 'Monday to Saturday', hi: 'सोमवार से शनिवार' },
  {
    id: 'banks-in',
    week: '0111111',
    saturdays: '24',
    en: 'Banks in India: 2nd and 4th Saturday off',
    hi: 'भारत के बैंक: दूसरा और चौथा शनिवार बंद',
  },
  {
    id: 'odd-sat',
    week: '0111111',
    saturdays: '135',
    en: '1st, 3rd and 5th Saturday off',
    hi: 'पहला, तीसरा और पाँचवाँ शनिवार बंद',
  },
  { id: 'sun-thu', week: '1111100', saturdays: '', en: 'Sunday to Thursday', hi: 'रविवार से गुरुवार' },
] as const

export const weekOf = (week: string): WorkWeek => [...week].map((day) => day === '1')
export const saturdaysOf = (text: string): number[] => [...text].map(Number)

/** A week can be free every day: no day at all, or only Saturdays that are all off. */
export const hasWork = ({ week, saturdays }: Calendar): boolean =>
  !Number.isNaN(addWorkingDays(new Date(2026, 0, 1), 1, weekOf(week), undefined, saturdaysOf(saturdays)).getTime()) &&
  week.includes('1')
