import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createBackup, parseBackup, wipeEverything } from '../lib/backup'
import { db, exportNotes, type Note } from '../lib/db'
import { NoteDrafts, saveDraft } from '../lib/noteDrafts'
import {
  bringBackVersion,
  daysLeft,
  deleteForGood,
  emptyOldTrash,
  keepVersion,
  listVersions,
  lostLetters,
  moveToTrash,
  restoreNotes,
} from '../lib/noteHistory'
import { bringIn, readNoteFiles } from '../lib/noteImport'

const DAY = 86_400_000
const note = (patch: Partial<Note> = {}): Note => ({
  id: 'n1',
  title: 'List',
  body: 'milk',
  pinned: false,
  updatedAt: 1,
  ...patch,
})
const bodies = async (id = 'n1') => (await listVersions(id)).map((version) => version.body)
const write = async (body: string) => {
  const stored = (await db.notes.get('n1'))!
  await saveDraft({ id: 'n1', base: stored, change: { body } })
}

beforeEach(async () => {
  await wipeEverything()
  vi.useRealTimers()
})

describe('earlier versions', () => {
  it('keeps what was there when somebody comes back to a note, not every letter', async () => {
    await db.notes.put(note())
    await write('milk, eggs')
    await write('milk, eggs, tea')
    expect(await bodies()).toEqual(['milk'])
    const later = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 11 * 60_000)
    await write('milk, eggs, tea, rice')
    later.mockRestore()
    expect(await bodies()).toEqual(['milk, eggs, tea', 'milk'])
  })

  it('keeps a long text that is wiped out right after it was written', async () => {
    await db.notes.put(note())
    const long = 'A paragraph that took a while to write. '.repeat(5)
    await write(long)
    await write('')
    expect(await bodies()).toEqual([long, 'milk'])
    expect(lostLetters('abcdef', 'abXef')).toBe(2)
    expect(lostLetters('aa', 'aaa')).toBe(0)
  })

  it('brings one back and keeps what it replaces', async () => {
    await db.notes.put(note())
    await write('new words')
    const [version] = await listVersions('n1')
    await bringBackVersion(version)
    expect((await db.notes.get('n1'))?.body).toBe('milk')
    expect(await bodies()).toEqual(['new words', 'milk'])
  })

  it('does not grow without end', async () => {
    for (let at = 0; at < 40; at += 1) {
      await db.transaction('rw', db.noteVersions, () =>
        keepVersion(note({ body: `text ${at}`, updatedAt: at }), { title: '', body: '' }, true),
      )
    }
    expect(await db.noteVersions.count()).toBe(30)
  })

  it('makes room for the note itself when the device is full', async () => {
    await db.notes.put(note())
    await db.noteVersions.put({ id: 'v', noteId: 'n2', title: '', body: 'old', at: 1, savedAt: 1 })
    const full = Object.assign(new Error('full'), { name: 'QuotaExceededError' })
    vi.spyOn(db.notes, 'put').mockRejectedValueOnce(full)
    await write('must be saved')
    expect((await db.notes.get('n1'))?.body).toBe('must be saved')
    expect(await db.noteVersions.get('v')).toBeUndefined()
  })
})

