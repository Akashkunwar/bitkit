import { useEffect, useState } from 'react'
import { historyOn } from './prefs'

const KEY = 'bitkit-seen-tools'

function readSeen(): string[] {
  try {
    const ids = JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : []
  } catch {
    return []
  }
}

/** Whether this tool was opened on an earlier visit, so its introduction can stay folded. */
export function hasSeenTool(id: string | undefined): boolean {
  return !!id && readSeen().includes(id)
}

/** The same, and notes that the tool has now been opened. */
export function useSeenTool(id: string | undefined): boolean {
  const [seen] = useState(() => hasSeenTool(id))
  useEffect(() => {
    if (!id || !historyOn()) return
    const ids = readSeen()
    if (ids.includes(id)) return
    try {
      localStorage.setItem(KEY, JSON.stringify([...ids, id]))
    } catch {
      /* private mode */
    }
  }, [id])
  return seen
}
