/**
 * Whether results are kept for a day, and the way in for them. Off until the
 * visitor switches it on at /recent-results. This file is part of every
 * download, so the storage itself is in recentResults.ts and loads when needed.
 */

const KEY = 'bitkit-keep-results'
/** A result that is still being changed is kept once it has been left alone this long. */
const SETTLED_MS = 2000

export function keepsResults(): boolean {
  try {
    return localStorage.getItem(KEY) === 'on'
  } catch {
    return false
  }
}

export function setKeepsResults(on: boolean): void {
  if (on) localStorage.setItem(KEY, 'on')
  else localStorage.removeItem(KEY)
}

const waiting = new Map<string, number>()

/** What a tool shows as its result, whether or not it is ever saved. */
export function offerResult(toolId: string, files: File[] | undefined, text: string | undefined): void {
  window.clearTimeout(waiting.get(toolId))
  if (!keepsResults() || (!files?.length && !text?.trim())) return
  waiting.set(
    toolId,
    window.setTimeout(() => {
      waiting.delete(toolId)
      void import('./recentResults').then((store) => store.keepShown(toolId, files, text)).catch(() => undefined)
    }, SETTLED_MS),
  )
}

/** A file that was just downloaded from the tool on the screen. */
export function offerSaved(blob: Blob, name: string): void {
  if (!keepsResults()) return
  const { pathname } = window.location
  void import('./recentResults').then((store) => store.keepSaved(pathname, blob, name)).catch(() => undefined)
}

/** Deletes what has run out, now and every few minutes while BitKit is open. Returns a stop function. */
export function watchForOldResults(): () => void {
  const check = () => {
    if (keepsResults()) void import('./recentResults').then((store) => store.deleteOld()).catch(() => undefined)
  }
  check()
  const timer = window.setInterval(check, 5 * 60_000)
  return () => window.clearInterval(timer)
}
