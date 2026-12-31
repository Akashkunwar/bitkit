import { useSyncExternalStore } from 'react'
import type { ToolCategory } from '../catalog/types'

/**
 * Categories somebody does not want to see on Home, in the menu, in the phone's
 * Recent list or in search. Their pages still open by address, and a pinned tool
 * stays pinned. Games are hidden by "Work mode" in Data & settings.
 */
const KEY = 'bitkit-hidden-categories'
const NONE: ReadonlySet<ToolCategory> = new Set()

let text: string | null = null
let hidden = NONE
const listeners = new Set<() => void>()

/** The same set for as long as the saved text is the same, so React can compare it. */
export function hiddenCategories(): ReadonlySet<ToolCategory> {
  let saved: string | null = null
  try {
    saved = localStorage.getItem(KEY)
  } catch {
    /* private mode: what was chosen in this tab still holds */
    return hidden
  }
  if (saved === text) return hidden
  text = saved
  try {
    const list: unknown = JSON.parse(saved ?? '[]')
    // 'Site' has the way back in it, so it can never be hidden.
    hidden = new Set(Array.isArray(list) ? (list.filter((name) => name !== 'Site') as ToolCategory[]) : [])
  } catch {
    hidden = NONE
  }
  return hidden
}

export function setCategoryHidden(category: ToolCategory, hide: boolean): void {
  const next = new Set(hiddenCategories())
  if (hide) next.add(category)
  else next.delete(category)
  save(next)
}

export const showAllCategories = () => save(NONE)

function save(next: ReadonlySet<ToolCategory>): void {
  try {
    if (next.size) localStorage.setItem(KEY, JSON.stringify([...next]))
    else localStorage.removeItem(KEY)
  } catch {
    hidden = next
  }
  for (const listener of listeners) listener()
}

/** After something else wrote the storage, such as a restored backup. */
export function reloadHiddenCategories(): void {
  for (const listener of listeners) listener()
}

const subscribe = (listener: () => void) => {
  const onStorage = (event: StorageEvent) => {
    // A null key means that everything was cleared.
    if (event.key === KEY || event.key === null) listener()
  }
  listeners.add(listener)
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', onStorage)
  }
}

export function useHiddenCategories(): ReadonlySet<ToolCategory> {
  return useSyncExternalStore(subscribe, hiddenCategories, () => NONE)
}
