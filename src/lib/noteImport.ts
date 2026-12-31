import { mergeNotes } from './backup'
import { db, importNotes, type Note, type NoteVersion } from './db'
import { keepVersion } from './noteHistory'
import { isBlankNote, noteFromText } from './noteText'
import { readText } from './textEncoding'

/** Bringing notes in from files: a backup made here, or Markdown and text files from anywhere. */

export const NOTE_FILES = '.json,.md,.markdown,.txt,application/json,text/markdown,text/plain'

/** More text than any note, and too much for a text box. */
const MOST_BYTES = 5_000_000

export type FileProblem = { name: string; why: 'backup' | 'large' | 'unreadable' | 'locked' }
export type ReadNotes = { notes: Note[]; problems: FileProblem[] }

const isText = (text: string) => !text.includes('\0')

async function readOne(file: File): Promise<Note[] | FileProblem['why']> {
  if (/\.enc$/i.test(file.name)) return 'locked'
  const json = /\.json$/i.test(file.name) || file.type === 'application/json'
  if (!json && file.size > MOST_BYTES) return 'large'
  const { text } = await readText(file)
  if (json) {
    try {
      return importNotes(text)
    } catch {
      return 'backup'
    }
  }
  if (!isText(text)) return 'unreadable'
  const at = file.lastModified || Date.now()
  const note: Note = { id: crypto.randomUUID(), ...noteFromText(file.name, text), pinned: false, updatedAt: at }
  return [{ ...note, createdAt: at }]
}

export async function readNoteFiles(files: readonly File[]): Promise<ReadNotes> {
  const read: ReadNotes = { notes: [], problems: [] }
  for (const file of files) {
    const found = await readOne(file).catch((): FileProblem['why'] => 'unreadable')
    if (typeof found === 'string') read.problems.push({ name: file.name, why: found })
    else read.notes.push(...found)
  }
  return read
}

export type ImportMode = 'merge' | 'replace'
export type ImportCount = { added: number; updated: number; same: number; kept: number }
export type Imported = ImportCount & { undo: () => Promise<void> }

const TABLES = [db.notes, db.noteVersions, db.noteTrash]

/**
 * Adds notes to the ones here, or puts them in their place. Notes that are
 * replaced go to the trash. `undo` puts back everything this changed and
 * nothing else.
 */
export async function bringIn(notes: Note[], mode: ImportMode): Promise<Imported> {
  // The same note twice in a file is one note: the newer one.
  const unique = new Map<string, Note>()
  for (const note of notes) {
    const other = unique.get(note.id)
    if (!other || note.updatedAt >= other.updatedAt) unique.set(note.id, note)
  }
  const list = [...unique.values()]
  const ids = list.map((note) => note.id)

  return db.transaction('rw', TABLES, async () => {
    const before = mode === 'replace' ? await db.notes.toArray() : (await db.notes.bulkGet(ids)).filter((n) => !!n)
    const versions: NoteVersion[] = await db.noteVersions.where('noteId').anyOf(ids).toArray()
    const count: ImportCount = { added: 0, updated: 0, same: 0, kept: 0 }
    const binned: string[] = []
    if (mode === 'replace') {
      const deletedAt = Date.now()
      const gone = before.filter((note) => !unique.has(note.id) && !isBlankNote(note))
      for (const note of before) {
        const next = unique.get(note.id)
        if (next) await keepVersion(note, next, true)
      }
      await db.noteTrash.bulkPut(gone.map((note) => ({ ...note, deletedAt })))
      binned.push(...gone.map((note) => note.id))
      await db.notes.clear()
      await db.notes.bulkPut(list)
      count.added = list.length
    } else {
      for (const note of before) {
        const next = unique.get(note.id)
        if (next && next.updatedAt > note.updatedAt) await keepVersion(note, next, true)
      }
      for (const line of await mergeNotes(list)) {
        if (line.outcome in count) count[line.outcome as keyof ImportCount] = line.count
      }
    }
    return { ...count, undo: () => putBack(ids, before, versions, binned) }
  })
}

async function putBack(ids: string[], before: Note[], versions: NoteVersion[], binned: string[]): Promise<void> {
  await db.transaction('rw', TABLES, async () => {
    await db.notes.bulkDelete(ids)
    await db.notes.bulkPut(before)
    await db.noteVersions.where('noteId').anyOf(ids).delete()
    await db.noteVersions.bulkPut(versions)
    await db.noteTrash.bulkDelete(binned)
  })
}
