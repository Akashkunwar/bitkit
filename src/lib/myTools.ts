import { useSyncExternalStore } from 'react'
import { MOVED_IDS } from '../catalog/moved'
import { getPref, setPref, watchPref } from './db'
import { fold } from './searchWords'
import { singleKeysOn, useSingleKeys } from './singleKeys'

/**
 * How somebody arranged their pinned tools: folders, short names for the
 * search, and the number keys. The pins themselves are in usePins.ts.
 */

/** A named group of pinned tools. A tool is in one folder at most. */
export type PinFolder = { id: string; name: string; tools: string[] }
/** Tool id to the short name given to it. */
export type Nicknames = Record<string, string>

export const FOLDERS_KEY = 'pin-folders'
export const NICKNAMES_KEY = 'tool-nicknames'
export const NAME_LENGTH = 40
export const NICKNAME_LENGTH = 24
export const MOST_FOLDERS = 20

const movedId = (id: string) => MOVED_IDS[id] ?? id

/** One saved value, shared by everything on the page that shows it and by other tabs. */
function store<T>(key: string, empty: T, tidy: (value: unknown) => T) {
  let value = empty
  let watching = false
  const listeners = new Set<() => void>()
  const put = (next: T) => {
    value = next
    for (const listener of listeners) listener()
  }
  const subscribe = (listener: () => void) => {
    listeners.add(listener)
    if (!watching) {
      watching = true
      watchPref<unknown>(
        key,
        empty,
        (saved) => put(tidy(saved)),
        () => undefined,
      )
    }
    return () => {
      listeners.delete(listener)
    }
  }
  const read = () => value
  return {
    use: () => useSyncExternalStore(subscribe, read, () => empty),
    save: async (next: T) => {
      put(next)
      await setPref(key, next)
    },
    load: async () => tidy(await getPref<unknown>(key, empty)),
  }
}

