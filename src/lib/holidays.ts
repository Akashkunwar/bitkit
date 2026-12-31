import { daysInMonth, type HolidaysOf } from './dates'
import { plainDigits } from './digits'

/**
 * Reads holidays as people write them: one or more dates on a line, with or
 * without a name, day first or month first, in English or Hindi. A line it is
 * not sure of is handed back instead of being dropped, because a holiday that
 * goes missing gives a deadline that is too early.
 */

export type DateOrder = 'dmy' | 'mdy'

/** `year` is null for a day that comes round every year. `month` is 0 to 11. */
export type TypedDay = { year: number | null; month: number; day: number }

export type TypedHoliday = {
  name: string
  from: TypedDay
  /** The last day of a longer break. */
  to: TypedDay | null
}

export type TypedHolidays = {
  holidays: TypedHoliday[]
  /** Lines that hold no date it can use, counted from 1. */
  unread: { line: number; text: string }[]
  /** How dates such as 05/03/2027 were read. */
  order: DateOrder
  /** True when there is such a date, and nothing else in the list says which way round it is. */
  unsure: boolean
}

/** Nobody writes a date in a longer line, and reading one takes ever more time. */
const LONGEST_LINE = 400

/** Longer than this is a slip in the year, not a break. */
const LONGEST_BREAK = 366

const MONTHS = [
  'jan(?:uary)?|जनवरी',
  'feb(?:ruary)?|फ\u093c?रवरी',
  'mar(?:ch)?|मार्च',
  'apr(?:il)?|अप्रैल',
  'may|मई',
  'june?|जून',
  'july?|जुलाई',
  'aug(?:ust)?|अगस्त',
  'sept?(?:ember)?|सितंबर|सितम्बर',
  'oct(?:ober)?|अक्टूबर|अक्तूबर',
  'nov(?:ember)?|नवंबर|नवम्बर',
  'dec(?:ember)?|दिसंबर|दिसम्बर',
]
const MONTH_TESTS = MONTHS.map((names) => new RegExp(`^(?:${names})$`, 'i'))
const MONTH = `(?<![\\p{L}\\p{M}])(?:${MONTHS.join('|')})(?![\\p{L}\\p{M}])\\.?`
const WEEKDAYS =
  /(?<![\p{L}\p{M}])(?:(?:mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?|sun)(?:day)?|(?:सोम|मंगल|बुध|गुरु|शुक्र|शनि|रवि)वार)(?![\p{L}\p{M}])\.?/giu

const ORDINAL = '(?:st|nd|rd|th)?'
const JOIN = '(?:\\s*(?:[-–—,&/]|to|and|से|और)\\s*)'
/**
 * Four digits, or two as spreadsheets write them ("26-Jan-27"), but not the day of the next date.
 * After a space only 20 to 49 are a year: "15 Aug 12 people" is no day in 2012.
 */
const YEAR = `(?:[\\s,./'’-]*(\\d{4})(?!\\d)|(?:[-/.]|\\s*['’]|\\s+(?=[2-4]))(\\d{2})(?![\\d:]|\\s?(?:st|nd|rd|th|am|pm)|[\\s.-]*${MONTH}))?`

const ISO = /(?<!\d)(\d{4})([-/.])(\d{1,2})\2(\d{1,2})(?!\d)(?:T[\d:.]+Z?)?/u
const COMPACT = /(?<![\d-])((?:19|20)\d{2})(\d{2})(\d{2})(?![\d-])/u
const NUMERIC = /(?<!\d)(\d{1,2})(\s*[-–/.]\s*)(\d{1,2})\2(\d{4}|\d{2})(?!\d)/u
/** "26 Jan 2027", "24-26 Dec 2027", "24, 25 and 26 December". */
const DAY_FIRST = new RegExp(
  `(?<!\\d)((?:\\d{1,2}${ORDINAL}${JOIN})*\\d{1,2})${ORDINAL}(?:\\s+of)?[\\s.-]*(${MONTH})${YEAR}`,
  'iu',
)
/** "January 26, 2027", "Dec 24-26, 2027". */
const MONTH_FIRST = new RegExp(`(${MONTH})\\s*((?:\\d{1,2}${ORDINAL}${JOIN})*\\d{1,2})(?!\\d)${ORDINAL}${YEAR}`, 'iu')
const NO_YEAR = /(?<![\d/])(\d{1,2})\/(\d{1,2})(?![\d/])/u

const BETWEEN = /^[\s,()]*(?:-|–|—|→|\.{2,3}|…|to|till|until|up\s?to|thru|through|से)[\s,()]*$/iu
/** "between 24 Dec and 2 Jan". */
const AND = /^[\s,()]*(?:and|&)[\s,()]*$/iu

type Found = { at: number; end: number; from: TypedDay; to: TypedDay | null } | { at: number; end: number; from: null }

const fullYear = (text: string) => (text.length === 2 ? 2000 + Number(text) : Number(text))

/** Leap years pass here, so 29 Feb without a year is allowed. */
function real(day: TypedDay): boolean {
  const { year, month } = day
  if (year !== null && (year < 1000 || year > 9999)) return false
  return month >= 0 && month < 12 && day.day >= 1 && day.day <= daysInMonth(year ?? 2028, month)
}

