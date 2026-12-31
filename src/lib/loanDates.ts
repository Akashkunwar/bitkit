import { addMonthsClamped, parseDate, toInput } from './dates'

/** The first of next month, when most loans begin to be paid. */
export function usualFirstPayment(today = new Date()): string {
  return toInput(new Date(today.getFullYear(), today.getMonth() + 1, 1))
}

/** The day instalment `month` falls on, counted from 1. */
export const instalmentDate = (first: Date, month: number): Date => addMonthsClamped(first, month - 1)

/** The first instalment that falls in a calendar month, 0 for January. */
export const firstIn = (first: Date, calendarMonth: number): number =>
  ((calendarMonth - first.getMonth() + 12) % 12) + 1

/**
 * The instalment a payment made on `day` goes with: the last one due by then.
 * Never before the first. Null when the day cannot be read.
 */
export function instalmentBy(first: Date, day: string): number | null {
  const date = parseDate(day)
  if (!date) return null
  const months = (date.getFullYear() - first.getFullYear()) * 12 + date.getMonth() - first.getMonth()
  return Math.max(1, instalmentDate(first, months + 1) > date ? months : months + 1)
}
