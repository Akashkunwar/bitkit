import { useSyncExternalStore } from 'react'
import { applyUpdate } from './appUpdate'
import { reloadWouldLose } from './unsaved'

/**
 * What to do when a part of the app cannot be fetched.
 *
 * Usually the site was updated while this tab was open, and the file it asks
 * for has a new name. The browser and React both remember the failure, so
 * asking again does not help. Only loading the page again does.
 */

/** Chrome, Firefox, Safari, Vite (for a stylesheet), and a page that arrived in place of a script. */
export const LOAD_FAILURE =
  /dynamically imported module|importing a module script|load module script|preload css|javascript mime type/i

export function isLoadFailure(error: unknown): error is Error {
  return error instanceof Error && LOAD_FAILURE.test(error.message)
}

const KEY = 'bitkit-reloaded-at'
/** Long enough that a page which fails every time cannot go round in circles. */
const ONCE_IN = 2 * 60_000

/** True when the page has not been reloaded for this reason lately. Notes that it now will be. */
function mayReload(): boolean {
  try {
    const last = Number(sessionStorage.getItem(KEY))
    if (Date.now() - last < ONCE_IN) return false
    sessionStorage.setItem(KEY, String(Date.now()))
    return true
  } catch {
    // Without a note of it there is no telling a first try from a tenth.
    return false
  }
}

/** Not stored by the service worker, so an answer means the site itself can be reached. */
async function siteAnswers(): Promise<boolean> {
  try {
    return (await fetch('/robots.txt', { cache: 'no-store', signal: AbortSignal.timeout(8000) })).ok
  } catch {
    return false
  }
}

/** Resolves once a newer version, if there is one, is ready to take over. */
async function findUpdate(patience = 20_000): Promise<void> {
  const registration = await navigator.serviceWorker?.getRegistration().catch(() => undefined)
  if (!registration || registration.waiting) return
  const update = async () => {
    await registration.update()
    const next = registration.installing
    if (!next) return
    await new Promise<void>((resolve) => {
      next.addEventListener('statechange', () => {
        if (next.state !== 'installing') resolve()
      })
    })
  }
  await Promise.race([update().catch(() => undefined), new Promise((resolve) => setTimeout(resolve, patience))])
}

/** Loads the page again, in the newest version there is. */
export async function startAgain(): Promise<void> {
  if (navigator.onLine) await findUpdate()
  if (navigator.serviceWorker) await applyUpdate()
  else window.location.reload()
}

/**
 * Runs an import that a whole page depends on. If its file is gone, the page is
 * loaded again by itself, once, and the visitor sees only a longer wait. It
 * fails as before when that cannot help or would lose something.
 */
export async function orStartAgain<T>(load: () => Promise<T>): Promise<T> {
  try {
    return await load()
  } catch (error) {
    if (!isLoadFailure(error)) throw error
    setMissing(false)
    if (!navigator.onLine || reloadWouldLose() || !(await siteAnswers()) || !mayReload()) throw error
    await startAgain()
    return new Promise<T>(() => undefined)
  }
}

// ---- Parts that a page asks for later, such as a file format or an engine ----

let missing = false
const listeners = new Set<() => void>()

function setMissing(next: boolean): void {
  if (missing === next) return
  missing = next
  for (const listener of listeners) listener()
}

if (typeof window !== 'undefined') {
  // Vite sends this before the import fails, for any import in the app.
  window.addEventListener('vite:preloadError', () => setMissing(true))
}

export const forgetMissing = () => setMissing(false)

export const isPartMissing = () => missing

/** True after a part of the open page failed to arrive. The page has work on it, so it is not reloaded by itself. */
export function usePartMissing(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => missing,
    () => false,
  )
}
