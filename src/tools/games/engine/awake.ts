import { useEffect, useState } from 'react'
import { useWakeLock } from '../../../lib/wakeLock'

/** Long enough to think over a move; after that the game was put down and the phone may sleep. */
const IDLE_MS = 10 * 60_000

/**
 * Keeps the screen on while someone plays: from their first touch or key, the
 * press on Play included, until the game stops or nothing has been pressed for
 * ten minutes. A board that is only looked at does not hold the screen.
 */
export function useKeepAwake(playing: boolean) {
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let timer = 0
    const touched = () => {
      window.clearTimeout(timer)
      setBusy(true)
      timer = window.setTimeout(() => setBusy(false), IDLE_MS)
    }
    const events = ['pointerdown', 'keydown'] as const
    events.forEach((name) => window.addEventListener(name, touched, { passive: true, capture: true }))
    return () => {
      window.clearTimeout(timer)
      events.forEach((name) => window.removeEventListener(name, touched, { capture: true }))
    }
  }, [])
  useWakeLock(playing && busy)
}
