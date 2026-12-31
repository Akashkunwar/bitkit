/** Undo and redo for the PDF editor: whole versions of the page list, which share everything that did not change. */
import type { PageState } from './pdfEdit'

export type History = {
  past: PageState[][]
  now: PageState[]
  future: PageState[][]
  /** Changes with the same tag that follow each other are one step, such as nudging a mark with the arrow keys. */
  tag?: string
}

const LONGEST = 200

export const startHistory = (now: PageState[]): History => ({ past: [], now, future: [] })

export function changePages(history: History, now: PageState[], tag?: string): History {
  if (now === history.now) return history
  if (tag && tag === history.tag) return { ...history, now, future: [] }
  return { past: [...history.past, history.now].slice(-LONGEST), now, future: [], tag }
}

export function undoChange({ past, now, future }: History): History {
  const before = past[past.length - 1]
  return before ? { past: past.slice(0, -1), now: before, future: [now, ...future] } : { past, now, future }
}

export function redoChange({ past, now, future }: History): History {
  const [after, ...rest] = future
  return after ? { past: [...past, now], now: after, future: rest } : { past, now, future }
}

/** The page to show after a step back or forward, so nobody has to look for what changed. */
export function changedPage(before: PageState[], after: PageState[], shown: string | null): string | null {
  const known = new Map(before.map((page) => [page.id, page]))
  const differs = after.filter((page) => known.get(page.id) !== page)
  if (differs.some((page) => page.id === shown)) return shown
  if (differs.length) return differs[0].id
  if (after.some((page) => page.id === shown)) return shown
  const at = before.findIndex((page) => page.id === shown)
  return after[Math.min(Math.max(at, 0), after.length - 1)]?.id ?? null
}
