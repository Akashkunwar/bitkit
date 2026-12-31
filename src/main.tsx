import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import './styles/symbolFonts.css'
import './styles/fallbackFont.css'
import './styles/global.css'
import App from './App'
import { MOVED } from './catalog/moved'
import { AppRouter } from './app/AppRouter'
import { ThemeProvider } from './app/Theme'
import { UndoProvider } from './app/UndoToast'
import { I18nProvider } from './app/I18nProvider'
import { initialLanguage } from './lib/i18n'
import { localPath, splitLanguage } from './lib/localePath'
import { watchOutsideRequests } from './lib/outsideRequests'
import { watchProblems } from './lib/problemLog'

// First of all, so the count on the privacy page misses nothing.
watchOutsideRequests()
watchProblems()

// The address is settled before the app starts: old addresses move to their new
// place, and a visitor who reads Hindi gets the Hindi address of the page.
const { path: asked } = splitLanguage(location.pathname)
const [path, query] = (MOVED[asked.replace(/\/$/, '')] ?? asked).split('?')
const search = new URLSearchParams(location.search)
for (const [key, value] of new URLSearchParams(query ?? '')) search.set(key, value)
const address = localPath(initialLanguage(), path)
if (address !== location.pathname || query) {
  history.replaceState(null, '', address + (search.size ? `?${search}` : '') + location.hash)
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <I18nProvider>
      <ThemeProvider>
        <UndoProvider>
          <AppRouter>
            <App />
          </AppRouter>
        </UndoProvider>
      </ThemeProvider>
    </I18nProvider>
  </StrictMode>,
)
