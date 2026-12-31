import { defaultCounters, emptyProfile } from './bizDocs'
import { isSavedRate } from './exchange'
import { GAME_PREFIX, mergeGameValue, rightGameShape } from './gameMerge'
import { DEFAULT_PREFS as DEFAULT_CLOCK } from './liveClock'
import { STARTERS } from './playground'
import { DEFAULT_APPEARANCE, DEFAULT_PAIR } from './theme'
import { isLocked, TOTP_KEY } from './totpLock'

/**
 * How one saved value from a backup joins the value already on this device.
 *
 * The rule everywhere: nothing on the device is lost, and nothing from the
 * backup is left out without saying so. A tool that saves a list or a table
 * under a new key should add a rule here; without one, a list of objects with
 * ids or a list of words still merges item by item, and anything else keeps
 * the device's version and is reported as left out.
 */

export type MergeOutcome =
  /** New here, brought in from the backup. */
  | 'added'
  /** On both sides; the backup's was newer or better, so it is used now. */
  | 'updated'
  /** On both sides and nothing needed to change. */
  | 'same'
  /** On both sides and different; this device's version stays. */
  | 'kept'
  /** Left out because the list on this device is full. */
  | 'full'
  /** Damaged in the backup file, so left out. */
  | 'unreadable'

export type MergeLine = {
  /** The stored key, e.g. 'totp-accounts'. */
  key: string
  outcome: MergeOutcome
  count: number
  /** Names of the items, where the items have names. */
  names: string[]
}

/** Which version to use when both sides have the same thing and neither is known to be newer. */
export type Prefer = 'device' | 'backup'

export type MergedValue = { value: unknown; changed: boolean; lines: MergeLine[] }

type Obj = Record<string, unknown>

const isObject = (value: unknown): value is Obj => Boolean(value) && typeof value === 'object' && !Array.isArray(value)

const field = (value: unknown, key: string): unknown =>
  isObject(value) && Object.hasOwn(value, key) ? value[key] : undefined
const text = (value: unknown): string => (typeof value === 'string' ? value : '')
const num = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) ? value : 0)

/** Never saved, or saved and then emptied: nothing here for the backup to clash with. */
function isBlank(value: unknown): boolean {
  if (value == null) return true
  if (typeof value === 'string') return !value.trim()
  if (Array.isArray(value)) return value.length === 0
  return isObject(value) && Object.keys(value).length === 0
}

/** Same content, whatever order the fields were written in. */
export function sameContent(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v, i) => sameContent(v, b[i]))
  if (!isObject(a) || !isObject(b)) return false
  // A backup is JSON, which drops fields that are undefined.
  const keys = (value: Obj) => Object.keys(value).filter((key) => value[key] !== undefined)
  const left = keys(a)
  return left.length === keys(b).length && left.every((key) => sameContent(a[key], b[key]))
}

function without(value: unknown, ...fields: string[]): Obj {
  return Object.fromEntries(Object.entries(value as Obj).filter(([key]) => !fields.includes(key)))
}

class Tally {
  private readonly key: string
  private readonly found = new Map<MergeOutcome, { count: number; names: string[] }>()

  constructor(key: string) {
    this.key = key
  }

  add(outcome: MergeOutcome, name = ''): void {
    const entry = this.found.get(outcome) ?? { count: 0, names: [] }
    entry.count += 1
    if (name) entry.names.push(name)
    this.found.set(outcome, entry)
  }

  lines(): MergeLine[] {
    return [...this.found].map(([outcome, entry]) => ({ key: this.key, outcome, ...entry }))
  }
}

/* ---------- Lists ---------- */

type ListRule = {
  /** False for an entry the tool could not use. */
  valid: (item: unknown) => boolean
  /** Two entries with the same identity are the same thing. */
  identity: (item: unknown) => string
  name?: (item: unknown) => string
  /** Whether two versions of the same thing agree. Defaults to having the same content. */
  same?: (mine: unknown, theirs: unknown) => boolean
  /** Used when the versions agree but something still has to be carried over, such as a run count. */
  combine?: (mine: unknown, theirs: unknown) => unknown
  /** When the entry was saved. Leave out when the entries carry no date. */
  savedAt?: (item: unknown) => number
  limit?: number
  newestFirst?: boolean
}

