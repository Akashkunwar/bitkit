import { parseDate, toInput } from './dates'

/** The habit tracker: days ticked, and the streaks they make. */

export type Habit = {
  id: string
  name: string
  /** How many days a week it should happen. 7 is every day. */
  goal: number
  /** The days it was done, YYYY-MM-DD, oldest first. */
  days: string[]
  created: number
}

export const HABITS_KEY = 'habits'
export const MOST_HABITS = 60
export const MOST_NAME = 80

export const tidyName = (name: string): string => name.replace(/\s+/g, ' ').trim().slice(0, MOST_NAME)

const isDay = (day: unknown): day is string =>
  typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) && parseDate(day) !== null

export function readHabits(stored: unknown): Habit[] {
  if (!Array.isArray(stored)) return []
  const seen = new Set<string>()
  return stored.flatMap((entry: Partial<Habit> | null) => {
    if (!entry || typeof entry !== 'object' || typeof entry.id !== 'string' || typeof entry.name !== 'string') return []
    const name = tidyName(entry.name)
    if (!entry.id || !name || seen.has(entry.id)) return []
    seen.add(entry.id)
    const goal = Number.isInteger(entry.goal) && entry.goal! >= 1 && entry.goal! <= 7 ? entry.goal! : 7
    const days = Array.isArray(entry.days) ? [...new Set(entry.days.filter(isDay))].sort() : []
    return [{ id: entry.id, name, goal, days, created: typeof entry.created === 'number' ? entry.created : 0 }]
  })
}

export function setDay(habit: Habit, day: string, done: boolean): Habit {
  const others = habit.days.filter((entry) => entry !== day)
  return { ...habit, days: done ? [...others, day].sort() : others }
}

/** A day so many days away. By the calendar, so a change of the clock cannot skip or repeat one. */
export function shiftDay(day: string, by: number): string {
  const date = parseDate(day)!
  return toInput(new Date(date.getFullYear(), date.getMonth(), date.getDate() + by))
}

/** The Sunday its week starts on, the same as in the month grid. */
const weekOf = (day: string): string => shiftDay(day, -parseDate(day)!.getDay())

/** Longest run of steps that follow each other, and the run that reaches `last` or the step before it. */
function runs(steps: readonly string[], size: number, last: string): { current: number; best: number } {
  let best = 0
  let run = 0
  let previous = ''
  for (const step of steps) {
    run = previous && shiftDay(previous, size) === step ? run + 1 : 1
    best = Math.max(best, run)
    previous = step
  }
  // Not done yet today, or not often enough yet this week, does not break it.
  const alive = previous === last || (previous !== '' && shiftDay(previous, size) === last)
  return { current: alive ? run : 0, best }
}

export type Streak = { unit: 'day' | 'week'; current: number; best: number }

/** In days for a daily habit. With a smaller goal, in weeks that reached it. */
export function streak(habit: Habit, today: string): Streak {
  const past = habit.days.filter((day) => day <= today)
  if (habit.goal === 7) return { unit: 'day', ...runs(past, 1, today) }
  const weeks = new Map<string, number>()
  for (const day of past) weeks.set(weekOf(day), (weeks.get(weekOf(day)) ?? 0) + 1)
  const reached = [...weeks].filter(([, count]) => count >= habit.goal).map(([week]) => week)
  return { unit: 'week', ...runs(reached, 7, weekOf(today)) }
}

export function doneThisWeek(habit: Habit, today: string): number {
  const start = weekOf(today)
  return habit.days.filter((day) => day >= start && day <= today).length
}

/** `month` is YYYY-MM. */
export const doneInMonth = (habit: Habit, month: string): number =>
  habit.days.filter((day) => day.startsWith(month)).length
