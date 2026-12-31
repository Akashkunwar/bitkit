import type { Language } from '../../lib/i18n'
import { showDate } from '../../lib/numberStyle'

/** The time for today, the day for this year, and the full date before that. */
export function shortWhen(at: number, language: Language, now = new Date()): string {
  const date = new Date(at)
  if (Number.isNaN(date.getTime())) return ''
  if (date.toDateString() === now.toDateString()) {
    return showDate(date, { hour: 'numeric', minute: '2-digit' }, language)
  }
  const year = date.getFullYear() === now.getFullYear() ? undefined : 'numeric'
  return showDate(date, { day: 'numeric', month: 'short', year }, language)
}

export const longWhen = (at: number, language: Language): string =>
  Number.isNaN(new Date(at).getTime())
    ? ''
    : showDate(new Date(at), { dateStyle: 'full', timeStyle: 'short' }, language)
