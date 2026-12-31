/**
 * Daily challenges. A day is a number (days since 1 January 2026 in the
 * player's own time zone, the same count Five Letters uses), and the board is
 * built from that number alone, so everyone gets the same one with no server.
 */

const DAY_MS = 864e5
const FIRST = Date.UTC(2026, 0, 1)

/** Days since 1 January 2026 in the player's own time zone. */
export function dayNumber(date: Date): number {
  return dayOf(date.getFullYear(), date.getMonth(), date.getDate())
}

/** The calendar date of a day number, as year, month (0 to 11) and day of the month. */
export function dayParts(day: number): { year: number; month: number; date: number; weekday: number } {
  const at = new Date(FIRST + day * DAY_MS)
  return { year: at.getUTCFullYear(), month: at.getUTCMonth(), date: at.getUTCDate(), weekday: at.getUTCDay() }
}

/** The day number for a calendar date. */
export function dayOf(year: number, month: number, date: number): number {
  return Math.round((Date.UTC(year, month, date) - FIRST) / DAY_MS)
}

/** A well spread 32-bit seed for one game on one day. `turn` gives a second try on the same day. */
export function dailySeed(game: string, day: number, turn = 0): number {
  let hash = 0x811c9dc5
  for (const char of `${game}:${day}:${turn}`) {
    hash ^= char.charCodeAt(0)
    hash = Math.imul(hash, 0x01000193)
  }
  hash ^= hash >>> 15
  hash = Math.imul(hash, 0x2c1b3c6d)
  return (hash ^ (hash >>> 13)) >>> 0
}

/** Easy at the start of the week, hard at the weekend. */
export function dailyLevel(day: number): 'easy' | 'medium' | 'hard' {
  const { weekday } = dayParts(day)
  if (weekday === 0 || weekday === 6) return 'hard'
  return weekday === 1 || weekday === 2 ? 'easy' : 'medium'
}

/** Finished days, each with its result (seconds). */
export type DailyLog = Record<string, number>

export function readDailyLog(raw: unknown): DailyLog {
  const out: DailyLog = {}
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return out
  for (const [key, value] of Object.entries(raw)) {
    if (/^\d{1,6}$/.test(key) && typeof value === 'number' && Number.isFinite(value) && value >= 0)
      out[String(Number(key))] = Math.round(value)
  }
  return out
}

/** Marks a day finished, keeping the quicker time when it was finished before. */
export function finishDay(log: DailyLog, day: number, seconds: number): DailyLog {
  const before = log[day]
  const time = Math.round(seconds)
  return { ...log, [day]: before === undefined ? time : Math.min(before, time) }
}

/** Days finished in a row up to today. Today still counts as open until midnight. */
export function dailyStreak(log: DailyLog, today: number): number {
  let day = log[today] === undefined ? today - 1 : today
  let streak = 0
  while (day >= 0 && log[day] !== undefined) {
    streak += 1
    day -= 1
  }
  return streak
}

/** The weeks of a month, Monday first, as day numbers with null for the blanks around it. */
export function monthGrid(year: number, month: number): (number | null)[][] {
  const first = dayOf(year, month, 1)
  const length = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  const lead = (dayParts(first).weekday + 6) % 7
  const cells: (number | null)[] = [
    ...Array<null>(lead).fill(null),
    ...Array.from({ length }, (_, index) => first + index),
  ]
  while (cells.length % 7) cells.push(null)
  return Array.from({ length: cells.length / 7 }, (_, week) => cells.slice(week * 7, week * 7 + 7))
}
