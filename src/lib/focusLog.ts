import { db, getPref } from './db'
import { atMidnight, parseDate, toInput } from './dates'
import type { FocusEntry } from './timers'

/** What Pomodoro remembers: the tasks, and how long was spent on them. */

export const TASKS_KEY = 'focus-tasks'
export const LOG_KEY = 'focus-log'

export type FocusTask = {
  id: string
  text: string
  /** Rounds it is thought to take. */
  estimate: number
  /** Rounds finished. */
  rounds: number
  done: boolean
}

export const TASK_LENGTH = 200
export const MOST_TASKS = 200
/** Years of steady work. The oldest go first. */
export const MOST_ENTRIES = 5000

type Obj = Record<string, unknown>
const rows = (stored: unknown): Obj[] =>
  Array.isArray(stored) ? stored.filter((row): row is Obj => !!row && typeof row === 'object') : []
const count = (value: unknown, low: number, high: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(high, Math.max(low, Math.round(value))) : low

export function readTasks(stored: unknown): FocusTask[] {
  return rows(stored).flatMap(({ id, text, estimate, rounds, done }): FocusTask[] =>
    typeof id === 'string' && typeof text === 'string' && text.trim()
      ? [
          {
            id,
            text: text.slice(0, TASK_LENGTH),
            estimate: count(estimate, 1, 99),
            rounds: count(rounds, 0, 9999),
            done: done === true,
          },
        ]
      : [],
  )
}

export function readLog(stored: unknown): FocusEntry[] {
  return rows(stored).flatMap(({ id, day, ms, round, task }): FocusEntry[] =>
    typeof id === 'string' &&
    typeof day === 'string' &&
    parseDate(day) &&
    typeof ms === 'number' &&
    ms > 0 &&
    ms < 8.64e7
      ? [{ id, day, ms, round: round === true, task: typeof task === 'string' ? task : null }]
      : [],
  )
}

/** Adds a stretch of focus once, however many tabs report it, and counts the round for its task. */
export async function saveFocus(entry: FocusEntry): Promise<void> {
  await db.transaction('rw', db.prefs, async () => {
    const log = readLog(await getPref<unknown>(LOG_KEY, null))
    if (log.some(({ id }) => id === entry.id)) return
    await db.prefs.put({ key: LOG_KEY, value: [...log, entry].slice(-MOST_ENTRIES) })
    if (!entry.round || !entry.task) return
    const tasks = readTasks(await getPref<unknown>(TASKS_KEY, null))
    await db.prefs.put({
      key: TASKS_KEY,
      value: tasks.map((task) => (task.id === entry.task ? { ...task, rounds: task.rounds + 1 } : task)),
    })
  })
}

export type FocusDay = { day: string; ms: number; rounds: number }

/** Totals for a run of days that ends on `last`, with the empty days in between. */
export function focusDays(log: readonly FocusEntry[], last: string, days: number): FocusDay[] {
  const end = atMidnight(parseDate(last) ?? new Date())
  return Array.from({ length: days }, (_, i) => {
    const day = toInput(new Date(end.getFullYear(), end.getMonth(), end.getDate() - (days - 1 - i)))
    const entries = log.filter((entry) => entry.day === day)
    return {
      day,
      ms: entries.reduce((sum, entry) => sum + entry.ms, 0),
      rounds: entries.filter((entry) => entry.round).length,
    }
  })
}
