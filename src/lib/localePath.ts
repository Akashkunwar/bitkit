import { LANGUAGES, type Language } from './i18n'

/**
 * Every page has one address per language: /json in English, /hi/json in
 * Hindi. English has no prefix. The rest of the app never sees the prefix: the
 * router (src/app/AppRouter.tsx) takes it off and puts it back on links.
 */

/** Takes the language off an address: /hi/json is Hindi and /json. */
export function splitLanguage(pathname: string): { language: Language | null; path: string } {
  const first = pathname.split('/')[1]
  const found = LANGUAGES.find(({ code }) => code !== 'en' && code === first)
  if (!found) return { language: null, path: pathname }
  return { language: found.code, path: pathname.slice(first.length + 1) || '/' }
}

/** Puts the language on: /json is /hi/json in Hindi, and the home page is /hi. */
export function localPath(language: Language, path: string): string {
  if (language === 'en') return path
  return `/${language}${path === '/' ? '' : path}`
}
