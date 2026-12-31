import { useEffect } from 'react'

/**
 * Starts fetching an engine as soon as a visitor reaches for the drop area:
 * pointing at it, tapping it, tabbing to it, or dragging a file over the page.
 *
 * The page itself shows without waiting for the engine, and most of it has
 * usually arrived by the time a file has been picked. Pass a function that is
 * defined once, outside the component, such as `loadPdfLib`.
 */
export function useWarmEngine(load: () => Promise<unknown>): void {
  useEffect(() => {
    const stop = new AbortController()
    const options = { signal: stop.signal, passive: true, capture: true }
    const start = () => {
      // A browser remembers an import that failed, so a try with no connection would spoil the real one later.
      if (!navigator.onLine) return
      stop.abort()
      // Nothing to say if it fails: the tool asks again when it needs the engine, and explains then.
      load().catch(() => undefined)
    }
    const reached = (event: Event) => {
      if ((event.target as Element | null)?.closest?.('.dropzone')) start()
    }
    for (const type of ['pointerover', 'pointerdown', 'focusin']) document.addEventListener(type, reached, options)
    document.addEventListener('dragenter', start, options)
    return () => stop.abort()
  }, [load])
}
