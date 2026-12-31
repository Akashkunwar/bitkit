import { liveQuery } from 'dexie'
import { db, type Note, type NoteVersion, type TrashedNote } from './db'
import { isBlankNote } from './noteText'

/**
 * Earlier versions of a note, and deleted notes.
 *
 * Both are kept in tables of their own, so the notes themselves stay small and
 * quick to read. A version is what a note said before a change; one is put
 * aside when somebody comes back to a note after a while, and before a large
 * piece of it goes.
 */

export const TRASH_DAYS = 30
const DAY = 86_400_000

const MOST_VERSIONS = 30
/** Characters of all versions of one note together. */
const MOST_TEXT = 3_000_000
/** Writing without a break puts a version aside this often. */
const EVERY = 10 * 60_000
const LARGE_CUT = 80

type Words = Pick<Note, 'title' | 'body'>

const sameWords = (a: Words, b: Words) => a.title === b.title && a.body === b.body

/** How much of a text is gone in another one, apart from what they share at both ends. */
export function lostLetters(before: string, after: string): number {
  const shorter = Math.min(before.length, after.length)
  let head = 0
  while (head < shorter && before[head] === after[head]) head += 1
  let tail = 0
  while (tail < shorter - head && before[before.length - 1 - tail] === after[after.length - 1 - tail]) tail += 1
  return before.length - head - tail
}

const newestFirst = (a: NoteVersion, b: NoteVersion) => b.savedAt - a.savedAt || b.at - a.at

export async function listVersions(noteId: string): Promise<NoteVersion[]> {
  return (await db.noteVersions.where('noteId').equals(noteId).toArray()).sort(newestFirst)
}

/** Puts what is stored aside. Call it inside a transaction that covers `noteVersions`, before writing the new text. */
export async function keepVersion(stored: Note, next: Words, always = false): Promise<void> {
  if (sameWords(stored, next) || isBlankNote(stored)) return
  const list = await listVersions(stored.id)
  const [last] = list
  if (last && sameWords(last, stored)) return
  const now = Date.now()
  const due = !last || now - last.savedAt >= EVERY || lostLetters(stored.body, next.body) >= LARGE_CUT
  if (!due && !always) return

  const { id: noteId, title, body, updatedAt: at } = stored
  const version = { id: crypto.randomUUID(), noteId, title, body, at, savedAt: now }
  await db.noteVersions.put(version)
  let room = MOST_TEXT - body.length
  const over = list.filter((old, index) => {
    room -= old.body.length
    return index >= MOST_VERSIONS - 1 || room < 0
  })
  await db.noteVersions.bulkDelete(over.map((old) => old.id))
}

/** Makes an earlier version the note again. What it said until now becomes a version too. */
export async function bringBackVersion(version: NoteVersion): Promise<void> {
  await db.transaction('rw', db.notes, db.noteVersions, async () => {
    const stored = await db.notes.get(version.noteId)
    if (!stored) return
    await keepVersion(stored, version, true)
    await db.notes.put({ ...stored, title: version.title, body: version.body, updatedAt: Date.now() })
  })
}

export async function forgetVersions(noteId: string): Promise<void> {
  await db.noteVersions.where('noteId').equals(noteId).delete()
}

/* ---------- Deleted notes ---------- */

/** Moves a note to the trash and hands back exactly what was stored. An empty note just goes. */
export async function moveToTrash(id: string): Promise<Note | undefined> {
  return db.transaction('rw', db.notes, db.noteTrash, async () => {
    const stored = await db.notes.get(id)
    await db.notes.delete(id)
    if (stored && !isBlankNote(stored)) await db.noteTrash.put({ ...stored, deletedAt: Date.now() })
    return stored
  })
}

/**
 * Puts notes back as they were and hands back their ids. When a backup brought
 * an older copy of the same note in since then, the deleted one comes back
 * beside it as a note of its own, so that no words go.
 */
export async function restoreNotes(ids: string[]): Promise<string[]> {
  return db.transaction('rw', db.notes, db.noteTrash, async () => {
    const back: string[] = []
    for (const { deletedAt: _deletedAt, ...note } of (await db.noteTrash.bulkGet(ids)).filter((item) => !!item)) {
      const here = await db.notes.get(note.id)
      const id = here && !sameWords(here, note) ? crypto.randomUUID() : note.id
      if (!here || id !== note.id) await db.notes.put({ ...note, id })
      await db.noteTrash.delete(note.id)
      back.push(id)
    }
    return back
  })
}

/** Deletes for good, earlier versions included. */
export async function deleteForGood(ids: string[]): Promise<void> {
  await db.transaction('rw', db.notes, db.noteTrash, db.noteVersions, async () => {
    await db.noteTrash.bulkDelete(ids)
    const alive = new Set((await db.notes.bulkGet(ids)).map((note) => note?.id))
    for (const id of ids) if (!alive.has(id)) await forgetVersions(id)
  })
}

export const daysLeft = (note: TrashedNote, now = Date.now()): number =>
  Math.max(0, Math.ceil((note.deletedAt + TRASH_DAYS * DAY - now) / DAY))

/** Takes out what has been in the trash for thirty days. Call when the notes are opened. */
export async function emptyOldTrash(now = Date.now()): Promise<number> {
  const old = await db.noteTrash
    .where('deletedAt')
    .belowOrEqual(now - TRASH_DAYS * DAY)
    .primaryKeys()
  if (old.length) await deleteForGood(old)
  return old.length
}

export function watchTrash(onNotes: (notes: TrashedNote[]) => void, onError?: (error: unknown) => void): () => void {
  const watch = liveQuery(() => db.noteTrash.orderBy('deletedAt').reverse().toArray()).subscribe({
    next: onNotes,
    error: onError,
  })
  return () => watch.unsubscribe()
}