function mergeList(key: string, mine: unknown, theirs: unknown[], rule: ListRule, prefer: Prefer): MergedValue {
  const tally = new Tally(key)
  const name = (item: unknown) => rule.name?.(item) ?? ''
  const same = rule.same ?? sameContent
  const { savedAt } = rule
  const newestFirst = (a: unknown, b: unknown) => (savedAt ? savedAt(b) - savedAt(a) : 0)
  const usable = theirs.filter((item) => {
    const ok = rule.valid(item)
    if (!ok) tally.add('unreadable')
    return ok
  })

  // Stored in a shape this version does not know, so it must not be touched.
  if (!isBlank(mine) && !Array.isArray(mine)) {
    for (const item of usable) tally.add('kept', name(item))
    return { value: mine, changed: false, lines: tally.lines() }
  }

  const list: unknown[] = Array.isArray(mine) ? [...mine] : []
  const at = new Map<string, number>()
  list.forEach((item, index) => {
    if (rule.valid(item) && !at.has(rule.identity(item))) at.set(rule.identity(item), index)
  })
  const ids = new Set(list.map((item) => field(item, 'id')))
  const arrived: unknown[] = []
  let changed = false

  // Newest first, so a list with little room left takes the most recent ones.
  for (const item of usable.sort(newestFirst)) {
    const index = at.get(rule.identity(item))
    if (index !== undefined) {
      const current = list[index]
      if (same(current, item)) {
        const combined = rule.combine?.(current, item) ?? current
        if (!sameContent(combined, current)) {
          list[index] = combined
          changed = true
        }
        tally.add('same', name(item))
      } else if (prefer === 'backup' || (savedAt && savedAt(item) > savedAt(current))) {
        // The id stays, because other saved things may point at it.
        list[index] = isObject(item) && field(current, 'id') ? { ...item, id: field(current, 'id') } : item
        changed = true
        tally.add('updated', name(item))
      } else {
        tally.add('kept', name(item))
      }
      continue
    }
    if (arrived.some((other) => sameContent(other, item))) continue
    if (rule.limit && list.length + arrived.length >= rule.limit) {
      tally.add('full', name(item))
      continue
    }
    // Two entries sharing an id would be edited and deleted together.
    const clash = isObject(item) && item.id !== undefined && ids.has(item.id)
    const placed = clash ? { ...item, id: crypto.randomUUID() } : item
    ids.add(field(placed, 'id'))
    arrived.push(placed)
    changed = true
    tally.add('added', name(item))
  }

  const value = [...list, ...arrived]
  if (rule.newestFirst) value.sort(newestFirst)
  return { value: changed ? value : mine, changed, lines: tally.lines() }
}

const WORDS: ListRule = {
  valid: (item) => typeof item === 'string' && item !== '',
  identity: text,
  name: text,
}

const BY_ID: ListRule = {
  valid: (item) => text(field(item, 'id')) !== '',
  identity: (item) => text(field(item, 'id')),
  name: (item) => text(field(item, 'name')) || text(field(item, 'label')) || text(field(item, 'title')),
}

