import type { Language } from './i18n'
import { COMMON_ZONES } from './time'
import { modernZone, usableZone } from './zones'

/** Hours of the day. 9.5 is 09:30, and an end at or before the start is on the next morning. */
export type WorkWindow = { start: number; end: number }

export type Person = WorkWindow & { name: string; zone: string }

export const DEFAULT_WINDOW: WorkWindow = { start: 9, end: 18 }

export { COMMON_ZONES }

const HOUR_MS = 3_600_000
const DAY_MS = 24 * HOUR_MS

/** Every zone in use today sits on a quarter-hour offset, so quarters line up exactly in all of them. */
const SLOT_MINUTES = 15
const SLOT_MS = SLOT_MINUTES * 60_000
const SLOTS_PER_HOUR = 60 / SLOT_MINUTES

const formatters = new Map<string, Intl.DateTimeFormat>()

/** Building a formatter is slow and a grid needs hundreds of lookups, so each zone keeps one. */
function formatterFor(timeZone: string): Intl.DateTimeFormat {
  let format = formatters.get(timeZone)
  if (!format) {
    format = new Intl.DateTimeFormat('en-US', {
      timeZone: usableZone(timeZone) ?? timeZone,
      hour12: false,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
    formatters.set(timeZone, format)
  }
  return format
}

/** Offset in minutes from UTC for a zone at a given instant. */
export function offsetMinutes(date: Date, timeZone: string): number {
  // Formatting the same instant as if it were UTC in the target zone and
  // differencing gives the offset, DST included, with no tz database.
  const parts = formatterFor(timeZone).formatToParts(date)
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? '0')
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour') % 24, get('minute'), get('second'))
  return Math.round((asUtc - date.getTime()) / 60_000)
}

/** What a clock on the wall in one zone shows at an instant. */
type WallClock = {
  /** Midnight of the local calendar day, as a UTC number, so days can be compared. */
  day: number
  /** Minutes since that midnight. */
  minutes: number
}

function wallClock(instant: number, timeZone: string): WallClock {
  const local = instant + offsetMinutes(new Date(instant), timeZone) * 60_000
  const day = Math.floor(local / DAY_MS) * DAY_MS
  return { day, minutes: Math.round((local - day) / 60_000) }
}

/**
 * The first instant of a calendar day in a zone. `day` is that date's midnight
 * as a UTC number. Clocks that change at midnight can skip 00:00 or show it
 * twice, so both offsets around the day are tried and the date is checked.
 */
function startOfDay(day: number, timeZone: string): number {
  const guesses = [day - DAY_MS, day + DAY_MS].map((near) => day - offsetMinutes(new Date(near), timeZone) * 60_000)
  const onTheDay = guesses.filter((instant) => wallClock(instant, timeZone).day === day)
  return Math.min(...(onTheDay.length ? onTheDay : guesses))
}

/** Part of a column, as fractions from its left edge (0) to its right edge (1). */
export type Share = { from: number; to: number }

export type ZoneHour = {
  /** Local time in that zone when the column starts. */
  hour: number
  /** Not always 0: India is half an hour off London, Nepal a quarter off India. */
  minute: number
  /** Days ahead of the reference zone, or behind it. Two are possible between the ends of the date line. */
  dayShift: number
  /** The whole column is inside working hours. */
  withinHours: boolean
  /** The part of the column inside working hours, or null for none of it. */
  work: Share | null
}

export type ZoneRow = {
  zone: string
  label: string
  offsetLabel: string
  hours: ZoneHour[]
  /** The instant the first column starts. */
  start: number
  /** Every quarter hour from `start`: is it inside working hours here? */
  open: boolean[]
  window: WorkWindow
}

export function zoneLabel(zone: string): string {
  return modernZone(zone).split('/').pop()?.replaceAll('_', ' ') ?? zone
}

export function offsetLabel(minutes: number): string {
  const sign = minutes < 0 ? '-' : '+'
  const abs = Math.abs(minutes)
  const h = Math.floor(abs / 60)
  const m = abs % 60
  return `UTC${sign}${h}${m ? `:${String(m).padStart(2, '0')}` : ''}`
}

/** Length of the working day in minutes. The same start and end means around the clock. */
function windowLength({ start, end }: WorkWindow): number {
  const length = (((end - start) % 24) + 24) % 24
  return (length || 24) * 60
}

/** Minutes since work last started, from 0 to 1439. */
function sinceStart(minutes: number, { start }: WorkWindow): number {
  return (((minutes - start * 60) % 1440) + 1440) % 1440
}

/**
 * One row per person or zone, one column per hour of the reference zone's day, each cell
 * holding the local time elsewhere. A day on which the reference zone's clocks
 * change has 23 or 25 columns, because that is how many hours it has.
 */
export function buildGrid(
  people: (string | Person)[],
  reference: string,
  day: Date,
  window: WorkWindow = DEFAULT_WINDOW,
): ZoneRow[] {
  const date = Date.UTC(day.getFullYear(), day.getMonth(), day.getDate())
  const start = startOfDay(date, reference)
  const length = startOfDay(date + DAY_MS, reference) - start
  const columns = Math.ceil(length / HOUR_MS)
  const slots = Math.round(length / SLOT_MS)
  const referenceDays = Array.from({ length: columns }, (_, i) => wallClock(start + i * HOUR_MS, reference).day)

  return people.map((entry) => {
    const person = typeof entry === 'string' ? { name: '', zone: entry, ...window } : entry
    const { zone } = person
    const own = { start: person.start, end: person.end }
    const clocks = Array.from({ length: slots }, (_, i) => wallClock(start + i * SLOT_MS, zone))
    const open = clocks.map(({ minutes }) => sinceStart(minutes, own) < windowLength(own))
    const hours = referenceDays.map((referenceDay, i): ZoneHour => {
      const clock = clocks[i * SLOTS_PER_HOUR]
      const inside = open.slice(i * SLOTS_PER_HOUR, (i + 1) * SLOTS_PER_HOUR)
      const first = inside.indexOf(true)
      const stop = inside.indexOf(false, first)
      const work =
        first < 0 ? null : { from: first / SLOTS_PER_HOUR, to: (stop < 0 ? inside.length : stop) / SLOTS_PER_HOUR }
      return {
        hour: Math.floor(clock.minutes / 60),
        minute: clock.minutes % 60,
        dayShift: Math.round((clock.day - referenceDay) / DAY_MS),
        withinHours: !inside.includes(false),
        work,
      }
    })
    // Midday, so a clock change overnight shows the offset the working day has.
    const offset = offsetMinutes(new Date(start + DAY_MS / 2), zone)
    return {
      zone,
      label: person.name || zoneLabel(zone),
      offsetLabel: offsetLabel(offset),
      hours,
      start,
      open,
      window: own,
    }
  })
}

/** A span of time that suits everyone. `start` and `end` are instants; `from` and `to` count hours along the grid. */
export type Overlap = { start: number; end: number; from: number; to: number; minutes: number }

/** Unbroken spans where every zone is inside working hours, longest first, exact to the quarter hour. */
export function findOverlaps(rows: ZoneRow[]): Overlap[] {
  if (!rows.length) return []
  const [{ start, open }] = rows
  const spans: Overlap[] = []
  let first = -1
  for (let i = 0; i <= open.length; i += 1) {
    const good = i < open.length && rows.every((row) => row.open[i])
    if (good && first < 0) first = i
    if (!good && first >= 0) {
      spans.push({
        start: start + first * SLOT_MS,
        end: start + i * SLOT_MS,
        from: first / SLOTS_PER_HOUR,
        to: i / SLOTS_PER_HOUR,
        minutes: (i - first) * SLOT_MINUTES,
      })
      first = -1
    }
  }
  return spans.sort((a, b) => b.minutes - a.minutes)
}

/** The part of column `index` that an overlap covers, or null if it does not reach it. */
export function overlapShare(overlap: Overlap, index: number): Share | null {
  const from = Math.max(overlap.from, index)
  const to = Math.min(overlap.to, index + 1)
  return to > from ? { from: from - index, to: to - index } : null
}

/** When an overlap starts and ends on the clocks of one zone. */
export function overlapIn(
  overlap: { start: number; end: number },
  zone: string,
  reference: string,
): { text: string; dayShift: number } {
  const from = wallClock(overlap.start, zone)
  const to = wallClock(overlap.end, zone)
  // An end of midnight belongs to the day that is finishing.
  const end = to.minutes === 0 ? '24:00' : formatTime(Math.floor(to.minutes / 60), to.minutes % 60)
  return {
    text: `${formatTime(Math.floor(from.minutes / 60), from.minutes % 60)}–${end}`,
    dayShift: Math.round((from.day - wallClock(overlap.start, reference).day) / DAY_MS),
  }
}

/** How far a meeting falls outside somebody's working day. */
export type Fit = { outside: number; side: 'before' | 'after' | null }

/** Minutes the meeting starts before their work does, or ends after it, whichever is less. */
export function fitOf(start: number, minutes: number, row: Pick<ZoneRow, 'zone' | 'window'>): Fit {
  const length = windowLength(row.window)
  if (length >= 1440) return { outside: 0, side: null }
  const since = sinceStart(wallClock(start, row.zone).minutes, row.window)
  const after = since + minutes - length
  if (after <= 0) return { outside: 0, side: null }
  const before = 1440 - since
  return since > 0 && before < after ? { outside: before, side: 'before' } : { outside: after, side: 'after' }
}

export type Suggestion = { start: number; end: number; fits: Fit[] }

/**
 * The best times of the day for a meeting of this length, best first. Someone far
 * outside their hours counts much more than two people slightly outside, so nobody
 * is asked to join at 3 am to spare the others half an hour.
 */
export function suggestTimes(rows: ZoneRow[], minutes: number, count = 3): Suggestion[] {
  if (!rows.length) return []
  const [{ start: dayStart, open }] = rows
  const every = open.map((_, slot) => {
    const start = dayStart + slot * SLOT_MS
    const fits = rows.map((row) => fitOf(start, minutes, row))
    return {
      slot,
      start,
      end: start + minutes * 60_000,
      fits,
      cost: fits.reduce((sum, fit) => sum + fit.outside ** 2, 0),
    }
  })
  // People meet on the hour or half hour. A quarter past is offered only when nothing else suits everyone.
  const usual = every.filter((option) => option.slot % 2 === 0)
  const pool = usual.some((option) => option.cost === 0) ? usual : [...usual, ...every.filter((o) => o.cost === 0)]
  const chosen: Suggestion[] = []
  for (const { start, end, fits } of pool.sort((a, b) => a.cost - b.cost || a.start - b.start)) {
    if (chosen.length === count) break
    if (chosen.every((other) => Math.abs(other.start - start) >= HOUR_MS)) chosen.push({ start, end, fits })
  }
  return chosen
}

/** A time on the reference clock. `key` tells the two apart when clocks go back and an hour comes twice. */
export type DayTime = { key: string; start: number; hour: number; minute: number; again: boolean }

/** Every quarter hour of a day in a zone, as its own clocks show it. */
export function dayTimes(reference: string, day: Date): DayTime[] {
  const [{ start, open }] = buildGrid([reference], reference, day)
  const seen = new Set<string>()
  return open.map((_, slot) => {
    const at = start + slot * SLOT_MS
    const { minutes } = wallClock(at, reference)
    const text = formatTime(Math.floor(minutes / 60), minutes % 60)
    const again = seen.has(text)
    seen.add(text)
    return { key: again ? `${text}+` : text, start: at, hour: Math.floor(minutes / 60), minute: minutes % 60, again }
  })
}

/** The calendar day an instant falls on in a zone, as YYYY-MM-DD. */
export function dayIn(instant: number, zone: string): string {
  return new Date(wallClock(instant, zone).day).toISOString().slice(0, 10)
}

/** The most people one plan holds. A link can be written by anyone. */
export const MOST_PEOPLE = 24

/** For a link: name, zone, start and end of each person. */
export function peopleToRows(people: Person[]): string[][] {
  return people.map(({ name, zone, start, end }) => [name, modernZone(zone), String(start), String(end)])
}

const halfHour = (value: number, low: number, high: number) =>
  Number.isInteger(value * 2) && value >= low && value <= high

export function isPerson(value: unknown): value is Person {
  const person = value as Person | null
  return (
    !!person &&
    typeof person.name === 'string' &&
    person.name.length <= 60 &&
    typeof person.zone === 'string' &&
    usableZone(person.zone) !== null &&
    halfHour(person.start, 0, 23.5) &&
    halfHour(person.end, 0.5, 24)
  )
}

/** Null when nobody in it can be used. */
export function peopleFromRows(rows: string[][]): Person[] | null {
  const people = rows
    .slice(0, MOST_PEOPLE)
    .map(([name = '', zone = '', start, end]) => ({ name, zone, start: Number(start), end: Number(end) }))
    .filter(isPerson)
  return people.length ? people : null
}

/** "next day", or "2 days earlier" across the date line. */
export function dayWords(shift: number, language: Language): string {
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  if (shift === 1) return L('next day', 'अगले दिन')
  if (shift === -1) return L('previous day', 'पिछले दिन')
  const days = Math.abs(shift)
  return shift > 0 ? L(`${days} days later`, `${days} दिन बाद`) : L(`${days} days earlier`, `${days} दिन पहले`)
}

export function formatTime(hour: number, minute: number): string {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
}

export function formatHour(hour: number): string {
  return formatTime(hour, 0)
}

export function localZone(): string {
  try {
    return modernZone(Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC')
  } catch {
    return 'UTC'
  }
}
