import { useEffect, useRef, type DependencyList } from 'react'
import { useLocation } from 'react-router-dom'
import { takeHandoff, type HandoffPayload } from './handoff'

/**
 * Hands something meant for one screen to that screen, once.
 *
 * In development React runs every effect, undoes it and runs it again at once on
 * the same component. So the screen gets it a moment later, when that is over:
 * straight away would put two copies of a file in every list, or give it to work
 * that is stopped by the undoing. Until then the component itself holds it, never
 * a place where the next tool would find it.
 */
export function useArrival<T>(take: () => T | null, use: (value: T) => void, deps: DependencyList): void {
  const latest = useRef(use)
  latest.current = use
  const waiting = useRef<{ value: T } | null>(null)

  useEffect(() => {
    const value = take()
    if (value !== null) waiting.current = { value }
    if (!waiting.current) return undefined
    let current = true
    queueMicrotask(() => {
      if (!current || !waiting.current) return
      const arrived = waiting.current.value
      waiting.current = null
      latest.current(arrived)
    })
    return () => {
      current = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
}

/** Calls back with the files or text another tool sent here, if any. */
export function useHandoff(onPayload: (payload: HandoffPayload) => void): void {
  const location = useLocation()
  useArrival(takeHandoff, onPayload, [location.key, location.state])
}
