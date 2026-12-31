import type { ToolHelp } from '../content/toolHelp'
import type { Language } from './i18n'

/** The words under a tool, as src/prerender/help.ts writes them for one page in one language. */
export type PageHelp = ToolHelp & {
  /** Short facts worked out from the catalogue: what it opens, and whether it works offline. */
  facts: string[]
  game: boolean
  /** For a game: its rules, how to play it better, and one situation worked through. From src/lib/games/howto. */
  rules?: string[]
  tips?: string[]
  example?: string
}

/** Where a page's help is kept. The home page has none. */
export function helpAddress(path: string, language: Language): string {
  return `/help/${language}${path}.json`
}

const loaded = new Map<string, Promise<PageHelp | null>>()

/** Fetches a page's help once. Null when it cannot be had, for example offline: the tool works without it. */
export function loadPageHelp(path: string, language: Language): Promise<PageHelp | null> {
  const address = helpAddress(path, language)
  const found = loaded.get(address)
  if (found) return found
  const request = fetch(address)
    .then((response) => (response.ok ? (response.json() as Promise<PageHelp>) : null))
    .catch(() => null)
    .then((help) => {
      if (!help) loaded.delete(address)
      return help
    })
  loaded.set(address, request)
  return request
}
