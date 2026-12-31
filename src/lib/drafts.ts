import { useEffect, useRef, useSyncExternalStore } from 'react'

/**
 * Text people typed, kept for as long as the tab is open.
 *
 * A refresh or a trip to another page empties a tool. The draft is written to
 * sessionStorage, which the browser clears with the tab, and offered back at
 * the top of the tool. It is never put back without being asked for, because
 * the tool may have been opened with something else in it.
 */

const PREFIX = 'bitkit-draft:'
/** The browser allows about 5 million characters for every draft together. */
const MAX_CHARS = 1_000_000
const WAIT_MS = 400

export function isBlank(value: unknown): boolean {
  if (typeof value === 'string') return !value.trim()
  if (value === null || value === undefined) return true
  if (typeof value !== 'object') return false
  // Next to text, a number or a switch is a setting, not something typed.
  const parts = Object.values(value).filter((part) => typeof part === 'string' || typeof part === 'object')
  return parts.every(isBlank)
}

export function readDraft(key: string): unknown {
  try {
    const raw = sessionStorage.getItem(PREFIX + key)
    return raw === null ? undefined : (JSON.parse(raw) as unknown)
  } catch {
    return undefined
  }
}

export function dropDraft(key: string): void {
  try {
    sessionStorage.removeItem(PREFIX + key)
  } catch {
    /* private mode */
  }
}

export function dropAllDrafts(): void {
  try {
    for (const key of Object.keys(sessionStorage)) if (key.startsWith(PREFIX)) sessionStorage.removeItem(key)
  } catch {
    /* private mode */
  }
}

/** Takes the value already written as JSON. False when it is too long or there is no room. */
export function writeDraft(key: string, json: string): boolean {
  if (json.length > MAX_CHARS) {
    // An old, shorter version would be offered as if it were the latest.
    dropDraft(key)
    return false
  }
  try {
    sessionStorage.setItem(PREFIX + key, json)
    return true
  } catch {
    dropDraft(key)
    return false
  }
}

/** The first words of a draft, so people can see which text is meant. */
export function draftPreview(value: unknown): string {
  if (typeof value === 'string') {
    const words = value.trim().replace(/\s+/g, ' ')
    return words.length > 60 ? `${words.slice(0, 60).trimEnd()}…` : words
  }
  if (!value || typeof value !== 'object') return ''
  for (const part of Object.values(value)) {
    const words = draftPreview(part)
    if (words) return words
  }
  return ''
}

export type DraftOffer = {
  preview: string
  /** Puts the text back and returns how to undo that. */
  restore: () => () => void
  dismiss: () => void
}

let offers: readonly DraftOffer[] = []
const listeners = new Set<() => void>()

function setOffers(next: readonly DraftOffer[]): void {
  offers = next
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** What the open tool has to offer back. Read by ToolLayout. */
export function useDraftOffers(): readonly DraftOffer[] {
  return useSyncExternalStore(
    subscribe,
    () => offers,
    () => offers,
  )
}

/**
 * Keeps `value` for the session and offers it back after a refresh or a visit
 * to another page. ToolLayout shows the offer, so this one line is all a tool
 * needs. Never use it for passwords, keys or anything else that is secret.
 */
export function useDraft<T>(key: string, value: T, restore: (value: T) => void): void {
  const latest = useRef(value)
  latest.current = value
  const put = useRef(restore)
  put.current = restore
  const written = useRef<string | null>(null)

  useEffect(() => {
    const found = readDraft(key) as T | undefined
    if (found === undefined || isBlank(found)) return undefined
    if (JSON.stringify(found) === JSON.stringify(latest.current)) return undefined
    const remove = () => setOffers(offers.filter((entry) => entry !== offer))
    const offer: DraftOffer = {
      preview: draftPreview(found),
      restore: () => {
        const before = latest.current
        put.current(found)
        remove()
        return () => put.current(before)
      },
      dismiss: () => {
        if (JSON.stringify(readDraft(key)) === JSON.stringify(found)) dropDraft(key)
        remove()
      },
    }
    setOffers([...offers, offer])
    return remove
  }, [key])

  const save = useRef(() => undefined as void)
  save.current = () => {
    const json = JSON.stringify(latest.current) ?? 'null'
    if (json === written.current) return
    written.current = json
    if (isBlank(latest.current)) dropDraft(key)
    else writeDraft(key, json)
  }

  // Writing waits for a pause in typing, so a long text is not turned into JSON on every key.
  useEffect(() => {
    // What the tool opens with is not something the visitor typed.
    written.current ??= JSON.stringify(latest.current) ?? 'null'
    const timer = window.setTimeout(() => save.current(), WAIT_MS)
    return () => window.clearTimeout(timer)
  })
  useEffect(() => {
    const flush = () => save.current()
    window.addEventListener('pagehide', flush)
    return () => {
      window.removeEventListener('pagehide', flush)
      flush()
    }
  }, [])
}