/** Which of two numbers is the day: certain when one is over 12. */
function certain(a: number, b: number): DateOrder | null {
  if (a > 12 && b <= 12) return 'dmy'
  if (b > 12 && a <= 12) return 'mdy'
  return null
}

function numbersToDay(a: number, b: number, year: number | null, order: DateOrder): TypedDay {
  const way = certain(a, b) ?? order
  return way === 'dmy' ? { year, month: b - 1, day: a } : { year, month: a - 1, day: b }
}

function namedDays(
  days: string,
  name: string,
  yearText: string | undefined,
): { from: TypedDay; to: TypedDay | null }[] {
  const month = MONTH_TESTS.findIndex((test) => test.test(name.replace(/\.$/, '')))
  const year = yearText ? fullYear(yearText) : null
  const numbers = [...days.matchAll(/\d+/g)]
  const out: { from: TypedDay; to: TypedDay | null }[] = []
  numbers.forEach((match, i) => {
    const day = { year, month, day: Number(match[0]) }
    const before = i ? days.slice(numbers[i - 1].index + numbers[i - 1][0].length, match.index) : ''
    const last = out.at(-1)
    if (last && !last.to && /[-–—]|to|से/i.test(before)) last.to = day
    else out.push({ from: day, to: null })
  })
  return out
}

/** The dates in a line, in the order they were written. `from` is null for one that does not exist. */
function findDates(text: string, order: DateOrder): Found[] {
  const found: Found[] = []
  let rest = text
  const take = (at: number, length: number, days: { from: TypedDay; to: TypedDay | null }[]) => {
    const end = at + length
    for (const { from, to } of days) {
      found.push(real(from) && (!to || real(to)) ? { at, end, from, to } : { at, end, from: null })
    }
    rest = rest.slice(0, at) + '\uE000'.repeat(length) + rest.slice(end)
  }
  const each = (pattern: RegExp, read: (match: RegExpExecArray) => { from: TypedDay; to: TypedDay | null }[]) => {
    for (let match = pattern.exec(rest); match; match = pattern.exec(rest))
      take(match.index, match[0].length, read(match))
  }
  const one = (from: TypedDay) => [{ from, to: null }]
  each(ISO, (m) => one({ year: Number(m[1]), month: Number(m[3]) - 1, day: Number(m[4]) }))
  each(NUMERIC, (m) => one(numbersToDay(Number(m[1]), Number(m[3]), fullYear(m[4]), order)))
  each(DAY_FIRST, (m) => namedDays(m[1], m[2], m[3] ?? m[4]))
  each(MONTH_FIRST, (m) => namedDays(m[2], m[1], m[3] ?? m[4]))
  each(COMPACT, (m) => one({ year: Number(m[1]), month: Number(m[2]) - 1, day: Number(m[3]) }))
  each(NO_YEAR, (m) => one(numbersToDay(Number(m[1]), Number(m[2]), null, order)))
  return found.sort((a, b) => a.at - b.at)
}

const serial = (day: TypedDay, year: number) => Date.UTC(day.year ?? year, day.month, day.day) / 86_400_000

/** Gives the first day of "24 Dec to 2 Jan 2027" its year. */
function borrowYear(from: TypedDay, to: TypedDay): TypedDay {
  if (from.year !== null || to.year === null) return from
  const later = from.month > to.month || (from.month === to.month && from.day > to.day)
  return { ...from, year: to.year - (later ? 1 : 0) }
}

function goodBreak(from: TypedDay, to: TypedDay): boolean {
  if ((from.year === null) !== (to.year === null)) return false
  // A yearly break may run over New Year. 2028 is a leap year, so it has every day.
  if (from.year === null) return true
  const length = serial(to, 0) - serial(from, 0)
  return length >= 0 && length <= LONGEST_BREAK
}

