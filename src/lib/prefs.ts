import { useCallback, useEffect, useRef, useState } from 'react'
import { getPref, setPref, updatePref } from './db'
import { jobForPath } from './jobPages'
import { splitLanguage } from './localePath'

/**
 * Per-tool settings that survive a reload, plus the local usage counters that
 * let Home float your real workflow to the top. Everything stays in IndexedDB
 * on this device; none of it is sent anywhere.
 */

const SETTINGS_PREFIX = 'tool-settings:'
const USAGE_KEY = 'tool-usage'
const RECENTS_KEY = 'recents'
const RECENTS_KEPT = 8
/** In localStorage, so a tool page knows at once whether it may be remembered. */
const HISTORY_KEY = 'bitkit-history'
const SEEN_KEY = 'bitkit-seen-tools'

export type Usage = Record<string, { count: number; last: number }>

/** False once the visitor has asked BitKit not to remember which tools they open. */
export function historyOn(): boolean {
  try {
    return localStorage.getItem(HISTORY_KEY) !== 'off'
  } catch {
    return true
  }
}

export function setHistoryOn(on: boolean): void {
  try {
    if (on) localStorage.removeItem(HISTORY_KEY)
    else localStorage.setItem(HISTORY_KEY, 'off')
  } catch {
    /* private mode */
  }
}

/** Notes that a tool was opened: the recent list on Home and in search, and the counts that sort Home. */
export async function recordVisit(toolId: string): Promise<void> {
  if (!historyOn()) return
  await updatePref<string[]>(RECENTS_KEY, [], (ids) =>
    [toolId, ...ids.filter((id) => id !== toolId)].slice(0, RECENTS_KEPT),
  )
  await updatePref<Usage>(USAGE_KEY, {}, (usage) => {
    const entry = usage[toolId] ?? { count: 0, last: 0 }
    return { ...usage, [toolId]: { count: entry.count + 1, last: Date.now() } }
  })
}

export async function readRecents(): Promise<string[]> {
  return getPref<string[]>(RECENTS_KEY, [])
}

/** Forgets which tools were opened. Returns a function that brings it all back. */
export async function clearHistory(): Promise<() => Promise<void>> {
  const [recents, usage] = await Promise.all([readRecents(), readUsage()])
  let seen: string | null = null
  try {
    seen = localStorage.getItem(SEEN_KEY)
    localStorage.removeItem(SEEN_KEY)
  } catch {
    /* private mode */
  }
  await Promise.all([setPref(RECENTS_KEY, []), setPref(USAGE_KEY, {})])
  return async () => {
    if (seen !== null) localStorage.setItem(SEEN_KEY, seen)
    await Promise.all([setPref(RECENTS_KEY, recents), setPref(USAGE_KEY, usage)])
  }
}

export async function readUsage(): Promise<Usage> {
  return getPref<Usage>(USAGE_KEY, {})
}

/**
 * Ranks by a decayed count so a tool used heavily last month does not outrank
 * one you reach for every day now. Half-life is two weeks.
 */
export function usageScore(entry: { count: number; last: number } | undefined, now = Date.now()): number {
  if (!entry) return 0
  const ageDays = (now - entry.last) / 86_400_000
  return entry.count * 0.5 ** (ageDays / 14)
}

export function sortByUsage<T extends { id: string }>(items: T[], usage: Usage): T[] {
  const now = Date.now()
  return [...items].sort((a, b) => usageScore(usage[b.id], now) - usageScore(usage[a.id], now))
}

// --- per-tool settings ---

export async function readSettings<T>(toolId: string, fallback: T): Promise<T> {
  const stored = await getPref<Partial<T> | null>(`${SETTINGS_PREFIX}${toolId}`, null)
  return stored ? { ...fallback, ...stored } : fallback
}

export async function writeSettings<T>(toolId: string, value: T): Promise<void> {
  await setPref(`${SETTINGS_PREFIX}${toolId}`, value)
}

export async function clearSettings(toolId: string): Promise<void> {
  await setPref(`${SETTINGS_PREFIX}${toolId}`, null)
}

/**
 * What a setting may be, beyond having the type of its default: the values to
 * choose from, the smallest and largest number, or a test of its own.
 */
export type SettingRules<T> = {
  [K in keyof T]?: readonly T[K][] | { min: number; max: number } | ((value: T[K]) => boolean)
}

/** Every choice of a union type, checked by the compiler: `oneOf<View>({ split: 1, write: 1 })`. */
export function oneOf<K extends string>(all: Record<K, 1>): K[] {
  return Object.keys(all) as K[]
}

export const isColour = (value: unknown): boolean => /^#[0-9a-f]{6}$/i.test(String(value))

function sameType(value: unknown, sample: unknown): boolean {
  // A setting that starts empty says nothing about its type, so it needs a rule.
  if (sample === null || sample === undefined) return true
  if (Array.isArray(sample)) return Array.isArray(value) && value.every((item) => sameType(item, sample[0]))
  if (value === null || typeof value !== typeof sample) return false
  if (typeof value === 'number') return Number.isFinite(value)
  if (typeof sample !== 'object') return true
  if (Array.isArray(value)) return false
  return Object.entries(sample).every(([key, part]) => sameType((value as Record<string, unknown>)[key], part))
}

/**
 * Keeps only the settings a tool can use. A link can be typed by anyone and a
 * saved value can come from an older version, so anything else falls back to
 * the default instead of breaking the page.
 */
