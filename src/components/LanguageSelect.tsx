import { LANGUAGES, useI18n, type Language } from '../lib/i18n'

/**
 * The language menu. The top bar, the phone menu and Data & settings all use
 * it. Pass `labelled` when a <label> around it already names it.
 */
export function LanguageSelect({ className = 'lang-select', labelled }: { className?: string; labelled?: boolean }) {
  const { t, language, setLanguage } = useI18n()
  return (
    <select
      className={className}
      value={language}
      aria-label={labelled ? undefined : t('action.language')}
      onChange={(event) => setLanguage(event.target.value as Language)}
    >
      {LANGUAGES.map((entry) => (
        <option key={entry.code} value={entry.code} lang={entry.code}>
          {entry.label}
        </option>
      ))}
    </select>
  )
}
