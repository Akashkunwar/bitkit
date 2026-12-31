import { useCallback, useEffect, useRef } from 'react'
import { useI18n } from './i18n'
import { useUndo, type UndoEntry } from './undo'

/**
 * Puts back what was taken out of a list, and keeps anything that changed since:
 * a row added or edited after the delete stays. Used by undo.
 */
export function putBack<T>(current: readonly T[], before: readonly T[], after: readonly T[]): T[] {
  const gone: { at: number; item: T }[] = []
  let kept = 0
  before.forEach((item, at) => {
    if (kept < after.length && Object.is(item, after[kept])) kept += 1
    else gone.push({ at, item })
  })
  // The list was swapped for another one, not shortened.
  if (kept < after.length) return [...before]
  const next = [...current]
  for (const { at, item } of gone) next.splice(Math.min(at, next.length), 0, item)
  return next
}

type RemovalOptions = {
  /** What was removed, such as a file name. Left out, the message counts the items. */
  name?: string
  /** The whole message, when "Removed" and "Cleared" do not fit. */
  label?: string
  /** Extra state to put back along with the value. */
  restore?: () => void
  /** Frees object URLs and the like, once it can no longer be undone. */
  expire?: () => void
}

/**
 * Deletes with an Undo message, for every remove and clear button.
 *
 *   const takeOut = useRemoval()
 *   takeOut(rows, setRows, rows.filter((row) => row.id !== id), { name: row.name })
 *   takeOut(text, setText, '')
 */
export function useRemoval() {
  const { push, dismiss, pending } = useUndo()
  const { language } = useI18n()
  const mine = useRef<UndoEntry | null>(null)
  const shown = useRef(pending)
  shown.current = pending
  const close = useRef(dismiss)
  close.current = dismiss

  // Leaving the tool: there is nothing left to put it back into.
  useEffect(
    () => () => {
      if (mine.current && shown.current === mine.current) close.current()
    },
    [],
  )

  return useCallback(
    <T>(before: T, set: (change: (current: T) => T) => void, after: T, options: RemovalOptions = {}) => {
      const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
      const { name, restore, expire } = options
      const count = Array.isArray(before) && Array.isArray(after) ? before.length - after.length : 0
      const label =
        options.label ??
        (name
          ? L(`Removed ${name}`, `${name} हटाया गया`)
          : count === 1
            ? L('Removed 1 item', '1 चीज़ हटाई गई')
            : count > 1
              ? L(`Removed ${count} items`, `${count} चीज़ें हटाई गईं`)
              : L('Cleared', 'साफ़ किया गया'))
      set(() => after)
      const entry: UndoEntry = {
        label,
        undo: () => {
          set((current) =>
            Array.isArray(current) && Array.isArray(before) && Array.isArray(after)
              ? (putBack(current, before, after) as T)
              : before,
          )
          restore?.()
        },
        expire,
      }
      mine.current = entry
      push(entry)
    },
    [language, push],
  )
}