const tidyName = (text: string) =>
  text
    .replace(WEEKDAYS, ' ')
    .replace(/\(\s*\)|\[\s*\]/g, ' ')
    .replace(/^[\s,;:|"'•*.()\-–—]+|[\s,;:|"'•*(\-–—]+$/g, '')
    .replace(/\s+/g, ' ')
    .replace(/^(?:and|the|on|from|between|और|को)$/i, '')

/** Digits left beside a date mean that part of it was not understood, as in "24.12 or 25.12". */
const LEFTOVER =
  /\d\s*[-/.–—,&]\s*\d|\d{3,}|(?:^|\s)\d{1,2}\s*[-/.–—,&]*\s*\uE000|\uE000\s*[-/.–—,&]*\s*\d{1,2}(?:\s*$|\s*[-/.–—,&])/u

/** Lists are often numbered: "1. Republic Day 26/01/2027". But "1. January" is a date. */
function readLine(line: string, order: DateOrder): TypedHoliday[] | null {
  if (line.length > LONGEST_LINE) return null
  const plain = line.replace(/^\s*[-*•]\s*/, '')
  const bare = plain.replace(/^\s*\d{1,3}(?:[.)](?=\s)|\t)\s*/, '')
  return readDates(bare, order) ?? (bare === plain ? null : readDates(plain, order))
}

function readDates(text: string, order: DateOrder): TypedHoliday[] | null {
  const found = findDates(text, order)
  if (!found.length || found.some((date) => !date.from)) return null
  const dates = found as { at: number; end: number; from: TypedDay; to: TypedDay | null }[]
  const joined: typeof dates = []
  for (const date of dates) {
    const last = joined.at(-1)
    const plain = last && !last.to && !date.to && last.end <= date.at
    const gap = plain ? text.slice(last.end, date.at).replace(WEEKDAYS, ' ') : ''
    if (plain && (BETWEEN.test(gap) || (AND.test(gap) && /\bbetween\s*$/i.test(text.slice(0, last.at))))) {
      last.from = borrowYear(last.from, date.from)
      last.to = date.from
      last.end = date.end
    } else joined.push({ ...date })
  }
  if (joined.some(({ from, to }) => to && !goodBreak(from, to))) return null
  let blanked = text
  for (const { at, end } of joined) blanked = blanked.slice(0, at) + '\uE000'.repeat(end - at) + blanked.slice(end)
  if (LEFTOVER.test(blanked)) return null
  const spots = [...new Map(joined.map((date) => [date.at, date])).values()]
  const leading = tidyName(blanked.slice(0, spots[0].at))
  const nameOf = (at: number): string => {
    const i = spots.findIndex((spot) => spot.at === at)
    const before = blanked.slice(i ? spots[i - 1].end : 0, spots[i].at)
    const after = blanked.slice(spots[i].end, spots[i + 1]?.at)
    if (spots.length > 1) return tidyName(leading ? before : after)
    return [tidyName(before), tidyName(after.replace(/^\s*तक(?![\p{L}\p{M}])/u, ''))].filter(Boolean).join(', ')
  }
  return joined.map(({ at, from, to }) => ({ name: nameOf(at), from, to }))
}

/** `usual` is the order this visitor writes dates in. It decides only when the list itself does not. */
export function readHolidays(input: string, usual: DateOrder = 'dmy', fixed = false): TypedHolidays {
  // Word processors turn hyphens into look-alikes.
  const lines = plainDigits(input.normalize('NFC').replace(/[\u2010-\u2012\u2212]/g, '-')).split(/\r?\n/)
  const ways = new Set<DateOrder>()
  let either = false
  for (const line of lines) {
    for (const pattern of [NUMERIC, NO_YEAR]) {
      for (const match of line.matchAll(new RegExp(pattern, 'gu'))) {
        const a = Number(match[1])
        const b = Number(pattern === NUMERIC ? match[3] : match[2])
        const way = certain(a, b)
        if (way) ways.add(way)
        else if (a !== b && a <= 12 && b <= 12) either = true
      }
    }
  }
  const order = !fixed && ways.size === 1 ? [...ways][0] : usual
  const holidays: TypedHoliday[] = []
  const unread: TypedHolidays['unread'] = []
  lines.forEach((line, i) => {
    if (!/[^\s,;"']/.test(line)) return
    const read = readLine(line, order)
    if (read) holidays.push(...read)
    else unread.push({ line: i + 1, text: line.trim() })
  })
  return { holidays, unread, order, unsure: either && (fixed || ways.size !== 1) }
}

/** The typed holidays by month, for the sums in dates.ts. */
export function typedCalendar(holidays: readonly TypedHoliday[]): HolidaysOf {
  const dated = new Map<string, Map<number, string>>()
  const yearly = new Map<number, Map<number, string>>()
  const put = <K>(months: Map<K, Map<number, string>>, key: K, day: number, name: string) => {
    const month = months.get(key) ?? new Map<number, string>()
    if (!month.get(day)) month.set(day, name)
    months.set(key, month)
  }
  for (const { name, from, to } of holidays) {
    const last = to ?? from
    const start = serial(from, 2028)
    // A yearly break that runs over New Year ends in the next year.
    const end = serial(last, serial(last, 2028) < start ? 2029 : 2028)
    for (let at = start; at <= end; at += 1) {
      const date = new Date(at * 86_400_000)
      if (from.year === null) put(yearly, date.getUTCMonth(), date.getUTCDate(), name)
      else put(dated, `${date.getUTCFullYear()}-${date.getUTCMonth()}`, date.getUTCDate(), name)
    }
  }
  return joinCalendars([
    (year, month) => dated.get(`${year}-${month}`) ?? EMPTY,
    (_, month) => yearly.get(month) ?? EMPTY,
  ])
}

const EMPTY: ReadonlyMap<number, string> = new Map()

/** Several calendars as one. The first that has a name for a day gives it. */
export function joinCalendars(calendars: readonly HolidaysOf[]): HolidaysOf {
  return (year, month) => {
    const filled = calendars.map((calendar) => calendar(year, month)).filter((days) => days.size)
    if (filled.length < 2) return filled[0] ?? EMPTY
    const out = new Map<number, string>()
    for (const days of filled) for (const [day, name] of days) if (!out.get(day)) out.set(day, name)
    return out
  }
}
