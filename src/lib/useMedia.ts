import { useSyncExternalStore } from 'react'

/** Follows a CSS media query. False where the browser cannot say. */
export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia?.(query)
      list?.addEventListener?.('change', onChange)
      return () => list?.removeEventListener?.('change', onChange)
    },
    () => window.matchMedia?.(query).matches ?? false,
    () => false,
  )
}

/** The main pointer is a finger: a phone or a tablet, not a laptop with a touch screen. */
export const useTouch = () => useMedia('(pointer: coarse)')

/** A tool stands in one column, so what is beside the preview on a wide screen comes after it. */
export const useStacked = () => useMedia('(max-width: 1100px)')
