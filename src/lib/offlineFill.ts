import { runsAsApp } from './install'
import { offlineState, storeTools } from './offlineTools'

/**
 * Stores tools while nothing else is going on, so they are there when the
 * connection is not. A first visit stores only the tool that was opened.
 * Nothing is stored for somebody who asked their browser to save data.
 */

type Connection = { saveData?: boolean; effectiveType?: string; type?: string }

/** At most this much is fetched for tools that a visitor without the app has not opened. */
const RETURNING_LIMIT = 4_000_000

/** `open`: the tool on screen. `likely`: also the ones this visitor may want next. */
export type FillPlan = 'nothing' | 'open' | 'likely' | 'all'

export function fillPlan({
  connection,
  online,
  returning,
  installed,
}: {
  connection?: Connection
  online: boolean
  /** BitKit was already stored when the page opened, so this is not the first visit. */
  returning: boolean
  installed: boolean
}): FillPlan {
  if (!online || connection?.saveData) return 'nothing'
  const slow = connection?.effectiveType !== undefined && connection.effectiveType !== '4g'
  if (slow || connection?.type === 'cellular') return 'open'
  if (installed) return 'all'
  return returning ? 'likely' : 'open'
}

const returning = typeof navigator !== 'undefined' && Boolean(navigator.serviceWorker?.controller)

/** Whether the service worker is in charge. On a first visit that takes a few seconds. */
async function inCharge(): Promise<boolean> {
  const container = navigator.serviceWorker
  if (!container || container.controller) return Boolean(container)
  return new Promise((resolve) => {
    container.addEventListener('controllerchange', () => resolve(true), { once: true })
    setTimeout(() => resolve(false), 60_000)
  })
}

function whenIdle(run: () => void, delay: number): () => void {
  let idle = 0
  const timer = window.setTimeout(() => {
    if ('requestIdleCallback' in window) idle = window.requestIdleCallback(run, { timeout: 10_000 })
    else run()
  }, delay)
  return () => {
    window.clearTimeout(timer)
    if (idle) window.cancelIdleCallback(idle)
  }
}

let filling = false

async function fill(open: string | undefined, likely: () => Promise<string[]>): Promise<void> {
  const plan = fillPlan({
    connection: (navigator as { connection?: Connection }).connection,
    online: navigator.onLine,
    returning,
    installed: runsAsApp(),
  })
  if (plan === 'nothing' || !(await inCharge())) return
  if (open && !(await storeTools([open], { engines: true }))) return
  if (plan === 'open' || filling) return
  filling = true
  try {
    const state = await offlineState()
    if (!state) return
    const first = await likely()
    if (plan === 'likely') await storeTools(first, { engines: true, limit: RETURNING_LIMIT })
    // The app promises to work offline, so it gets every tool, and engines for the likely ones.
    else if (await storeTools(first, { engines: true })) await storeTools(state.all)
  } finally {
    filling = false
  }
}

/**
 * Call when a page has opened, with its tool. `likely` names the tools to go on
 * with, best first. Returns a way to call it off, for a page left at once.
 */
export function fillWhenIdle(open: string | undefined, likely: () => Promise<string[]>): () => void {
  return whenIdle(() => void fill(open, likely).catch(() => undefined), 4000)
}