const LISTS: Record<string, ListRule> = {
  favorites: WORDS,
  'pin-folders': {
    valid: (item) => BY_ID.valid(item) && text(field(item, 'name')) !== '' && Array.isArray(field(item, 'tools')),
    // A folder called Work on both devices is one folder.
    identity: (item) => text(field(item, 'name')).trim().toLowerCase(),
    name: (item) => text(field(item, 'name')),
    same: () => true,
    combine: (mine, theirs) => ({
      ...(mine as Obj),
      tools: [...new Set([...(field(mine, 'tools') as unknown[]), ...(field(theirs, 'tools') as unknown[])])],
    }),
    limit: 20,
  },
  recents: { ...WORDS, limit: 8 },
  'read-aloud-places': {
    valid: (item) => BY_ID.valid(item) && typeof field(item, 'part') === 'number',
    identity: BY_ID.identity,
    savedAt: (item) => num(field(item, 'saved')),
    newestFirst: true,
    limit: 30,
  },
  pipelines: {
    ...BY_ID,
    valid: (item) => BY_ID.valid(item) && Array.isArray(field(item, 'steps')),
    // Running a pipeline does not make it a different pipeline.
    same: (mine, theirs) => sameContent(without(mine, 'runs'), without(theirs, 'runs')),
    combine: (mine, theirs) => ({
      ...(mine as Obj),
      runs: Math.max(num(field(mine, 'runs')), num(field(theirs, 'runs'))),
    }),
  },
  'totp-accounts': {
    valid: (item) => text(field(item, 'secret')).trim() !== '',
    // The key is what makes the codes. Names are typed by hand and differ between devices.
    identity: (item) =>
      text(field(item, 'secret'))
        .toUpperCase()
        .replace(/[\s=-]/g, ''),
    same: (mine, theirs) =>
      sameContent(without(mine, 'id', 'label', 'secret'), without(theirs, 'id', 'label', 'secret')),
    name: (item) => text(field(item, 'label')),
  },
  'todo-list': {
    ...BY_ID,
    valid: (item) => BY_ID.valid(item) && text(field(item, 'text')).trim() !== '',
    name: (item) => text(field(item, 'text')),
    savedAt: (item) => num(field(item, 'at')),
  },
  'kanban-boards': {
    ...BY_ID,
    valid: (item) => BY_ID.valid(item) && Array.isArray(field(item, 'columns')),
    savedAt: (item) => num(field(item, 'updatedAt')),
  },
  habits: {
    ...BY_ID,
    valid: (item) => BY_ID.valid(item) && Array.isArray(field(item, 'days')),
    // The days from both are added up. The name and the goal on this device stay.
    same: () => true,
    combine: (mine, theirs) => ({
      ...(mine as Obj),
      days: [...new Set([...(field(mine, 'days') as unknown[]), ...(field(theirs, 'days') as unknown[])])].sort(),
    }),
  },
  'calc-history': {
    valid: (item) => text(field(item, 'expr')) !== '' && typeof field(item, 'result') === 'number',
    identity: (item) => text(field(item, 'expr')),
    // The calculator itself keeps one line per sum, the latest.
    same: () => true,
    combine: (mine, theirs) => (num(field(theirs, 'at')) > num(field(mine, 'at')) ? theirs : mine),
    savedAt: (item) => num(field(item, 'at')),
    newestFirst: true,
    limit: 60,
  },
}

const PRESETS: ListRule = {
  valid: (item) => text(field(item, 'name')) !== '' && isObject(field(item, 'value')),
  // Saving a preset under a name that exists replaces it, so the name is the identity.
  identity: (item) => text(field(item, 'name')),
  same: (mine, theirs) => sameContent(field(mine, 'value'), field(theirs, 'value')),
  savedAt: (item) => num(field(item, 'savedAt')),
  name: (item) => text(field(item, 'name')),
  newestFirst: true,
  limit: 12,
}

function listRule(key: string, theirs: unknown): ListRule | null {
  if (Object.hasOwn(LISTS, key)) return LISTS[key]
  if (key.startsWith('named-presets:')) return PRESETS
  if (!Array.isArray(theirs) || !theirs.length) return null
  if (theirs.every(BY_ID.valid)) return BY_ID
  return theirs.every(WORDS.valid) ? WORDS : null
}

/* ---------- Tables: one entry per tool, letter or document type ---------- */

type TableRule = {
  valid: (entry: unknown) => boolean
  /** Settles a clash when one answer is clearly right, or null when only the visitor can choose. */
  settle: (mine: unknown, theirs: unknown, name: string) => unknown
  /** True for an entry the tool made by itself, which has nothing worth bringing over. */
  untouched?: (entry: unknown, name: string) => boolean
  /** True when each entry is worth reporting on its own. */
  named?: boolean
}

const startingCounter = (entry: unknown, name: string) => sameContent(entry, field(defaultCounters(), name))

const larger = (mine: unknown, theirs: unknown, size: (entry: unknown) => number) =>
  size(theirs) > size(mine) ? theirs : mine

const TABLES: Record<string, TableRule> = {
  'tool-nicknames': { valid: (entry) => text(entry).trim() !== '', settle: () => null, named: true },
  'tool-usage': {
    valid: (entry) => typeof field(entry, 'count') === 'number' && typeof field(entry, 'last') === 'number',
    // The larger count, not the sum, so merging the same file twice changes nothing.
    settle: (mine, theirs) => ({
      count: Math.max(num(field(mine, 'count')), num(field(theirs, 'count'))),
      last: Math.max(num(field(mine, 'last')), num(field(theirs, 'last'))),
    }),
  },
  'typing-learn': {
    valid: (entry) => Array.isArray(field(entry, 'times')),
    settle: (mine, theirs) => larger(mine, theirs, (entry) => num(field(entry, 'hits')) + num(field(entry, 'misses'))),
  },
  'typing-best': {
    valid: (entry) => typeof field(entry, 'wpm') === 'number',
    settle: (mine, theirs) => larger(mine, theirs, (entry) => num(field(entry, 'wpm'))),
  },
  'bizdocs-drafts': {
    valid: (entry) => Array.isArray(field(entry, 'items')),
    settle: () => null,
    named: true,
  },
  'exchange-rates': {
    valid: isSavedRate,
    // The rate of the later day is the better one to go on with.
    settle: (mine, theirs) => (text(field(theirs, 'day')) > text(field(mine, 'day')) ? theirs : mine),
  },
  'bizdocs-counters': {
    valid: (entry) => typeof field(entry, 'prefix') === 'string' && typeof field(entry, 'next') === 'number',
    // The tool saves its starting numbers the first time it opens.
    untouched: startingCounter,
    settle: (mine, theirs, name) => {
      if (startingCounter(mine, name)) return theirs
      // The higher number, so no document number is ever given out twice.
      return field(mine, 'prefix') === field(theirs, 'prefix')
        ? larger(mine, theirs, (entry) => num(field(entry, 'next')))
        : null
    },
    named: true,
  },
}

