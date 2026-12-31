import Dexie, { liveQuery, type EntityTable } from 'dexie'
import { toolForPath } from '../registry'
import { splitLanguage } from './localePath'
import { keepsResults } from './resultKeeper'

/** The results of the last day, in a store of their own so that no backup ever includes them. */

export type KeptResult = {
  id: string
  toolId: string
  at: number
  /** Downloaded, and not only shown on the page. */
  saved: boolean
  size: number
  /** A file has a name. Text has none. */
  name?: string
  data: Blob | string
}

export const KEPT_FOR_MS = 24 * 60 * 60_000
export const MOST_KEPT = 40
export const LARGEST_FILE = 100 * 1024 * 1024
export const LARGEST_TOTAL = 300 * 1024 * 1024
/** A tool's newer result takes the place of its earlier one for this long. */
const SAME_WORK_MS = 30 * 60_000

/** Their results are passwords, keys, login codes, unlocked files or notes on health. */
export const NEVER_KEPT = new Set([
  ...['password', 'totp', 'keys', 'encryptfile', 'pdflock', 'settings', 'cycle', 'health'],
])

class ResultsDB extends Dexie {
  results!: EntityTable<KeptResult, 'id'>

  constructor() {
    super('bitkit-results')
    this.version(1).stores({ results: 'id, at' })
  }
}

const db = new ResultsDB()

/** The ids that have to go: those past their time, then the oldest until the rest fits. */
export function tooMany(all: KeptResult[], now: number): string[] {
  let total = 0
  let count = 0
  return [...all]
    .sort((a, b) => b.at - a.at)
    .filter(({ at, size }) => {
      // A clock that was set back must not keep something for ever.
      const fresh = now - at < KEPT_FOR_MS && at <= now + 60_000
      if (fresh && count < MOST_KEPT && total + size <= LARGEST_TOTAL) {
        count += 1
        total += size
        return false
      }
      return true
    })
    .map(({ id }) => id)
}

/** The ids that a new result replaces. */
export function replacedBy(next: KeptResult, all: KeptResult[]): string[] {
  return all
    .filter((old) => old.toolId === next.toolId && old.name === next.name)
    .filter((old) =>
      old.saved ? next.saved && old.size === next.size && old.at > next.at - 5000 : old.at > next.at - SAME_WORK_MS,
    )
    .map(({ id }) => id)
}

async function keep(list: Omit<KeptResult, 'id' | 'at'>[]): Promise<void> {
  const fitting = list.filter(({ size, toolId }) => size > 0 && size <= LARGEST_FILE && !NEVER_KEPT.has(toolId))
  if (!fitting.length) return
  await db.transaction('rw', db.results, async () => {
    // Switched off, and cleared, while this was on its way.
    if (!keepsResults()) return
    for (const one of fitting) {
      const next = { ...one, id: crypto.randomUUID(), at: Date.now() }
      const all = await db.results.toArray()
      // Already downloaded, so showing it again adds nothing.
      if (
        !next.saved &&
        all.some((old) => old.saved && old.toolId === next.toolId && old.name === next.name && old.size === next.size)
      )
        continue
      await db.results.bulkDelete(replacedBy(next, all))
      await db.results.put(next)
    }
    await db.results.bulkDelete(tooMany(await db.results.toArray(), Date.now()))
  })
}

export function keepShown(toolId: string, files: File[] | undefined, text: string | undefined): Promise<void> {
  const list: Omit<KeptResult, 'id' | 'at'>[] = (files ?? [])
    .slice(-MOST_KEPT)
    .map((file) => ({ toolId, saved: false, size: file.size, name: file.name, data: file }))
  // A Wi-Fi code spells out the password.
  if (/^WIFI:/i.test(text?.trim() ?? '')) return Promise.resolve()
  // The text beside a file is what the file holds.
  if (!list.length && text?.trim()) list.push({ toolId, saved: false, size: new Blob([text]).size, data: text })
  return keep(list)
}

export async function keepSaved(pathname: string, blob: Blob, name: string): Promise<void> {
  const tool = toolForPath(splitLanguage(pathname).path)
  if (tool) await keep([{ toolId: tool.id, saved: true, size: blob.size, name, data: blob }])
}

export async function deleteOld(): Promise<void> {
  const old = tooMany(await db.results.toArray(), Date.now())
  if (old.length) await db.results.bulkDelete(old)
}

export async function deleteResult(id: string): Promise<void> {
  await db.results.delete(id)
}

/** Everything, or nothing: also used when all local data is cleared. */
export async function clearResults(): Promise<void> {
  await db.results.clear()
}

/** Calls back with the results, newest first, now and after every change. Returns a stop function. */
export function watchResults(onList: (list: KeptResult[]) => void, onError: () => void): () => void {
  const watch = liveQuery(() => db.results.orderBy('at').reverse().toArray()).subscribe({
    next: (list) => onList(list.filter(({ at }) => Date.now() - at < KEPT_FOR_MS)),
    error: onError,
  })
  return () => watch.unsubscribe()
}
