import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'

/**
 * A single shared undo slot rather than a deep history stack.
 *
 * Anything destructive registers "here is how to put it back". The user gets a
 * toast and Ctrl+Z for a short window. One slot is deliberate: a deep stack
 * across tools that each own their own state invites restoring something into
 * a screen that has moved on.
 */

export type UndoEntry = {
  /** Shown in the toast, e.g. "Deleted 3 rows". */
  label: string
  undo: () => void | Promise<void>
  /** Runs instead of `undo` once it can no longer be undone, to free object URLs and the like. */
  expire?: () => void
}

export type UndoApi = {
  /** Registers an undoable action and shows the toast. */
  push: (entry: UndoEntry) => void
  undo: () => void
  dismiss: () => void
  pending: UndoEntry | null
}

export const UNDO_WINDOW_MS = 12_000

export const UndoContext = createContext<UndoApi>({
  push: () => undefined,
  undo: () => undefined,
  dismiss: () => undefined,
  pending: null,
})

export function useUndo(): UndoApi {
  return useContext(UndoContext)
}

/** Drives the provider; the component lives in app/UndoProvider.tsx. */
export function useUndoState(): UndoApi {
  const [pending, setPending] = useState<UndoEntry | null>(null)
  /** The same entry, readable outside a render, so putting something back runs once and not inside a state update. */
  const latest = useRef<UndoEntry | null>(null)
  const timer = useRef<number | undefined>(undefined)

  const dismiss = useCallback(() => {
    window.clearTimeout(timer.current)
    const entry = latest.current
    latest.current = null
    setPending(null)
    entry?.expire?.()
  }, [])

  const push = useCallback(
    (entry: UndoEntry) => {
      window.clearTimeout(timer.current)
      const previous = latest.current
      latest.current = entry
      setPending(entry)
      previous?.expire?.()
      timer.current = window.setTimeout(dismiss, UNDO_WINDOW_MS)
    },
    [dismiss],
  )

  const undo = useCallback(() => {
    const entry = latest.current
    // Taken out first, so that closing the message does not count as giving up on it.
    latest.current = null
    dismiss()
    if (entry) void entry.undo()
  }, [dismiss])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'z' || event.shiftKey) return
      const target = event.target as HTMLElement | null
      const tag = target?.tagName
      // Inside a text field the browser's own undo is the right behaviour.
      // A checkbox or a slider has none.
      const typed = tag === 'INPUT' && !/^(checkbox|radio|range|file|button)$/.test((target as HTMLInputElement).type)
      if (typed || tag === 'TEXTAREA' || target?.isContentEditable) return
      if (!latest.current) return
      event.preventDefault()
      undo()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [undo])

  useEffect(() => () => window.clearTimeout(timer.current), [])

  return { push, undo, dismiss, pending }
}
