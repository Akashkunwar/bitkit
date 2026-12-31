import { useI18n } from '../../lib/i18n'

/** Writes a date, with the time unless only the day matters. */
export function useDay() {
  const { language } = useI18n()
  return (date: Date, onlyDay = false) =>
    new Intl.DateTimeFormat(language === 'hi' ? 'hi-IN' : 'en-GB', {
      dateStyle: 'medium',
      ...(onlyDay ? {} : { timeStyle: 'short' }),
    }).format(date)
}
