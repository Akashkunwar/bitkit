import { mergePref, sameContent, type MergeOutcome } from './backupMerge'

/** Keeping one tool's list in a file, and joining such a file with the list here. Load it when it is needed. */

type Item = { id: string }

export type SavedCounts = Partial<Record<MergeOutcome, number>>

/** Takes back what bringing in a file did, and leaves alone what was changed since. */
export function undoMerge<T extends Item>(now: readonly T[], before: readonly T[], after: readonly T[]): T[] {
  return now.flatMap((item) => {
    const came = after.find((entry) => entry.id === item.id)
    if (!came || !sameContent(came, item)) return [item]
    const old = before.find((entry) => entry.id === item.id)
    return old ? [old] : []
  })
}

/** What one tool saved, as a file of its own. */
export function listFile(key: string, list: readonly Item[]): string {
  return JSON.stringify({ app: 'bitkit', kind: key, exportedAt: new Date().toISOString(), items: list }, null, 2)
}

/** Reads that file, or takes the same list out of a backup of everything. Null when the text is neither. */
export function readListFile(key: string, text: string): unknown {
  let value: unknown
  try {
    value = JSON.parse(text.replace(/^\uFEFF/, ''))
  } catch {
    return null
  }
  if (!value || typeof value !== 'object') return null
  const { app, kind, items, prefs } = value as Record<string, unknown>
  if (app !== 'bitkit') return null
  if (kind === key) return Array.isArray(items) ? items : null
  if (!Array.isArray(prefs)) return null
  const row = prefs.find((entry) => (entry as { key?: unknown } | null)?.key === key) as { value: unknown } | undefined
  return Array.isArray(row?.value) ? row.value : null
}

/** Joins a list from a file with the one here, by the same rules as a backup of everything. */
export function mergeLists<T extends Item>(
  key: string,
  mine: T[],
  theirs: T[],
  read: (value: unknown) => T[],
): { list: T[]; counts: SavedCounts } {
  const { value, lines } = mergePref(key, mine, theirs)
  const counts: SavedCounts = {}
  for (const { outcome, count } of lines) counts[outcome] = (counts[outcome] ?? 0) + count
  const list = read(value)
  // The ticked days of a habit are added up although both sides count as the same habit. That is a change to be told of, and to undo.
  const changed = mine.filter((item) => {
    const now = list.find((entry) => entry.id === item.id)
    return now && !sameContent(now, item)
  }).length
  const joined = changed - (counts.updated ?? 0)
  if (joined > 0) {
    counts.updated = changed
    counts.same = (counts.same ?? 0) - joined
  }
  return { list, counts }
}
