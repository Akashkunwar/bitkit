import {
  mergeLocal,
  mergePref,
  rightLocalShape,
  rightShape,
  sameContent,
  type MergeLine,
  type Prefer,
} from './backupMerge'
import { db, readNote, type Note } from './db'
import {
  clearEngineFiles,
  clearSharedFiles,
  clearWebStorage,
  DEVICE_PREF,
  goesInBackup,
  isPrivate,
  PRIVATE_KEYS,
  readForBackup,
} from './deviceData'
import { decryptBytes, encryptBlob, MAGIC, type EncryptOptions } from './fileCrypt'
import { noteName } from './noteText'

/**
 * One file containing everything BitKit keeps on this device.
 *
 * IndexedDB is not durable storage — browsers evict it under pressure, and
 * "clear site data" wipes it without a prompt. Without an export there is no
 * way back, so this is closer to a safety requirement than a feature.
 */

export const BACKUP_VERSION = 2

export type Backup = {
  app: 'bitkit'
  version: number
  exportedAt: string
  notes: Note[]
  prefs: { key: string; value: unknown }[]
  /** Theme and other localStorage values BitKit owns. */
  local: Record<string, string>
  /** Set when `local` holds everything. Older files left out game scores and playground code. */
  allLocal?: boolean
  /** Private things that were on the device and are not in this file. */
  leftOut?: string[]
  /** Entries in the file's note list that could not be read. Set by `parseBackup`, never exported. */
  damagedNotes?: number
}

/** Which private things there are to leave out or bring along. */
export async function privateItems(): Promise<MergeLine[]> {
  const rows = await db.prefs.bulkGet(PRIVATE_KEYS)
  // Merged into nothing, a value that is empty or was never filled in reports nothing.
  return rows.flatMap((row) =>
    row && isPrivate(row.key, row.value) ? mergePref(row.key, undefined, row.value).lines : [],
  )
}

export async function createBackup({ withPrivate = false } = {}): Promise<Backup> {
  const [notes, rows, found] = await Promise.all([db.notes.toArray(), db.prefs.toArray(), privateItems()])
  const leftOut = withPrivate ? [] : [...new Set(found.map((line) => line.key))]
  return {
    app: 'bitkit',
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    notes,
    prefs: rows
      .filter(({ key, value }) => !key.startsWith(DEVICE_PREF) && (withPrivate || !isPrivate(key, value)))
      .map(({ key, value }) => ({ key, value })),
    local: readForBackup(),
    allLocal: true,
    ...(leftOut.length ? { leftOut } : {}),
  }
}

export function backupBlob(backup: Backup): Blob {
  return new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' })
}

export function backupFilename(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `bitkit-backup-${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}.json`
}

/** The same file with a password. Encrypt a file (src/tools/encryptfile) can open it too, and gives back the plain one. */
export async function lockedBackupBlob(backup: Backup, password: string, options?: EncryptOptions): Promise<Blob> {
  const bytes = await encryptBlob(backupBlob(backup), backupFilename(), password, options)
  return new Blob([bytes as BlobPart], { type: 'application/octet-stream' })
}

export function isLockedBackup(bytes: Uint8Array): boolean {
  return new TextDecoder().decode(bytes.subarray(0, MAGIC.length)) === MAGIC
}

/** Throws a FileCryptError of kind 'password' when the password is wrong. */
export async function openLockedBackup(bytes: Uint8Array, password: string): Promise<Backup> {
  const { data } = await decryptBytes(bytes, password)
  return parseBackup(new TextDecoder().decode(data))
}

export type BackupSummary = {
  notes: number
  prefs: number
  local: number
  exportedAt: string
  version: number
}

export function summarise(backup: Backup): BackupSummary {
  return {
    notes: backup.notes.length,
    prefs: backup.prefs.length,
    local: Object.keys(backup.local ?? {}).length,
    exportedAt: backup.exportedAt,
    version: backup.version,
  }
}

