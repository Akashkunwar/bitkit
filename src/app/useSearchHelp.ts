import { useEffect, useState } from 'react'
import type * as Help from './searchHelp'

export type SearchHelp = typeof Help

let loaded: SearchHelp | null = null

/** The part of the search that loads with the first letter. Null until it is here; tools are found without it. */
export function useSearchHelp(typed: boolean): SearchHelp | null {
  const [help, setHelp] = useState(loaded)
  useEffect(() => {
    if (!typed || help) return undefined
    let current = true
    import('./searchHelp')
      .then((file) => {
        loaded = file
        if (current) setHelp(file)
      })
      // Offline before it was ever stored: the search goes on without it.
      .catch(() => undefined)
    return () => {
      current = false
    }
  }, [typed, help])
  return help
}
