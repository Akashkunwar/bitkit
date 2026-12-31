import { useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { UNSAFE_NavigationContext as NavigationContext, useLocation, type To } from 'react-router-dom'
import { Dialog } from '../components/Dialog'
import { takeHandoff } from '../lib/handoff'
import { useI18n } from '../lib/i18n'
import { splitLanguage } from '../lib/localePath'
import { hasUnsavedWork } from '../lib/unsaved'

/** The same page in another language is still the same page. */
const page = (pathname: string) => splitLanguage(pathname).path

function changesPage(to: To): boolean {
  const next = typeof to === 'string' ? new URL(to, window.location.href).pathname : to.pathname
  return !!next && page(next) !== page(window.location.pathname)
}

/** A result sent on to the next tool is not lost. */
const carriesWork = (state: unknown) => !!(state as { handoff?: unknown } | null)?.handoff

/**
 * Back and Forward reach listeners in the order they were added, so this one is
 * added as the app loads, ahead of the router's own. A step that was taken back
 * must not reach the router.
 */
let onStep: ((event: PopStateEvent) => void) | null = null
if (typeof window !== 'undefined') window.addEventListener('popstate', (event) => onStep?.(event))

const entryIndex = () => (window.history.state as { idx?: number } | null)?.idx

/**
 * Asks before leaving a page that holds unsaved work: a link, a shortcut, the
 * Back button or the swipe that does the same. Closing the tab is covered by
 * the browser's own question in src/lib/unsaved.ts.
 *
 * It sits between the router and the app, so no tool has to do anything.
 */
export function LeaveGuard({ children }: { children: ReactNode }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const context = useContext(NavigationContext)
  const { navigator } = context
  const [leave, setLeave] = useState<(() => void) | null>(null)

  const guarded = useMemo(() => {
    const ask =
      (go: typeof navigator.push): typeof navigator.push =>
      (to, state, options) => {
        const act = () => go.call(navigator, to, state, options)
        if (hasUnsavedWork() && changesPage(to) && !carriesWork(state)) setLeave(() => act)
        else act()
      }
    return {
      ...context,
      navigator: {
        createHref: navigator.createHref.bind(navigator),
        encodeLocation: navigator.encodeLocation?.bind(navigator),
        go: navigator.go.bind(navigator),
        push: ask(navigator.push),
        replace: ask(navigator.replace),
      },
    }
  }, [context, navigator])

  // Back and Forward have already happened when the page hears of them, so a
  // step that should wait is taken back, and taken again if the visitor agrees.
  const location = useLocation()
  const shown = useRef({ pathname: location.pathname, index: entryIndex() })
  useEffect(() => {
    shown.current = { pathname: location.pathname, index: entryIndex() }
  }, [location])
  useEffect(() => {
    let undoing = false
    let agreed = false
    onStep = (event) => {
      if (undoing) {
        undoing = false
        event.stopImmediatePropagation()
        return
      }
      if (agreed) {
        agreed = false
        return
      }
      const { pathname, index } = shown.current
      const next = entryIndex()
      if (!hasUnsavedWork() || page(window.location.pathname) === pathname) return
      if (index === undefined || next === undefined || next === index) return
      event.stopImmediatePropagation()
      const step = next - index
      undoing = true
      window.history.go(-step)
      setLeave(() => () => {
        agreed = true
        window.history.go(step)
      })
    }
    return () => {
      onStep = null
    }
  }, [])

  const stay = () => {
    // Files on their way to the page that is not opened now would turn up in the next one.
    takeHandoff()
    setLeave(null)
  }

  return (
    <NavigationContext.Provider value={guarded}>
      {children}
      {leave ? (
        <Dialog title={L('Leave this page?', 'यह पेज छोड़ें?')} onClose={stay}>
          <p>
            {L(
              'What you have done here has not been saved or downloaded. It will be gone if you leave.',
              'यहाँ किया गया काम अभी सेव या डाउनलोड नहीं हुआ है। पेज छोड़ने पर वह चला जाएगा।',
            )}
          </p>
          <div className="dialog-actions">
            <button type="button" className="btn btn-primary" data-autofocus onClick={stay}>
              {L('Stay here', 'यहीं रहें')}
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => {
                setLeave(null)
                leave()
              }}
            >
              {L('Leave without saving', 'बिना सेव किए छोड़ें')}
            </button>
          </div>
        </Dialog>
      ) : null}
    </NavigationContext.Provider>
  )
}
