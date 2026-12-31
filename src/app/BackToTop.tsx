import { useSyncExternalStore } from 'react'
import { ArrowUp } from 'lucide-react'
import { useI18n } from '../lib/i18n'
import './backToTop.css'

/** A page has to be scrolled this many screens before the button is worth its space. */
const SCREENS = 2

function subscribe(onChange: () => void): () => void {
  window.addEventListener('scroll', onChange, { passive: true })
  window.addEventListener('resize', onChange)
  return () => {
    window.removeEventListener('scroll', onChange)
    window.removeEventListener('resize', onChange)
  }
}

const isFarDown = () => window.scrollY > window.innerHeight * SCREENS

function goUp() {
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  window.scrollTo({ top: 0, behavior: still ? 'auto' : 'smooth' })
  // The button is about to go, so the keyboard moves to where the reader is going.
  const title = document.querySelector<HTMLElement>('#main h1')
  if (!title) return
  title.tabIndex = -1
  title.focus({ preventScroll: true })
}

/** A small button that appears on long pages, two screens down. */
export function BackToTop() {
  const { language } = useI18n()
  const shown = useSyncExternalStore(subscribe, isFarDown, () => false)
  if (!shown) return null
  const label = language === 'hi' ? 'ऊपर जाएँ' : 'Back to top'
  return (
    <button type="button" className="back-to-top no-print" aria-label={label} title={label} onClick={goUp}>
      <ArrowUp size={20} aria-hidden="true" />
    </button>
  )
}
