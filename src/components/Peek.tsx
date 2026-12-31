import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown } from 'lucide-react'
import { useI18n } from '../lib/i18n'
import './peek.css'

type Area = {
  host: HTMLElement | null
  setHost: (host: HTMLElement | null) => void
  /** Read out by screen readers, which would otherwise hear the whole schedule after every change. */
  voice: HTMLElement | null
}

const AreaContext = createContext<Area | null>(null)

/**
 * Keeps the main result in sight while a phone shows only the settings. Put
 * `PeekArea` around both, `PeekBar` first in the panel with the settings, and
 * `Peek` wherever the result is drawn. The bar leaves with the panel, so it
 * never covers the result itself. Wide screens do not show it.
 */
export function PeekArea({
  children,
  className,
  silent,
}: {
  children: ReactNode
  className?: string
  /** For a result that is a live region itself, so that it is not read twice. */
  silent?: boolean
}) {
  const [host, setHost] = useState<HTMLElement | null>(null)
  const [voice, setVoice] = useState<HTMLElement | null>(null)
  const area = useMemo(() => ({ host, setHost, voice }), [host, voice])
  return (
    <AreaContext.Provider value={area}>
      <div className={className ? `peek-area ${className}` : 'peek-area'}>
        {children}
        {silent ? null : <span ref={setVoice} role="status" className="visually-hidden" />}
      </div>
    </AreaContext.Provider>
  )
}

/** Pressing it goes to the element marked `data-result`. */
export function PeekBar() {
  const { language } = useI18n()
  const area = useContext(AreaContext)
  const bar = useRef<HTMLButtonElement>(null)
  // Not onClick: the text comes from a portal, and React hands a press on it to
  // the place where the portal is written, so the button would not hear of it.
  useEffect(() => {
    const button = bar.current
    const go = () => {
      const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      button
        ?.closest('.peek-area')
        ?.querySelector('[data-result]')
        ?.scrollIntoView({ block: 'start', behavior: calm ? 'auto' : 'smooth' })
    }
    button?.addEventListener('click', go)
    return () => button?.removeEventListener('click', go)
  }, [])
  return (
    <button ref={bar} type="button" className="peek-bar no-print">
      <span className="peek-text" ref={area?.setHost} />
      <span className="visually-hidden">{language === 'hi' ? 'पूरा नतीजा देखें' : 'See the full result'}</span>
      <ChevronDown size={18} aria-hidden="true" />
    </button>
  )
}

/** What the bar says. Without one on the page, the bar is not shown. */
export function Peek({ label, children }: { label: ReactNode; children: ReactNode }) {
  const area = useContext(AreaContext)
  return (
    <>
      {area?.host
        ? createPortal(
            <>
              <span className="peek-label">{label}</span> <strong>{children}</strong>{' '}
            </>,
            area.host,
          )
        : null}
      {area?.voice
        ? createPortal(
            <>
              {label}: {children}
            </>,
            area.voice,
          )
        : null}
    </>
  )
}
