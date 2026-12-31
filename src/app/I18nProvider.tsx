import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { I18nContext, initialLanguage, LANGUAGE_KEY, makeTranslator, type Language } from '../lib/i18n'

export function I18nProvider({ children }: { children: ReactNode }) {
  const [language, setShown] = useState<Language>(() => (typeof window === 'undefined' ? 'en' : initialLanguage()))

  useEffect(() => {
    document.documentElement.lang = language
  }, [language])

  // Only a choice is remembered. Opening someone's /hi link shows that page in
  // Hindi, but must not change the language of every later visit.
  const setLanguage = useCallback((next: Language) => {
    setShown(next)
    try {
      localStorage.setItem(LANGUAGE_KEY, next)
    } catch {
      /* private mode */
    }
  }, [])

  const value = useMemo(() => ({ language, setLanguage, t: makeTranslator(language) }), [language, setLanguage])

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}
