import { useCallback, useEffect, useRef } from 'react'
import { getPref } from './db'
import { clearSettings, writeSettings } from './prefs'
import { applyShare, useShareLink, type AnyField, type ShareField, type ShareValue } from './shareLink'

const read = (fields: Record<string, AnyField>) =>
  Object.fromEntries(Object.entries(fields).map(([name, [value]]) => [name, value]))

/**
 * For a tool that keeps each choice in its own useState: remembers them after a
 * reload and carries them in the share link. Fields are written the same way as
 * for useShareLink, and the same rules decide what is let back in.
 *
 *     const reset = useRemembered('gradient', { angle: [angle, setAngle, within(0, 360)] })
 *
 * A design opened from a link is not kept as the visitor's own until they work
 * on it. The function that comes back returns to what the tool opens with.
 */
export function useRemembered<T extends Record<string, ShareValue>>(
  toolId: string,
  fields: { [K in keyof T]: ShareField<T[K]> },
): () => void {
  useShareLink(fields)
  const latest = useRef(fields as unknown as Record<string, AnyField>)
  latest.current = fields as unknown as Record<string, AnyField>
  const first = useRef(read(latest.current))
  const linked = useRef(window.location.hash.startsWith('#share='))
  /** What is saved, or needs no saving. */
  const known = useRef(JSON.stringify(first.current))
  const loaded = useRef(false)

  useEffect(() => {
    let live = true
    const touched = () => {
      linked.current = false
    }
    window.addEventListener('input', touched, true)
    window.addEventListener('click', touched, true)
    void (async () => {
      const stored = linked.current
        ? null
        : await getPref<Record<string, unknown> | null>(`tool-settings:${toolId}`, null).catch(() => null)
      if (!live) return
      if (stored) {
        known.current = JSON.stringify(stored)
        // Whatever was changed while this was loading is newer.
        const untouched = Object.entries(latest.current).filter(
          ([name, [value]]) => JSON.stringify(value) === JSON.stringify(first.current[name]),
        )
        applyShare(stored, Object.fromEntries(untouched))
      }
      loaded.current = true
    })()
    return () => {
      live = false
      window.removeEventListener('input', touched, true)
      window.removeEventListener('click', touched, true)
    }
  }, [toolId])

  const save = useRef(() => undefined as void)
  save.current = () => {
    if (!loaded.current || linked.current) return
    const now = read(latest.current)
    const json = JSON.stringify(now)
    if (json === known.current) return
    known.current = json
    if (json === JSON.stringify(first.current)) void clearSettings(toolId)
    else void writeSettings(toolId, now)
  }
  // Dragging a slider changes the design many times a second.
  useEffect(() => {
    const timer = window.setTimeout(() => save.current(), 250)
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

  return useCallback(() => {
    for (const [name, [, set]] of Object.entries(latest.current)) set(first.current[name])
  }, [])
}
