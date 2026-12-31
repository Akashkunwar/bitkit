import Dexie, { liveQuery, type EntityTable } from 'dexie'

export type Note = {
  id: string
  title: string
  body: string
  pinned: boolean
  updatedAt: number
  /** Notes from before December 2026 have neither of these. */
  tags?: string[]
  createdAt?: number
}

/** What a note said before a change. */
export type NoteVersion = {
  id: string
  noteId: string
  title: string
  body: string
  /** When that text was written. */
  at: number
  /** When it was put aside. */
  savedAt: number
}

export type TrashedNote = Note & { deletedAt: number }

export type Prefs = {
  key: string
  value: unknown
}

class BitKitDB extends Dexie {
  notes!: EntityTable<Note, 'id'>
  prefs!: EntityTable<Prefs, 'key'>
  noteVersions!: EntityTable<NoteVersion, 'id'>
  noteTrash!: EntityTable<TrashedNote, 'id'>

  constructor() {
    // Storage name kept from the pre-rename build on purpose: changing it
    // would strand notes users have already saved in this browser.
    super('kit-local')
    this.version(1).stores({
      notes: 'id, updatedAt, pinned, title',
      prefs: 'key',
    })
    this.version(2).stores({
      noteVersions: 'id, noteId',
      noteTrash: 'id, deletedAt',
    })
  }
}

export const db = new BitKitDB()

export async function getPref<T>(key: string, fallback: T): Promise<T> {
  const row = await db.prefs.get(key)
  return (row?.value as T) ?? fallback
}

export async function setPref<T>(key: string, value: T): Promise<void> {
  await db.prefs.put({ key, value })
}

/**
 * Changes a stored value in one step. Use this instead of `setPref` for lists
 * and other values built from what is already there: a tab that has been open a
 * while holds an old copy, and writing that copy back would undo the work of
 * another tab.
 */
export async function updatePref<T>(key: string, fallback: T, change: (current: T) => T): Promise<T> {
  return db.transaction('rw', db.prefs, async () => {
    const value = change(await getPref(key, fallback))
    await db.prefs.put({ key, value })
    return value
  })
}

/** Calls back with a stored value now and whenever this tab or another one changes it. Returns a stop function. */
export function watchPref<T>(
  key: string,
  fallback: T,
  onValue: (value: T) => void,
  onError?: (error: unknown) => void,
): () => void {
  const watch = liveQuery(() => getPref(key, fallback)).subscribe({ next: onValue, error: onError })
  return () => watch.unsubscribe()
}

/** Without a title: `noteName` in noteText.ts then goes by the first line. */
export function newNote(): Note {
  const now = Date.now()
  return { id: crypto.randomUUID(), title: '', body: '', pinned: false, updatedAt: now, createdAt: now }
}

export async function listNotes(): Promise<Note[]> {
  const all = await db.notes.toArray()
  return all.sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt)
}

/** Calls back with every note now and whenever this tab or another one changes them. Returns a stop function. */
export function watchNotes(onNotes: (notes: Note[]) => void, onError?: (error: unknown) => void): () => void {
  const watch = liveQuery(listNotes).subscribe({ next: onNotes, error: onError })
  return () => watch.unsubscribe()
}

export async function upsertNote(note: Note): Promise<void> {
  await db.notes.put({ ...note, updatedAt: Date.now() })
}

export async function deleteNote(id: string): Promise<void> {
  await db.notes.delete(id)
}

export function exportNotes(notes: Note[]): string {
  return JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), notes }, null, 2)
}

/** A time from a file, or 0 for one that no calendar has. Such a note could not be shown at all. */
function readTime(value: unknown): number {
  const at = Number(value)
  return at > 0 && at <= 8.64e15 ? at : 0
}

/**
 * A note as it came from a file, or null when there is nothing in it to keep.
 * `undated` is the date for a note that has none.
 */
export function readNote(entry: unknown, undated: number): Note | null {
  if (!entry || typeof entry !== 'object') return null
  const { id, title, body, pinned, updatedAt, tags, createdAt } = entry as Record<string, unknown>
  if (!id && !title && !body) return null
  const words = Array.isArray(tags) ? tags.filter((tag): tag is string => typeof tag === 'string' && !!tag.trim()) : []
  return {
    id: String(id || crypto.randomUUID()),
    title: String(title ?? 'Untitled'),
    body: String(body ?? ''),
    pinned: Boolean(pinned),
    updatedAt: readTime(updatedAt) || undated,
    ...(words.length ? { tags: words } : {}),
    ...(readTime(createdAt) ? { createdAt: readTime(createdAt) } : {}),
  }
}

export function importNotes(json: string): Note[] {
  const parsed = JSON.parse(json) as { notes?: unknown } | null
  if (!Array.isArray(parsed?.notes)) throw new Error('Backup file has no notes array.')
  const now = Date.now()
  return parsed.notes.map((entry) => readNote(entry, now)).filter((note) => note !== null)
}

export async function replaceNotes(notes: Note[]): Promise<void> {
  await db.transaction('rw', db.notes, async () => {
    await db.notes.clear()
    if (notes.length) await db.notes.bulkPut(notes)
  })
}