/** Letters, marks and spaces on one line, not longer than there is room for. */
export function tidyName(name: string, longest = NAME_LENGTH): string {
  const line = name
    // Signs that turn the writing direction around could make a shared name read as something else.
    .replace(/[\p{Cc}\p{Zl}\p{Zp}\u202a-\u202e\u2066-\u2069]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return [...line].slice(0, longest).join('').trim()
}

export function tidyFolders(saved: unknown): PinFolder[] {
  if (!Array.isArray(saved)) return []
  const taken = new Set<string>()
  const ids = new Set<string>()
  const list: PinFolder[] = []
  for (const entry of saved as Partial<PinFolder>[]) {
    if (typeof entry?.id !== 'string' || typeof entry.name !== 'string' || !Array.isArray(entry.tools)) continue
    const name = tidyName(entry.name)
    if (!name || ids.has(entry.id)) continue
    ids.add(entry.id)
    const tools = [...new Set(entry.tools.filter((id) => typeof id === 'string').map(movedId))].filter(
      (id) => !taken.has(id),
    )
    for (const id of tools) taken.add(id)
    list.push({ id: entry.id, name, tools })
  }
  return list
}

export function tidyNicknames(saved: unknown): Nicknames {
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return {}
  return Object.fromEntries(
    Object.entries(saved)
      .filter((entry): entry is [string, string] => typeof entry[1] === 'string')
      .map(([id, name]) => [movedId(id), tidyName(name, NICKNAME_LENGTH)] as const)
      .filter(([, name]) => name),
  )
}

const folders = store<PinFolder[]>(FOLDERS_KEY, [], tidyFolders)
const nicknames = store<Nicknames>(NICKNAMES_KEY, {}, tidyNicknames)

export const useFolders = folders.use
export const saveFolders = folders.save
export const useNicknames = nicknames.use
export const saveNicknames = nicknames.save

export type Arranged = {
  /** Pinned, but in no folder. */
  loose: string[]
  folders: PinFolder[]
  /** All of them as they are shown, which is also the order of the number keys. */
  order: string[]
}

/** Sorts the pins into their folders. A folder keeps the place of a tool that is not pinned just now. */
export function arrange(pins: string[], list: PinFolder[]): Arranged {
  const pinned = new Set(pins)
  const shown = list.map((folder) => ({ ...folder, tools: folder.tools.filter((id) => pinned.has(id)) }))
  const filed = new Set(shown.flatMap((folder) => folder.tools))
  const loose = pins.filter((id) => !filed.has(id))
  return { loose, folders: shown, order: [...loose, ...shown.flatMap((folder) => folder.tools)] }
}

/** Puts a pinned tool at a place in a folder, or among the loose ones when `folder` is null. */
export function place(now: Arranged, id: string, folder: string | null, index: number): Arranged {
  const put = (list: string[]) => {
    const rest = list.filter((other) => other !== id)
    rest.splice(Math.max(0, Math.min(index, rest.length)), 0, id)
    return rest
  }
  const drop = (list: string[]) => list.filter((other) => other !== id)
  const loose = folder === null ? put(now.loose) : drop(now.loose)
  const next = now.folders.map((one) => ({ ...one, tools: one.id === folder ? put(one.tools) : drop(one.tools) }))
  return { loose, folders: next, order: [...loose, ...next.flatMap((one) => one.tools)] }
}

/* ---------- Short names ---------- */

const plain = (name: string) => fold(name).replace(/\s+/g, ' ').trim()

/** The tool that already has this short name, if another one does. */
export function nicknameTaken(names: Nicknames, name: string, own: string): string | null {
  const wanted = plain(name)
  return Object.keys(names).find((id) => id !== own && plain(names[id]) === wanted) ?? null
}

export type Nicknamed = {
  /** The tool called exactly this. */
  exact?: string
  /** Tools whose short name begins like this. */
  starts: string[]
}

export function findNickname(names: Nicknames, query: string): Nicknamed {
  const typed = plain(query)
  if (!typed) return { starts: [] }
  const ids = Object.keys(names)
  return {
    exact: ids.find((id) => plain(names[id]) === typed),
    starts:
      typed.length < 2 ? [] : ids.filter((id) => plain(names[id]).startsWith(typed) && plain(names[id]) !== typed),
  }
}

/* ---------- Number keys ---------- */

const KEYS_KEY = 'bitkit-number-keys'
const keyListeners = new Set<() => void>()

export function numberKeysOn(): boolean {
  try {
    return localStorage.getItem(KEYS_KEY) !== 'off' && singleKeysOn()
  } catch {
    return true
  }
}

export function setNumberKeysOn(on: boolean): void {
  try {
    if (on) localStorage.removeItem(KEYS_KEY)
    else localStorage.setItem(KEYS_KEY, 'off')
  } catch {
    /* private mode */
  }
  for (const listener of keyListeners) listener()
}

export function useNumberKeys(): boolean {
  const single = useSingleKeys()
  const numbers = useSyncExternalStore(
    (listener) => {
      keyListeners.add(listener)
      return () => keyListeners.delete(listener)
    },
    numberKeysOn,
    () => true,
  )
  return single && numbers
}

/** The pinned tool behind a number key, 1 for the first. */
export async function pinAt(number: number): Promise<string | undefined> {
  const saved = await getPref<string[]>('favorites', [])
  const pins = [...new Set((Array.isArray(saved) ? saved : []).map(movedId))]
  return arrange(pins, await folders.load()).order[number - 1]
}

/* ---------- A list to share ---------- */

/** What a shared link holds: a name and the ids of the tools. Nothing else about the sender. */
export type SharedSet = { name: string; tools: string[] }

export const MOST_SHARED = 60
const MARK = 'set='

/** The part after the # in a shared link. A browser never sends that part to a server. */
export function writeSet({ name, tools }: SharedSet): string {
  // Not encoded by encodeURIComponent, and would end the name or upset a link in a message.
  const safe = encodeURIComponent(tidyName(name)).replace(
    /[~.!'()*]/g,
    (sign) => `%${sign.charCodeAt(0).toString(16).toUpperCase()}`,
  )
  return `#${MARK}${safe}~${tools.slice(0, MOST_SHARED).join('.')}`
}

/** Reads a shared link. Null when there is no list in it. Tools are not checked here. */
export function readSet(hash: string): SharedSet | null {
  const text = hash.replace(/^#/, '')
  if (!text.startsWith(MARK)) return null
  // A messenger may encode the ~ as well.
  const cut = text.slice(MARK.length).replace(/%7e/gi, '~')
  const at = cut.lastIndexOf('~')
  if (at < 0) return null
  let name = ''
  try {
    name = tidyName(decodeURIComponent(cut.slice(0, at)))
  } catch {
    /* a link cut in half; the tools may still be whole */
  }
  const ids = cut
    .slice(at + 1)
    // Some apps add their own "&utm=…" to the end of a link.
    .replace(/[?&#].*$/s, '')
    .split('.')
    .map((id) => id.toLowerCase())
    .filter((id) => /^[a-z0-9-]{1,40}$/.test(id))
    .map(movedId)
  const tools = [...new Set(ids)].slice(0, MOST_SHARED)
  return tools.length ? { name, tools } : null
}
