/**
 * Counts what this page itself has asked other sites for, for the check on the
 * privacy page. The browser keeps the list; nothing is sent or saved.
 *
 * A page cannot see everything: requests made by the frames of the code
 * playground and the HTML preview, by the browser's own speech service, and by
 * links opened in a new tab are not in the browser's list. The privacy page says so.
 */

export type RequestCount = {
  /** False where the browser keeps no list, so the page must not claim zero. */
  known: boolean
  /** Requests to other sites. */
  outside: number
  /** Each other site asked, with how often. */
  hosts: { host: string; count: number }[]
}

/** The site an address belongs to when it is not ours. Null for our own files and for data that never leaves. */
export function outsideHost(address: string, own: string): string | null {
  let url: URL
  try {
    url = new URL(address, own)
  } catch {
    return null
  }
  if (!/^(?:https?|wss?):$/.test(url.protocol) || url.host === new URL(own).host) return null
  return url.host
}

export function countOutside(addresses: string[], own: string): RequestCount {
  const counts = new Map<string, number>()
  for (const address of addresses) {
    const host = outsideHost(address, own)
    if (host) counts.set(host, (counts.get(host) ?? 0) + 1)
  }
  const hosts = [...counts].map(([host, count]) => ({ host, count })).sort((a, b) => b.count - a.count)
  return { known: true, outside: hosts.reduce((sum, { count }) => sum + count, 0), hosts }
}

export const UNKNOWN: RequestCount = { known: false, outside: 0, hosts: [] }

const outside: string[] = []
const listeners = new Set<() => void>()
let latest = UNKNOWN

/** Called once, before the app starts: the browser's own list stops growing after 250 entries. */
export function watchOutsideRequests(): void {
  if (latest.known || typeof PerformanceObserver === 'undefined') return
  if (!PerformanceObserver.supportedEntryTypes?.includes('resource')) return
  const own = window.location.origin
  latest = countOutside([], own)
  new PerformanceObserver((list) => {
    const found = list.getEntries().filter((entry) => outsideHost(entry.name, own))
    if (!found.length) return
    outside.push(...found.map((entry) => entry.name))
    latest = countOutside(outside, own)
    for (const listener of listeners) listener()
  }).observe({ type: 'resource', buffered: true })
}

export const outsideRequests = (): RequestCount => latest

export function onOutsideRequest(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
