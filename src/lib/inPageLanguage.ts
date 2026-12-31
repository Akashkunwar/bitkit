/** For errors that are shown as they are thrown: the words in the language the page is in. */
export function inPageLanguage(en: string, hi: string): string {
  return typeof document !== 'undefined' && document.documentElement.lang === 'hi' ? hi : en
}