/** Validates and normalises an uploaded file before anything is written. */
export function parseBackup(json: string): Backup {
  let parsed: unknown
  try {
    parsed = JSON.parse(json)
  } catch {
    throw new Error('That file is not valid JSON.')
  }
  const value = parsed as Partial<Backup>
  if (!value || typeof value !== 'object') throw new Error('That file is not a BitKit backup.')
  if (value.app !== 'bitkit') throw new Error('That file was not exported by BitKit.')
  if (typeof value.version !== 'number' || value.version > BACKUP_VERSION) {
    throw new Error('That backup came from a newer version of BitKit. Update first, then import.')
  }

  // A note without a date must not count as newer than the one on this device.
  const undated = Date.parse(String(value.exportedAt)) || 0
  const listed = Array.isArray(value.notes) ? value.notes : []
  const notes = listed.map((entry) => readNote(entry, undated)).filter((note) => note !== null)
  const damagedNotes = listed.length - notes.length

  const prefs = Array.isArray(value.prefs)
    ? value.prefs
        .filter((row) => row && typeof row.key === 'string' && !row.key.startsWith(DEVICE_PREF))
        .map((row) => ({ key: row.key, value: row.value }))
    : []
  const leftOut = Array.isArray(value.leftOut) ? value.leftOut.filter((key) => PRIVATE_KEYS.includes(key)) : []

  const local: Record<string, string> = {}
  for (const [key, entry] of Object.entries(value.local ?? {})) {
    if (goesInBackup(key) && typeof entry === 'string') local[key] = entry
  }

  return {
    app: 'bitkit',
    version: value.version,
    exportedAt: String(value.exportedAt ?? ''),
    notes,
    prefs,
    local,
    ...(value.allLocal === true ? { allLocal: true } : {}),
    ...(leftOut.length ? { leftOut } : {}),
    ...(damagedNotes ? { damagedNotes } : {}),
  }
}

const asKept = (key: string, value: unknown): MergeLine[] =>
  mergePref(key, undefined, value).lines.map((line) => ({ ...line, outcome: 'kept' }))

export type RestoreMode = 'merge' | 'replace'

export type RestoreResult = {
  notesAdded: number
  notesUpdated: number
  /** Settings actually changed on this device, not the number in the file. */
  prefsWritten: number
  /** What happened to each kind of thing in the file, including what was left out. */
  lines: MergeLine[]
}

/** The key used in report lines for notes, which are not a setting. */
export const NOTES_LINE = 'notes'

/** Adds notes to the ones on this device. When a note is on both sides the newer one stays. */
export async function mergeNotes(notes: Note[]): Promise<MergeLine[]> {
  const found: Record<'added' | 'updated' | 'same' | 'kept', string[]> = { added: [], updated: [], same: [], kept: [] }
  await db.transaction('rw', db.notes, async () => {
    for (const note of notes) {
      const existing = await db.notes.get(note.id)
      const name = noteName(note)
      if (!existing) found.added.push(name)
      else if (sameContent({ ...existing, updatedAt: 0 }, { ...note, updatedAt: 0 })) found.same.push(name)
      else if (note.updatedAt > existing.updatedAt) found.updated.push(name)
      else found.kept.push(name)
      if (!existing || note.updatedAt > existing.updatedAt) await db.notes.put(note)
    }
  })
  return (['added', 'updated', 'same', 'kept'] as const)
    .filter((outcome) => found[outcome].length)
    .map((outcome) => ({ key: NOTES_LINE, outcome, count: found[outcome].length, names: found[outcome] }))
}

function readLocal(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function writeLocal(key: string, value: string | null): boolean {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
    return true
  } catch {
    // Private mode or full storage. The caller must not report it as saved.
    return false
  }
}

