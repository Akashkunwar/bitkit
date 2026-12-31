import { useCallback, useEffect, useRef } from 'react'

/**
 * Knows whether the page holds work that would be lost.
 *
 * Closing the tab then asks first (the browser's own question), and so does
 * leaving for another page inside the app (src/app/LeaveGuard.tsx).
 */

const unsaved = new Set<symbol>()
const SAVED = 'bitkit-saved'

function onBeforeUnload(event: BeforeUnloadEvent): void {
  event.preventDefault()
  // Older browsers only ask when this is set.
  event.returnValue = ''
}

/** The listener is only there while it is needed: it stops the browser keeping the page ready for Back. */
function mark(id: symbol, on: boolean): void {
  const before = unsaved.size
  if (on) unsaved.add(id)
  else unsaved.delete(id)
  if (!before && unsaved.size) window.addEventListener('beforeunload', onBeforeUnload)
  if (before && !unsaved.size) window.removeEventListener('beforeunload', onBeforeUnload)
}

export function hasUnsavedWork(): boolean {
  return unsaved.size > 0
}

const held = new Set<() => boolean>()

/**
 * For files in memory that outlive a page but not a reload, such as those in the
 * tray. Nobody is asked about them on leaving; the app just never reloads by
 * itself while there are some. Returns a function that takes the check off.
 */
export function heldInMemory(check: () => boolean): () => void {
  held.add(check)
  return () => {
    held.delete(check)
  }
}

/** Whether loading the page again would lose anything of the visitor's. */
export function reloadWouldLose(): boolean {
  return hasUnsavedWork() || [...held].some((check) => check())
}

/** Called by the download and share helpers. Tools that save elsewhere can call it too. */
export function noteWorkSaved(): void {
  window.dispatchEvent(new Event(SAVED))
}

const isNothing = (work: unknown) => !work || (Array.isArray(work) && !work.length)

/**
 * Pass the state that holds the visitor's work, such as the list of edits.
 * What the tool opens with does not count, and neither does an empty list,
 * null, false or ''. Any download or share from the page counts as saving.
 * Returns a function to call after saving in some other way.
 */
export function useUnsavedWork(work: unknown): () => void {
  const id = useRef(Symbol('work'))
  const saved = useRef(work)
  const latest = useRef(work)
  latest.current = work

  const check = useCallback(() => {
    mark(id.current, !isNothing(latest.current) && latest.current !== saved.current)
  }, [])
  const markSaved = useCallback(() => {
    saved.current = latest.current
    check()
  }, [check])

  useEffect(check, [check, work])
  useEffect(() => {
    const token = id.current
    window.addEventListener(SAVED, markSaved)
    return () => {
      window.removeEventListener(SAVED, markSaved)
      mark(token, false)
    }
  }, [markSaved])

  return markSaved
}
