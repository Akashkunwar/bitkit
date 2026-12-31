import { findTools, type Searchable } from './toolSearch'

export type ShortcutRow<T extends Searchable = Searchable> = { tool: T; chords: string[] }

const squash = (keys: string) => keys.toLowerCase().replace(/\s+/g, '')

/**
 * The shortcuts that answer a search: by the tool's name in either language,
 * by its category, or by the keys themselves ("g s" or "gs"), best first. It uses
 * the same search as the rest of the site, so an extra word does not empty the list.
 */
export function findShortcuts<T extends Searchable>(
  rows: ShortcutRow<T>[],
  query: string,
  categoryName: (tool: T) => string = (tool) => tool.category,
): ShortcutRow<T>[] {
  const q = query.trim().toLowerCase()
  if (!q) return rows
  const keys = squash(q)
  const byName = findTools(
    rows.map((row) => row.tool),
    q,
  )
  const named = byName.tools.map((tool) => rows.find((row) => row.tool === tool)!)
  const others = rows.filter(
    (row) =>
      row.chords.some((chord) => chord.toLowerCase().includes(q) || squash(chord).startsWith(keys)) ||
      categoryName(row.tool).toLowerCase().includes(q),
  )
  // Near misses only when there is nothing better.
  if (byName.close && others.length) return others
  return [...new Set([...named, ...others])]
}