export async function restoreBackup(
  backup: Backup,
  mode: RestoreMode,
  prefer: Prefer = 'device',
): Promise<RestoreResult> {
  const lines: MergeLine[] = []
  let prefsWritten = 0
  if (backup.damagedNotes) {
    lines.push({ key: NOTES_LINE, outcome: 'unreadable', count: backup.damagedNotes, names: [] })
  }

  await db.transaction('rw', db.notes, db.prefs, async () => {
    if (mode === 'replace') {
      await db.notes.clear()
      // The file says it has no copy of these, so deleting them would lose them for good.
      const stay = new Set(backup.leftOut)
      const here = await db.prefs.bulkGet([...stay])
      await db.prefs.filter(({ key }) => !stay.has(key) && !key.startsWith(DEVICE_PREF)).delete()
      for (const row of here) if (row) lines.push(...asKept(row.key, row.value))
      if (backup.notes.length) {
        await db.notes.bulkPut(backup.notes)
        lines.push({ key: NOTES_LINE, outcome: 'added', count: backup.notes.length, names: [] })
      }
      for (const pref of backup.prefs) {
        // A tool that expects a list would crash on anything else.
        if (pref.value != null && !rightShape(pref.key, pref.value)) {
          lines.push({ key: pref.key, outcome: 'unreadable', count: 1, names: [] })
          continue
        }
        await db.prefs.put(pref)
        prefsWritten += 1
      }
      return
    }

    lines.push(...(await mergeNotes(backup.notes)))
    for (const pref of backup.prefs) {
      const existing = await db.prefs.get(pref.key)
      const merged = mergePref(pref.key, existing?.value, pref.value, prefer)
      lines.push(...merged.lines)
      if (!merged.changed) continue
      await db.prefs.put({ key: pref.key, value: merged.value })
      prefsWritten += 1
    }
  })

  if (mode === 'replace' && backup.allLocal) {
    // Scores and code from this device would otherwise stay behind among the restored ones.
    for (const key of Object.keys(readForBackup())) writeLocal(key, null)
  }
  for (const [key, value] of Object.entries(backup.local ?? {})) {
    if (!rightLocalShape(key, value)) {
      lines.push({ key, outcome: 'unreadable', count: 1, names: [] })
      continue
    }
    if (mode === 'replace') {
      if (writeLocal(key, value)) prefsWritten += 1
      continue
    }
    const merged = mergeLocal(key, readLocal(key), value, prefer)
    if (merged.changed) {
      if (!writeLocal(key, merged.value)) continue
      prefsWritten += 1
    }
    lines.push(...merged.lines)
  }

  const notes = (outcome: MergeLine['outcome']) =>
    lines.find((line) => line.key === NOTES_LINE && line.outcome === outcome)?.count ?? 0
  return { notesAdded: notes('added'), notesUpdated: notes('updated'), prefsWritten, lines }
}

/**
 * For something a merge left alone: swaps in the backup's version after all.
 * Returns a function that puts this device's version back, and throws if nothing
 * changed, so the page never claims a swap that did not happen.
 */
export async function takeFromBackup(backup: Backup, key: string): Promise<() => Promise<void>> {
  const pref = await db.prefs.get(key)
  const local = readLocal(key)
  const only: Backup = {
    ...backup,
    notes: [],
    prefs: backup.prefs.filter((row) => row.key === key),
    local: Object.fromEntries(Object.entries(backup.local ?? {}).filter(([name]) => name === key)),
  }
  const { prefsWritten } = await restoreBackup(only, 'merge', 'backup')
  if (!prefsWritten) throw new Error('Nothing in the backup could take its place.')
  return async () => {
    if (only.prefs.length) await (pref ? db.prefs.put(pref) : db.prefs.delete(key))
    if (Object.keys(only.local).length) writeLocal(key, local)
  }
}

/** Leaves only the app's own files, and the downloaded engines unless `engines` is set. */
export async function wipeEverything({ engines = false } = {}): Promise<void> {
  await db.transaction('rw', [db.notes, db.prefs, db.noteVersions, db.noteTrash], async () => {
    await db.notes.clear()
    await db.prefs.clear()
    await db.noteVersions.clear()
    await db.noteTrash.clear()
  })
  clearWebStorage()
  await (await import('./recentResults')).clearResults()
  await clearSharedFiles()
  if (engines) await clearEngineFiles()
}

/** Rough on-device footprint, when the browser will tell us. */
export async function storageEstimate(): Promise<{ usage: number; quota: number } | null> {
  if (!navigator.storage?.estimate) return null
  const estimate = await navigator.storage.estimate()
  return { usage: estimate.usage ?? 0, quota: estimate.quota ?? 0 }
}

/**
 * Asks the browser to exempt this origin from routine eviction. Chrome grants
 * it silently for installed or frequently used sites; Firefox prompts.
 */
export async function requestPersistence(): Promise<boolean> {
  if (!navigator.storage?.persist) return false
  return navigator.storage.persist()
}

export async function isPersisted(): Promise<boolean> {
  if (!navigator.storage?.persisted) return false
  return navigator.storage.persisted()
}
