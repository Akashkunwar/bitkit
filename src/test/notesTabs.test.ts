import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { wipeEverything } from '../lib/backup'
import { db, listNotes, updatePref, watchPref, type Note } from '../lib/db'
import { setHandoff } from '../lib/handoff'
import { NoteDrafts, PARKED_KEY, recoverParked, saveDraft, type DraftEvents } from '../lib/noteDrafts'
import { moveToTrash } from '../lib/noteHistory'
import NotesTool from '../tools/notes/NotesTool'

const note = (patch: Partial<Note> = {}): Note => ({
  id: 'n1',
  title: 'List',
  body: '',
  pinned: false,
  updatedAt: 1,
  ...patch,
})

const tab = (events: Partial<DraftEvents> = {}, delay = 5) =>
  new NoteDrafts({ onSaved: () => undefined, onError: () => undefined, ...events }, delay)

beforeEach(async () => {
  await db.notes.clear()
  await db.prefs.clear()
  localStorage.clear()
})

describe('two tabs with the same note', () => {
  it('pinning in an old tab keeps the text typed in the other', async () => {
    const shown = note()
    await db.notes.put(shown)
    const a = tab()
    const b = tab()
    a.edit(shown, { body: 'important text' })
    await a.flush()
    // Tab B still shows the empty note.
    b.edit(shown, { pinned: true })
    await b.flush()
    expect(await db.notes.get('n1')).toMatchObject({ body: 'important text', pinned: true })
  })

  it('renaming in an old tab keeps the body', async () => {
    const shown = note()
    await db.notes.put(shown)
    await saveDraft({ id: 'n1', base: shown, change: { body: 'typed in A' } })
    await saveDraft({ id: 'n1', base: shown, change: { title: 'Renamed in B' } })
    expect(await listNotes()).toMatchObject([{ title: 'Renamed in B', body: 'typed in A' }])
  })

  it('keeps both versions when the same text changed in both', async () => {
    const shown = note({ body: 'milk' })
    await db.notes.put(shown)
    const moved = vi.fn()
    const b = tab({ onSaved: moved, splitTitle: (title) => `${title} (B)` })
    await saveDraft({ id: 'n1', base: shown, change: { body: 'milk, eggs' } })
    b.edit(shown, { body: 'milk, tea' })
    await b.flush()
    const all = await listNotes()
    expect(all.map((n) => [n.title, n.body]).sort()).toEqual([
      ['List (B)', 'milk, tea'],
      ['List', 'milk, eggs'],
    ])
    expect(moved).toHaveBeenCalledWith(expect.objectContaining({ body: 'milk, tea' }), 'n1', true)
  })

  it('sends typing that went on during a split to the new note', async () => {
    const shown = note({ body: 'milk' })
    await db.notes.put({ ...shown, body: 'eggs' })
    let copy = ''
    const b = tab({ onSaved: (saved) => (copy = saved.id) })
    b.edit(shown, { body: 'tea' })
    const saving = b.flush()
    b.edit({ ...shown, body: 'tea' }, { body: 'tea and rice' })
    await saving
    await b.flush()
    expect((await db.notes.get('n1'))?.body).toBe('eggs')
    expect((await db.notes.get(copy))?.body).toBe('tea and rice')
    expect(await db.notes.count()).toBe(2)
  })

  it('makes no second note when one version already holds the other', async () => {
    const shown = note({ body: 'one' })
    await db.notes.put({ ...shown, body: 'one two' })
    await saveDraft({ id: 'n1', base: shown, change: { body: 'one two three' } })
    await saveDraft({ id: 'n1', base: shown, change: { body: 'one two' } })
    expect(await listNotes()).toMatchObject([{ body: 'one two three' }])
  })

  it('brings back a note deleted elsewhere only if words were typed here', async () => {
    const shown = note({ body: 'old' })
    expect(await saveDraft({ id: 'n1', base: shown, change: { pinned: true } })).toEqual({ note: null, split: false })
    expect(await db.notes.count()).toBe(0)
    await saveDraft({ id: 'n1', base: shown, change: { body: 'old and new' } })
    expect((await db.notes.get('n1'))?.body).toBe('old and new')
  })

  it('shows what is typed here on top of what arrives from the other tab', () => {
    const b = tab({}, 10_000)
    b.edit(note({ body: 'mine' }), { body: 'mine now' })
    const shown = b.overlay([note({ body: 'mine', title: 'Renamed elsewhere' }), note({ id: 'n2' })])
    expect(shown.map((n) => [n.id, n.title, n.body])).toEqual([
      ['n1', 'Renamed elsewhere', 'mine now'],
      ['n2', 'List', ''],
    ])
    // Its text is unsaved, so the note must not vanish if the other tab deletes it.
    expect(b.overlay([])).toMatchObject([{ id: 'n1', body: 'mine now' }])
  })

  it('keeps a draft when saving fails, and reports it', async () => {
    const shown = note()
    await db.notes.put(shown)
    const onError = vi.fn()
    const a = tab({ onError })
    const broken = vi.spyOn(db.notes, 'put').mockRejectedValueOnce(new Error('full'))
    a.edit(shown, { body: 'keep me' })
    await a.flush()
    expect(onError).toHaveBeenCalledTimes(1)
    broken.mockRestore()
    await a.flush()
    expect((await db.notes.get('n1'))?.body).toBe('keep me')
  })

  it('undo of a delete restores the newest text, not the text on screen', async () => {
    await db.notes.put(note({ body: 'newer, from the other tab' }))
    expect((await moveToTrash('n1'))?.body).toBe('newer, from the other tab')
    expect(await db.notes.count()).toBe(0)
  })

  it('merges tags added in both', async () => {
    const shown = note({ tags: ['old', 'home'] })
    await db.notes.put(shown)
    await saveDraft({ id: 'n1', base: shown, change: { tags: ['old', 'home', 'from A'] } })
    await saveDraft({ id: 'n1', base: shown, change: { tags: ['home', 'from B'] } })
    expect((await db.notes.get('n1'))?.tags).toEqual(['home', 'from A', 'from B'])
  })
})