function mergeTable(key: string, mine: unknown, theirs: Obj, rule: TableRule, prefer: Prefer): MergedValue {
  const tally = new Tally(key)
  if (!isBlank(mine) && !isObject(mine)) {
    tally.add('kept')
    return { value: mine, changed: false, lines: tally.lines() }
  }
  const table = new Map(Object.entries(isObject(mine) ? mine : {}))
  let changed = false
  for (const [name, entry] of Object.entries(theirs)) {
    if (!rule.valid(entry)) {
      tally.add('unreadable')
      continue
    }
    if (rule.untouched?.(entry, name)) continue
    const current = table.get(name)
    const settled =
      current == null || sameContent(current, entry)
        ? entry
        : (rule.settle(current, entry, name) ?? (prefer === 'backup' ? entry : null))
    if (settled === null) {
      tally.add('kept', name)
    } else if (sameContent(settled, current)) {
      tally.add('same', name)
    } else {
      table.set(name, settled)
      changed = true
      tally.add(current == null ? 'added' : 'updated', name)
    }
  }
  // Object.fromEntries defines plain fields, so an entry called __proto__ in a doctored file is harmless.
  const value = changed ? Object.fromEntries(table) : mine
  if (rule.named) return { value, changed, lines: tally.lines() }

  // "26 letters updated" tells nobody anything, so the whole table counts as one thing.
  const outcomes = tally.lines().map((line) => line.outcome)
  const lines: MergeLine[] = []
  if (outcomes.some((outcome) => outcome !== 'unreadable')) {
    const outcome = !changed ? 'same' : isBlank(mine) ? 'added' : 'updated'
    lines.push({ key, outcome, count: 1, names: [] })
  }
  if (outcomes.includes('unreadable')) lines.push({ key, outcome: 'unreadable', count: 1, names: [] })
  return { value, changed, lines }
}

/* ---------- Single values ---------- */

/** Values a tool writes just by being opened. They are not a choice, so the backup's replaces them. */
function isUntouched(key: string, value: unknown): boolean {
  if (key === 'bizdocs-profile') return sameContent(value, emptyProfile())
  if (key === 'timers-date-target') {
    return (
      isObject(value) && value.label === 'New Year' && value.time === '00:00' && /^\d{4}-01-01$/.test(text(value.date))
    )
  }
  return false
}

function mergeWhole(key: string, mine: unknown, theirs: unknown, prefer: Prefer): MergedValue {
  const line = (outcome: MergeOutcome): MergeLine[] => [{ key, outcome, count: 1, names: [] }]
  if (isUntouched(key, theirs)) return { value: mine, changed: false, lines: [] }
  if (sameContent(mine, theirs)) return { value: mine, changed: false, lines: line('same') }
  if (isBlank(mine)) return { value: theirs, changed: true, lines: line('added') }
  if (isUntouched(key, mine) || prefer === 'backup') return { value: theirs, changed: true, lines: line('updated') }
  return { value: mine, changed: false, lines: line('kept') }
}

/** Accounts under a passphrase cannot be joined one by one, so they come in as a whole or stay out. */
function mergeLockedAccounts(mine: unknown, theirs: unknown, prefer: Prefer): MergedValue | null {
  if (!isLocked(theirs)) return null
  const merged = mergeWhole(TOTP_KEY, mine, theirs, prefer)
  return { ...merged, lines: merged.lines.map((line) => ({ ...line, count: theirs.count })) }
}

