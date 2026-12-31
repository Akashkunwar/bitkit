import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation, useSearchParams } from 'react-router-dom'

/** Typing should not write a new address for every letter; some browsers refuse after a hundred. */
const SETTLE_MS = 300

/**
 * What is typed in a page's search box, kept in the address as `?q=` so that
 * Back from a tool returns to the same results. The address wins when it changes
 * from outside: choosing Home or the logo opens "/", which empties the box.
 */
export function useSearchText(): { text: string; setText: (next: string) => void; keep: () => void } {
  const [params, setParams] = useSearchParams()
  const { key } = useLocation()
  const inAddress = params.get('q') ?? ''
  const [text, setTyped] = useState(inAddress)
  const timer = useRef<number | undefined>(undefined)
  const waiting = useRef<string | null>(null)
  /** What this hook last wrote to the address, until that change arrives. */
  const own = useRef<string | null>(null)

  /** Writes the address now. Call it before leaving, so Back has something to return to. */
  const keep = useCallback(() => {
    window.clearTimeout(timer.current)
    const next = waiting.current
    waiting.current = null
    if (next === null || next.trim() === inAddress) return
    own.current = next.trim()
    // From the address bar, because another part of the page may have just changed it.
    const copy = new URLSearchParams(window.location.search)
    if (next.trim()) copy.set('q', next.trim())
    else copy.delete('q')
    setParams(copy, { replace: true })
  }, [inAddress, setParams])

  const keepRef = useRef(keep)
  keepRef.current = keep

  const setText = useCallback((next: string) => {
    setTyped(next)
    waiting.current = next
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => keepRef.current(), SETTLE_MS)
  }, [])

  const shownKey = useRef(key)
  useEffect(() => {
    if (shownKey.current === key) return
    shownKey.current = key
    // Compared by value: leaving the box writes the address and a click on Home
    // follows at once, so both can arrive here as one change.
    const written = own.current
    own.current = null
    if (written === inAddress) return
    window.clearTimeout(timer.current)
    waiting.current = null
    setTyped(inAddress)
  }, [key, inAddress])

  useEffect(() => () => window.clearTimeout(timer.current), [])

  return { text, setText, keep }
}
