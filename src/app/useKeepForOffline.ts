import { useEffect } from 'react'
import { getPref } from '../lib/db'
import { fillWhenIdle } from '../lib/offlineFill'
import { readRecents } from '../lib/prefs'
import { popularTools } from '../registry'

/** Pinned first, then what was used last, then what most people use. */
async function likelyTools(): Promise<string[]> {
  const [pins, recents] = await Promise.all([getPref<string[]>('favorites', []), readRecents()])
  return [...new Set([...pins, ...recents, ...popularTools().map((tool) => tool.id)])]
}

/** Stores the open tool for use without a connection, and more tools when there is time. */
export function useKeepForOffline(toolId: string | undefined): void {
  useEffect(() => fillWhenIdle(toolId, likelyTools), [toolId])
}
