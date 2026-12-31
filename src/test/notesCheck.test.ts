import { beforeEach, describe, expect, it, vi } from 'vitest'
import { wipeEverything } from '../lib/backup'
import { db, importNotes, type Note } from '../lib/db'
import { NoteDrafts } from '../lib/noteDrafts'
import { moveToTrash, restoreNotes } from '../lib/noteHistory'
import { bringIn } from '../lib/noteImport'

const note = (patch: Partial<Note> = {}): Note => ({
  id: 'n1',
  title: '',
  body: 'milk',
  pinned: false,
  updatedAt: 1,
  ...patch,
})

beforeEach(wipeEverything)

describe('notes from a file', () => {
  it('gives a note with an impossible date the date of today, so the list can show it', () => {
    const file = JSON.stringify({ notes: [{ id: 'a', body: 'x', updatedAt: 1e20, createdAt: -1e30 }] })
    const [read] = importNotes(file)
    expect(Number.isNaN(new Date(read.updatedAt).getTime())).toBe(false)
    expect(read.createdAt).toBeUndefined()
  })
})

describe('restoring a deleted note that a backup has brought back', () => {
  it('keeps the words of both', async () => {
    await db.notes.put(note({ body: 'milk and the new line' }))
    await moveToTrash('n1')
    await bringIn([note()], 'merge')
    const [id] = await restoreNotes(['n1'])
    expect((await db.notes.toArray()).map((one) => one.body).sort()).toEqual(['milk', 'milk and the new line'])
    expect((await db.notes.get(id))?.body).toBe('milk and the new line')
    expect(await db.noteTrash.count()).toBe(0)
  })

  it('does not make a second one of the same words', async () => {
    await db.notes.put(note())
    await moveToTrash('n1')
    await bringIn([note()], 'merge')
    expect(await restoreNotes(['n1'])).toEqual(['n1'])
    expect(await db.notes.count()).toBe(1)
  })
})

describe('a note that cannot be stored', () => {
  it('is named, also when another note is stored after it', async () => {
    await db.notes.bulkPut([note(), note({ id: 'n2', body: 'eggs' })])
    const put = vi.spyOn(db.notes, 'put')
    put.mockImplementation(((value: Note) =>
      value.id === 'n1' ? Promise.reject(new Error('no')) : db.notes.bulkPut([value])) as never)
    const failed: string[] = []
    const stored: string[] = []
    const drafts = new NoteDrafts({
      onSaved: (_note, from) => stored.push(from),
      onError: (_error, id) => failed.push(id),
    })
    drafts.edit(note(), { body: 'milk, bread' })
    drafts.edit(note({ id: 'n2', body: 'eggs' }), { body: 'eggs, rice' })
    await drafts.flush()
    expect(failed).toEqual(['n1'])
    expect(stored).toEqual(['n2'])
    put.mockRestore()
    await drafts.flush()
    expect((await db.notes.get('n1'))?.body).toBe('milk, bread')
  })
})
