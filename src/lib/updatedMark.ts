/**
 * Remembers, across one reload of this tab, that the visitor just let a new
 * version in. The old version cannot link to the list of changes itself: its
 * copy of that page does not have the new entries yet.
 */
const KEY = 'bitkit-just-updated'

export function markUpdated(): void {
  try {
    sessionStorage.setItem(KEY, '1')
  } catch {
    /* Storage is off, so the message is skipped. */
  }
}

/** True once after an update, then false again. */
export function wasJustUpdated(): boolean {
  try {
    const marked = sessionStorage.getItem(KEY) === '1'
    sessionStorage.removeItem(KEY)
    return marked
  } catch {
    return false
  }
}