describe('the trash', () => {
  it('keeps a deleted note for thirty days', async () => {
    await db.notes.put(note({ tags: ['home'] }))
    await moveToTrash('n1')
    const [gone] = await db.noteTrash.toArray()
    expect(daysLeft(gone, gone.deletedAt)).toBe(30)
    expect(await emptyOldTrash(gone.deletedAt + 29 * DAY)).toBe(0)
    await restoreNotes(['n1'])
    expect(await db.notes.toArray()).toEqual([note({ tags: ['home'] })])
    expect(await db.noteTrash.count()).toBe(0)
  })

  it('empties itself, earlier versions included', async () => {
    await db.notes.put(note())
    await write('changed')
    await moveToTrash('n1')
    expect(await emptyOldTrash(Date.now() + 31 * DAY)).toBe(1)
    expect(await db.noteTrash.count()).toBe(0)
    expect(await db.noteVersions.count()).toBe(0)
  })

  it('does not keep empty notes, and never overwrites a living one', async () => {
    await db.notes.put(note({ title: '', body: ' ' }))
    await moveToTrash('n1')
    expect(await db.noteTrash.count()).toBe(0)
    await db.noteTrash.put({ ...note({ body: 'old' }), deletedAt: 1 })
    await db.notes.put(note({ body: 'living' }))
    await restoreNotes(['n1'])
    expect((await db.notes.get('n1'))?.body).toBe('living')
    await db.noteVersions.put({ id: 'v', noteId: 'n1', title: '', body: 'x', at: 1, savedAt: 1 })
    await deleteForGood(['n1'])
    expect(await db.noteVersions.count()).toBe(1)
  })

  it('gives a note back its tags when it is written in after being deleted elsewhere', async () => {
    const shown = note({ tags: ['home'], pinned: true })
    await db.notes.put(shown)
    const tab = new NoteDrafts({ onSaved: () => undefined, onError: () => undefined }, 5)
    await moveToTrash('n1')
    tab.edit(shown, { body: 'milk and tea' })
    await tab.flush()
    expect(await db.notes.get('n1')).toMatchObject({ body: 'milk and tea', tags: ['home'], pinned: true })
    expect(await db.noteTrash.count()).toBe(0)
  })
})

describe('notes from files', () => {
  // The test page has no File.arrayBuffer of its own.
  const file = (name: string, text: string) =>
    Object.assign(new File([text], name, { lastModified: 5 }), {
      arrayBuffer: async () => new TextEncoder().encode(text).buffer,
    })

  it('reads a backup, Markdown and text, and names what it cannot read', async () => {
    const read = await readNoteFiles([
      file('notes.json', exportNotes([note({ tags: ['a'] })])),
      file('Trip.md', '# Goa\n\nbags'),
      file('list.txt', 'x'),
      file('broken.json', '{"notes": 5}'),
      file('photo.txt', 'a\0b'),
      file('locked.json.enc', 'x'),
    ])
    expect(read.notes).toMatchObject([
      { id: 'n1', tags: ['a'] },
      { title: 'Goa', body: 'bags', updatedAt: 5 },
      { title: 'list', body: 'x' },
    ])
    expect(read.problems).toEqual([
      { name: 'broken.json', why: 'backup' },
      { name: 'photo.txt', why: 'unreadable' },
      { name: 'locked.json.enc', why: 'locked' },
    ])
  })

  it('adds to what is here, and undo takes only that away', async () => {
    await db.notes.bulkPut([note({ body: 'mine', updatedAt: 5 }), note({ id: 'n2', body: 'newer here', updatedAt: 9 })])
    const before = await db.notes.toArray()
    const done = await bringIn(
      [note({ body: 'theirs', updatedAt: 8 }), note({ id: 'n2', body: 'older' }), note({ id: 'n3' })],
      'merge',
    )
    expect(done).toMatchObject({ added: 1, updated: 1, kept: 1, same: 0 })
    expect((await db.notes.toArray()).map((one) => one.body)).toEqual(['theirs', 'newer here', 'milk'])
    expect(await bodies()).toEqual(['mine'])
    await db.notes.put(note({ id: 'later' }))
    await done.undo()
    expect(await db.notes.where('id').notEqual('later').toArray()).toEqual(before)
    expect(await db.notes.get('later')).toBeDefined()
    expect(await bodies()).toEqual([])
  })

  it('puts replaced notes in the trash, and undo brings them back', async () => {
    await db.notes.bulkPut([note(), note({ id: 'n2', body: 'only here' })])
    const done = await bringIn([note({ body: 'from the file' })], 'replace')
    expect(await db.notes.toArray()).toMatchObject([{ body: 'from the file' }])
    expect((await db.noteTrash.toArray()).map((one) => one.id)).toEqual(['n2'])
    expect(await bodies()).toEqual(['milk'])
    await done.undo()
    expect((await db.notes.toArray()).map((one) => one.body)).toEqual(['milk', 'only here'])
    expect(await db.noteTrash.count()).toBe(0)
  })

  it('carries tags through a full backup', async () => {
    await db.notes.put(note({ tags: ['home'], createdAt: 4 }))
    const back = parseBackup(JSON.stringify(await createBackup()))
    expect(back.notes[0]).toMatchObject({ tags: ['home'], createdAt: 4 })
  })
})
