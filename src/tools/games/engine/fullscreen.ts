import { useEffect, useState, type RefObject } from 'react'

type FullscreenDoc = Document & { webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => void }
type FullscreenEl = HTMLElement & { webkitRequestFullscreen?: () => void }
type Orientation = { lock?: (to: 'landscape') => Promise<void>; unlock?: () => void }

const orientation = () => (typeof screen === 'undefined' ? undefined : (screen.orientation as Orientation | undefined))

/** Android browsers can turn the picture sideways in full screen without the phone being turned. */
export const canLockSideways = (): boolean =>
  typeof document !== 'undefined' && !!document.fullscreenEnabled && typeof orientation()?.lock === 'function'

/**
 * Native fullscreen where the browser has it (desktop, Android, iPad), and a
 * fixed full-window frame where it does not (iPhone Safari), so the button
 * always does something. A `wide` stage also turns the screen sideways where
 * the browser allows it; leaving full screen gives the turn back.
 */
export function useFullscreen(ref: RefObject<HTMLElement | null>, wide = false) {
  const [native, setNative] = useState(false)
  const [pseudo, setPseudo] = useState(false)
  useEffect(() => {
    const doc = document as FullscreenDoc
    const sync = () =>
      setNative(!!ref.current && (doc.fullscreenElement ?? doc.webkitFullscreenElement) === ref.current)
    document.addEventListener('fullscreenchange', sync)
    document.addEventListener('webkitfullscreenchange', sync)
    return () => {
      document.removeEventListener('fullscreenchange', sync)
      document.removeEventListener('webkitfullscreenchange', sync)
    }
  }, [ref])
  // The pseudo mode locks the page behind it, like the real thing does.
  useEffect(() => {
    if (!pseudo) return
    const root = document.documentElement
    root.classList.add('game-locked')
    return () => root.classList.remove('game-locked')
  }, [pseudo])
  const toggle = () => {
    const el = ref.current as FullscreenEl | null
    if (!el) return
    const doc = document as FullscreenDoc
    if (pseudo) {
      setPseudo(false)
      return
    }
    if (doc.fullscreenElement ?? doc.webkitFullscreenElement) {
      if (doc.exitFullscreen) void doc.exitFullscreen().catch(() => undefined)
      else doc.webkitExitFullscreen?.()
      return
    }
    const canNative =
      document.fullscreenEnabled || (doc as { webkitFullscreenEnabled?: boolean }).webkitFullscreenEnabled
    if (canNative && el.requestFullscreen) {
      void el.requestFullscreen().then(
        () => {
          const phone = window.matchMedia?.('(pointer: coarse)').matches && Math.min(screen.width, screen.height) <= 600
          // Refused on computers, tablets held in a stand and iPhones; the picture is then as before.
          if (wide && phone)
            void orientation()
              ?.lock?.('landscape')
              ?.catch(() => undefined)
        },
        () => setPseudo(true),
      )
    } else if (canNative && el.webkitRequestFullscreen) el.webkitRequestFullscreen()
    else setPseudo(true)
  }
  return { active: native || pseudo, pseudo, toggle, exitPseudo: () => setPseudo(false) }
}
