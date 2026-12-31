import { dateLocale } from '../../lib/numberStyle'

/** 23 December 2026, or 23 दिसंबर 2026. The day is read as written, whatever the time zone. */
export function longDate(iso: string, language: 'en' | 'hi'): string {
  return new Intl.DateTimeFormat(dateLocale(language), {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${iso}T00:00:00Z`))
}