/** False when a value has the wrong shape for a key the app reads as a list or a table. */
export function rightShape(key: string, value: unknown): boolean {
  if (key === TOTP_KEY && isLocked(value)) return true
  if (Object.hasOwn(LISTS, key) || key.startsWith('named-presets:')) return Array.isArray(value)
  return Object.hasOwn(TABLES, key) ? isObject(value) : true
}

/** Joins one saved setting from a backup with the one on this device (undefined when there is none). */
export function mergePref(key: string, mine: unknown, theirs: unknown, prefer: Prefer = 'device'): MergedValue {
  // Settings that were reset are stored as empty, so the backup has nothing to add.
  if (isBlank(theirs)) return { value: mine, changed: false, lines: [] }
  if (!rightShape(key, theirs)) {
    return { value: mine, changed: false, lines: [{ key, outcome: 'unreadable', count: 1, names: [] }] }
  }
  const locked = key === TOTP_KEY ? mergeLockedAccounts(mine, theirs, prefer) : null
  if (locked) return locked
  const list = listRule(key, theirs)
  if (list) return mergeList(key, mine, theirs as unknown[], list, prefer)
  if (Object.hasOwn(TABLES, key)) return mergeTable(key, mine, theirs as Obj, TABLES[key], prefer)
  return mergeWhole(key, mine, theirs, prefer)
}

/** What each localStorage value is before anyone chooses. The app writes these on its first visit. */
function firstVisitValue(key: string): unknown {
  if (key === 'bitkit-theme') return 'system'
  if (key === 'bitkit-theme-pair') return DEFAULT_PAIR
  if (key === 'bitkit-appearance') return DEFAULT_APPEARANCE
  if (key === 'bitkit-language') return navigator.language?.toLowerCase().startsWith('hi') ? 'hi' : 'en'
  if (key === 'bitkit-sidebar') return 'shown'
  if (key === 'bitkit-live-clock') return DEFAULT_CLOCK
  return undefined
}

/** The playground saves its first example as soon as it opens, with or without a change by the visitor. */
function isStarterCode(value: unknown): boolean {
  return (
    isObject(value) &&
    STARTERS.some(({ code }) => sameContent(code, { html: value.html, css: value.css, js: value.js }))
  )
}

const PLAYGROUND = 'bitkit.playground.v1'

/** False when a localStorage value from a file could not be used by the tool that reads it. */
export function rightLocalShape(key: string, raw: string): boolean {
  if (!key.startsWith(GAME_PREFIX) && key !== PLAYGROUND) return true
  const value = readStored(raw)
  if (key === PLAYGROUND) return ['html', 'css', 'js'].every((part) => typeof field(value, part) === 'string')
  return rightGameShape(key, value)
}

function readStored(raw: string): unknown {
  try {
    return JSON.parse(raw)
  } catch {
    return raw
  }
}

/** The same decision for a localStorage value: a choice made on this device stays, a starting value does not. */
export function mergeLocal(
  key: string,
  mine: string | null,
  theirs: string,
  prefer: Prefer = 'device',
): { value: string; changed: boolean; lines: MergeLine[] } {
  const line = (outcome: MergeOutcome): MergeLine[] => [{ key, outcome, count: 1, names: [] }]
  if (mine === null) return { value: theirs, changed: true, lines: line('added') }
  const current = readStored(mine)
  const incoming = readStored(theirs)
  const same = sameContent(current, incoming)
  if (key.startsWith(GAME_PREFIX)) {
    const merged = mergeGameValue(key, current, incoming)
    if (same || sameContent(merged, current)) return { value: mine, changed: false, lines: line('same') }
    return { value: JSON.stringify(merged), changed: true, lines: line('updated') }
  }
  if (key === PLAYGROUND && !same && isStarterCode(incoming)) return { value: mine, changed: false, lines: [] }
  if (key === PLAYGROUND && !same && isStarterCode(current))
    return { value: theirs, changed: true, lines: line('updated') }
  const start = firstVisitValue(key)
  // Nobody chose it on the other device, so there is nothing to bring or to report.
  // A different language is worth a mention: that is the one the other device was used in.
  if (sameContent(incoming, start) && (same || key !== 'bitkit-language')) {
    return { value: mine, changed: false, lines: [] }
  }
  if (same) return { value: mine, changed: false, lines: line('same') }
  if (prefer === 'backup' || sameContent(current, start)) {
    return { value: theirs, changed: true, lines: line('updated') }
  }
  return { value: mine, changed: false, lines: line('kept') }
}
