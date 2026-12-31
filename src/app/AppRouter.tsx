import { startTransition, useEffect, useLayoutEffect, useState, type ReactNode } from 'react'
import { Router, UNSAFE_createBrowserHistory as createBrowserHistory } from 'react-router-dom'
import { useI18n } from '../lib/i18n'
import { localPath, splitLanguage } from '../lib/localePath'

/**
 * BrowserRouter, plus a language in front of the address: /hi/json is /json in
 * Hindi. The prefix is read from the address on every change instead of being
 * fixed when the app starts, so switching language swaps both in one step and
 * the page on screen, with anything typed into it, stays as it is.
 */
export function AppRouter({ children }: { children: ReactNode }) {
  const { language } = useI18n()
  const [history] = useState(() => createBrowserHistory({ v5Compat: true }))
  const [state, setState] = useState({ action: history.action, location: history.location })

  useLayoutEffect(() => history.listen((next) => startTransition(() => setState(next))), [history])

  const { location } = state
  const prefix = splitLanguage(location.pathname)
  const shown = prefix.language ?? 'en'

  // The address follows the language chosen on the page, also when Back leads
  // to an entry from before the switch.
  useEffect(() => {
    if (shown === language) return
    const { path } = splitLanguage(location.pathname)
    history.replace(localPath(language, path) + location.search + location.hash, location.state)
  }, [history, language, shown, location])

  return (
    <Router basename={localPath(shown, '/')} location={location} navigationType={state.action} navigator={history}>
      {children}
    </Router>
  )
}
