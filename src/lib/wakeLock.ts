import { useEffect } from 'react'

type Lock = { release: () => Promise<void>; released?: boolean }

/**
 * Keeps the screen from dimming and locking while `on`. The browser drops the
 * lock whenever the page is hidden, so it is asked for again on return. Does
 * nothing where the browser has no such lock, or refuses it (low battery).
 */
export function useWakeLock(on: boolean) {
  useEffect(() => {
    const wake = (navigator as { wakeLock?: { request: (type: 'screen') => Promise<Lock> } }).wakeLock
    if (!on || !wake) return
    let lock: Lock | null = null
    let asking = false
    let ended = false
    const ask = async () => {
      if (asking || document.hidden || (lock && !lock.released)) return
      asking = true
      try {
        const got = await wake.request('screen')
        // Granted after the game stopped: give it straight back.
        if (ended) void got.release().catch(() => undefined)
        else lock = got
      } catch {
        /* refused; the screen follows the phone's own setting */
      } finally {
        asking = false
      }
    }
    const seen = () => void ask()
    void ask()
    document.addEventListener('visibilitychange', seen)
    return () => {
      ended = true
      document.removeEventListener('visibilitychange', seen)
      void lock?.release().catch(() => undefined)
    }
  }, [on])
}
