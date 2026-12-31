import { beforeEach, describe, expect, it } from 'vitest'
import { createBackup, parseBackup, restoreBackup } from '../lib/backup'
import { db, importNotes, listNotes, setPref } from '../lib/db'
import { reportRows } from '../tools/settings/restoreLabels'

const file = (content: Record<string, unknown>) =>
  parseBackup(JSON.stringify({ app: 'bitkit', version: 2, exportedAt: '2026-01-01T00:00:00.000Z', ...content }))

beforeEach(async () => {
  await db.notes.clear()
  await db.prefs.clear()
  localStorage.clear()
})

describe('a backup with a very long note title', () => {
  const title = 'लंबा शीर्षक '.repeat(40)

  it('brings the whole title back', async () => {
    await db.notes.put({ id: 'a', title, body: 'x', pinned: false, updatedAt: 5 })
    const backup = parseBackup(JSON.stringify(await createBackup()))

    const merged = await restoreBackup(backup, 'merge')
    expect(merged.lines.map((line) => line.outcome)).toEqual(['same'])

    await restoreBackup(backup, 'replace')
    expect((await listNotes())[0].title).toBe(title)
    expect(importNotes(JSON.stringify({ notes: backup.notes }))[0].title).toBe(title)
  })

  it('shortens it in the report', async () => {
    const { lines } = await restoreBackup(file({ notes: [{ id: 'a', title, body: '', updatedAt: 1 }] }), 'merge')
    const [row] = reportRows(lines, 'added', 'en')
    expect(row.text).toMatch(/^1 note: लंबा .*…$/)
    expect(row.text.length).toBeLessThan(80)
  })
})

describe('a damaged backup', () => {
  it('leaves out note entries with nothing in them and says how many', async () => {
    const backup = file({ notes: [null, 5, 'text', [], {}, { id: 'n', title: 'Kept', body: 'words', updatedAt: 1 }] })
    await restoreBackup(backup, 'merge')
    const again = await restoreBackup(backup, 'merge')
    expect((await listNotes()).map((note) => note.title)).toEqual(['Kept'])
    expect(reportRows(again.lines, 'unreadable', 'en').map((row) => row.text)).toEqual(['5 notes'])
  })

  it('keeps an empty note that was really exported', () => {
    const empty = { id: 'e', title: '', body: '', pinned: false, updatedAt: 1 }
    expect(file({ notes: [empty] }).notes).toEqual([empty])
  })

  it('reports odd setting names without failing', async () => {
    await setPref('constructor', ['a'])
    const prefs = [
      { key: 'constructor', value: ['b'] },
      { key: 'toString', value: 'c' },
      { key: '__proto__', value: { d: 1 } },
    ]
    const { lines } = await restoreBackup(file({ prefs }), 'merge')
    for (const language of ['en', 'hi'] as const) expect(reportRows(lines, 'added', language)).toHaveLength(3)
  })
})
