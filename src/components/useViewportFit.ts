import { useEffect, type RefObject } from 'react'

/**
 * Keeps a fixed overlay inside the visible part of the screen. On phones the
 * on-screen keyboard shrinks the visual viewport but not the layout one, so a
 * dialog sized to the window would sit half under the keyboard. The overlay
 * gets --vv-top and --vv-h, which the backdrop styles use when present.
 */
export function useViewportFit(ref: RefObject<HTMLElement | null>, active: boolean) {
  useEffect(() => {
    const view = window.visualViewport
    const el = ref.current
    if (!active || !view || !el) return
    const sync = () => {
      el.style.setProperty('--vv-top', `${Math.round(view.offsetTop)}px`)
      el.style.setProperty('--vv-h', `${Math.round(view.height)}px`)
    }
    sync()
    view.addEventListener('resize', sync)
    view.addEventListener('scroll', sync)
    return () => {
      view.removeEventListener('resize', sync)
      view.removeEventListener('scroll', sync)
    }
  }, [ref, active])
}