describe('text typed just before the page closes', () => {
  it('is saved on the next visit', async () => {
    const shown = note({ body: 'old' })
    await db.notes.put(shown)
    const closing = tab({}, 10_000)
    closing.edit(shown, { body: 'old plus the last words' })
    closing.park()
    expect(localStorage.getItem(PARKED_KEY)).toContain('last words')
    expect(await recoverParked()).toBe(false)
    expect((await db.notes.get('n1'))?.body).toBe('old plus the last words')
    expect(localStorage.getItem(PARKED_KEY)).toBeNull()
  })

  it('does not wait around when the page was only hidden', async () => {
    const shown = note()
    await db.notes.put(shown)
    const hidden = tab()
    hidden.edit(shown, { body: 'still here' })
    hidden.park()
    await hidden.flush()
    expect(localStorage.getItem(PARKED_KEY)).toBeNull()
  })

  it('is removed when everything is wiped', async () => {
    const shown = note()
    const closing = tab({}, 10_000)
    closing.edit(shown, { body: 'private' })
    closing.park()
    await wipeEverything()
    expect(localStorage.getItem(PARKED_KEY)).toBeNull()
  })

  it('ignores a damaged entry', async () => {
    localStorage.setItem(PARKED_KEY, '[{"id":5},null,{"id":"x","tab":"t","base":{},"change":{}}]')
    await expect(recoverParked()).resolves.toBe(false)
    localStorage.setItem(PARKED_KEY, 'not json')
    await expect(recoverParked()).resolves.toBe(false)
  })
})

describe('the notes page', () => {
  let root: Root
  let host: HTMLElement
  /** React only draws when an act ends, so give it a short one before each look. */
  const waitFor = async (check: () => void) => {
    await vi.waitFor(async () => {
      await act(async () => new Promise((resolve) => setTimeout(resolve, 5)))
      check()
    }, 3000)
  }
  const body = () => host.querySelector<HTMLTextAreaElement>('textarea.note-body')
  const button = (name: string) =>
    [...host.querySelectorAll('button')].find((item) => item.textContent === name) as HTMLButtonElement

  beforeEach(async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
  })
  afterEach(async () => {
    await act(async () => root.unmount())
    host.remove()
    vi.unstubAllGlobals()
  })

  it('shows text another tab saved, and pinning it here keeps that text', async () => {
    await db.notes.put(note())
    await act(async () => {
      root.render(createElement(MemoryRouter, { initialEntries: ['/notes'] }, createElement(NotesTool)))
    })
    await waitFor(() => expect(body()?.value).toBe(''))
    await db.notes.update('n1', { body: 'typed in the other tab' })
    await waitFor(() => expect(body()?.value).toBe('typed in the other tab'))
    await act(async () => button('Pin').click())
    await vi.waitFor(async () => {
      expect(await db.notes.get('n1')).toMatchObject({ body: 'typed in the other tab', pinned: true })
    })
  })

  it('adds text sent from another tool once, even when the page is opened again', async () => {
    const page = () => createElement(MemoryRouter, { initialEntries: ['/notes'] }, createElement(NotesTool))
    await db.notes.put(note())
    setHandoff({ text: 'sent text', from: 'random' })
    await act(async () => root.render(page()))
    await waitFor(() => expect(body()?.value).toBe('sent text'))
    await act(async () => root.unmount())
    root = createRoot(host)
    await act(async () => root.render(page()))
    await waitFor(() => expect(body()?.value).toBe('sent text'))
    expect(await db.notes.count()).toBe(2)
  })
})

describe('lists kept in settings storage', () => {
  it('does not lose an item added by another tab', async () => {
    // Both tabs opened when the list was empty.
    await updatePref<string[]>('totp-accounts', [], (list) => [...list, 'bank'])
    await updatePref<string[]>('totp-accounts', [], (list) => [...list, 'email'])
    const seen: string[][] = []
    const stop = watchPref<string[]>('totp-accounts', [], (list) => seen.push(list))
    await vi.waitFor(() => expect(seen.at(-1)).toEqual(['bank', 'email']))
    await updatePref<string[]>('totp-accounts', [], (list) => list.filter((item) => item !== 'bank'))
    await vi.waitFor(() => expect(seen.at(-1)).toEqual(['email']))
    stop()
  })
})