export function usableSettings<T extends Record<string, unknown>>(
  value: unknown,
  defaults: T,
  rules: SettingRules<T> = {},
): Partial<T> {
  const usable: Partial<T> = {}
  if (!value || typeof value !== 'object') return usable
  for (const key of Object.keys(defaults) as (keyof T & string)[]) {
    if (!Object.hasOwn(value, key)) continue
    const entry = (value as T)[key]
    if (entry === undefined || !sameType(entry, defaults[key])) continue
    const rule = rules[key]
    if (Array.isArray(rule) && !rule.includes(entry)) continue
    if (typeof rule === 'function' && !rule(entry)) continue
    if (rule && 'min' in rule && !((entry as number) >= rule.min && (entry as number) <= rule.max)) continue
    usable[key] = entry
  }
  return usable
}

/**
 * Tool settings that persist and can be seeded from a shared URL, or by a page
 * for one job such as /heic-to-jpg. What such a page chose is for that visit
 * only: it is not saved as the visitor's own setting.
 *
 * Give `rules` for every setting with a fixed list of choices or a range, so a
 * damaged link cannot put the tool in a state it does not know.
 *
 * `preview` shows settings that came with a link, without saving them as the
 * visitor's own.
 *
 * Returns `ready` so a tool can avoid flashing defaults before the stored
 * values arrive — reading IndexedDB is asynchronous.
 */
export function useToolSettings<T extends Record<string, unknown>>(
  toolId: string,
  defaults: T,
  rules?: SettingRules<T>,
): {
  settings: T
  update: (patch: Partial<T>) => void
  preview: (patch: Partial<T>) => void
  reset: () => void
  ready: boolean
} {
  const [settings, setSettings] = useState<T>(defaults)
  const [ready, setReady] = useState(false)
  const defaultsRef = useRef(defaults)
  const rulesRef = useRef(rules)
  const saved = useRef(defaults)
  /** Changes made before the saved settings arrived. Null once they have. */
  const early = useRef<Partial<T> | null>({})
  const previewed = useRef<Partial<T>>({})

  useEffect(() => {
    let live = true
    void (async () => {
      // A shared link wins over stored settings for this visit.
      const check = (value: unknown) => usableSettings(value, defaultsRef.current, rulesRef.current)
      const fromUrl = check(readSettingsFromHash())
      const kept = check(await getPref<unknown>(`${SETTINGS_PREFIX}${toolId}`, null).catch(() => null))
      if (!live) return
      const changed = early.current ?? {}
      early.current = null
      const stored: T = { ...defaultsRef.current, ...kept, ...changed }
      if (Object.keys(changed).length) void writeSettings(toolId, stored)
      const job = jobForPath(splitLanguage(window.location.pathname).path)
      const fromJob = job?.toolId === toolId ? (job.preset as Partial<T> | undefined) : undefined
      saved.current = stored
      setSettings({ ...stored, ...fromJob, ...fromUrl, ...previewed.current, ...changed })
      setReady(true)
    })()
    return () => {
      live = false
    }
  }, [toolId])

  const update = useCallback(
    (patch: Partial<T>) => {
      setSettings((current) => ({ ...current, ...patch }))
      if (early.current) {
        early.current = { ...early.current, ...patch }
        return
      }
      saved.current = { ...saved.current, ...patch }
      void writeSettings(toolId, saved.current)
    },
    [toolId],
  )

  const preview = useCallback((patch: Partial<T>) => {
    const usable = usableSettings(patch, defaultsRef.current, rulesRef.current)
    previewed.current = { ...previewed.current, ...usable }
    setSettings((current) => ({ ...current, ...usable }))
  }, [])

  const reset = useCallback(() => {
    if (early.current) early.current = { ...defaultsRef.current }
    setSettings(defaultsRef.current)
    saved.current = defaultsRef.current
    void clearSettings(toolId)
  }, [toolId])

  return { settings, update, preview, reset, ready }
}

// --- shareable settings in the URL hash ---

const HASH_PREFIX = '#s='

/**
 * Encodes settings into the URL hash so a configuration can be shared.
 *
 * Only plain values go in — never file contents, never anything read from a
 * dropped file. The hash is not sent to a server by the browser, but a shared
 * link is still visible to whoever receives it, so this stays deliberately
 * limited to tool options.
 */
export function encodeSettingsToHash(settings: Record<string, unknown>): string {
  const safe: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(settings)) {
    const kind = typeof value
    if (kind === 'string' || kind === 'number' || kind === 'boolean') safe[key] = value
    else if (Array.isArray(value) && value.every((v) => ['string', 'number', 'boolean'].includes(typeof v))) {
      safe[key] = value
    }
  }
  const json = JSON.stringify(safe)
  // encodeURIComponent first so btoa never sees a non-Latin-1 character.
  return HASH_PREFIX + btoa(encodeURIComponent(json))
}

export function readSettingsFromHash<T>(hash = window.location.hash): Partial<T> | null {
  if (!hash.startsWith(HASH_PREFIX)) return null
  try {
    const json = decodeURIComponent(atob(hash.slice(HASH_PREFIX.length)))
    const parsed = JSON.parse(json) as unknown
    return parsed && typeof parsed === 'object' ? (parsed as Partial<T>) : null
  } catch {
    return null
  }
}

export function shareableUrl(settings: Record<string, unknown>, base = window.location.href): string {
  const url = new URL(base)
  url.hash = ''
  return url.toString().replace(/#$/, '') + encodeSettingsToHash(settings)
}
