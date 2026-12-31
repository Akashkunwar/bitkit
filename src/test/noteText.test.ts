import { marked } from 'marked'
import { describe, expect, it } from 'vitest'
import type { Note } from '../lib/db'
import {
  addTag,
  enterInTask,
  findTasks,
  noteFromText,
  noteMatches,
  noteName,
  notePreview,
  noteToText,
  removeDone,
  sortNotes,
  tagCounts,
  toggleChecklist,
  toggleTask,
  untickAll,
} from '../lib/noteText'

const note = (patch: Partial<Note>): Note => ({ id: 'n', title: '', body: '', pinned: false, updatedAt: 1, ...patch })

describe('the name and preview of a note', () => {
  it('comes from the first line when nobody typed a title', () => {
    expect(noteName(note({ title: 'Untitled', body: '\n\n## **Trip** to [Goa](https://x.y)\nPack bags' }))).toBe(
      'Trip to Goa',
    )
    expect(noteName(note({ body: '- [ ] milk\n- [x] eggs' }))).toBe('milk')
    expect(noteName(note({ body: '---\n1. सूची' }))).toBe('सूची')
    expect(noteName(note({ title: 'Mine', body: 'x' }))).toBe('Mine')
    expect(noteName(note({ body: '  \n' }), 'बिना नाम')).toBe('बिना नाम')
    expect([...noteName(note({ body: '😀'.repeat(200) }))]).toHaveLength(81)
  })

  it('previews words that are not the name', () => {
    expect(notePreview(note({ body: 'first\n\nsecond' }))).toBe('second')
    expect(notePreview(note({ title: 'Mine', body: 'first\nsecond' }))).toBe('first')
    expect(notePreview(note({ title: 'first', body: 'first\nsecond' }))).toBe('second')
    expect(notePreview(note({ title: 'Mine' }))).toBe('')
  })
})

describe('checklists', () => {
  const list = 'Shop\n- [ ] milk\n  * [x] eggs\n1. [X] tea\n> - [ ] salt\n```\n- [ ] code\n```\n- [] no\n- [ ]'

  it('finds what Markdown draws as a checkbox, and not code', () => {
    expect(findTasks(list).map((task) => [task.text, task.done])).toEqual([
      ['milk', false],
      ['eggs', true],
      ['tea', true],
      ['salt', false],
      ['', false],
    ])
    const drawn = marked.parse(list, { async: false }).match(/type="checkbox"/g)
    expect(findTasks(list).filter((task) => task.text)).toHaveLength(drawn!.length)
  })

  it('ticks one line and changes nothing else', () => {
    expect(toggleTask('a\n- [ ] b\n- [x] c', 1)).toBe('a\n- [ ] b\n- [ ] c')
    expect(toggleTask('a\n- [ ] b\n- [x] c', 0)).toBe('a\n- [x] b\n- [x] c')
    expect(toggleTask('no list', 3)).toBe('no list')
    expect(untickAll('- [x] a\n- [X] b')).toBe('- [ ] a\n- [ ] b')
  })

  it('takes out ticked lines', () => {
    expect(removeDone('- [x] a\n- [ ] b\n- [x] c')).toBe('- [ ] b')
    expect(removeDone('- [x] a\n')).toBe('')
    expect(removeDone('top\n- [x] a\nend')).toBe('top\nend')
    expect(removeDone('plain')).toBe('plain')
  })

  it('turns lines into a checklist and back', () => {
    const made = toggleChecklist('milk\n\n- eggs', 0, 12)
    expect(made.body).toBe('- [ ] milk\n\n- [ ] eggs')
    expect(toggleChecklist(made.body, 0, made.body.length).body).toBe('milk\n\neggs')
    expect(toggleChecklist('', 0, 0)).toEqual({ body: '- [ ] ', start: 6, end: 6 })
    expect(toggleChecklist('one\ntwo', 4, 4).body).toBe('one\n- [ ] two')
  })

  it('carries on with Enter and stops on an empty line', () => {
    expect(enterInTask('- [x] milk', 10, 10)).toEqual({ body: '- [x] milk\n- [ ] ', start: 17, end: 17 })
    expect(enterInTask('  2. [ ] a b', 10, 10)?.body).toBe('  2. [ ] a\n  3. [ ] b')
    expect(enterInTask('- [ ] a\n- [ ] ', 14, 14)).toEqual({ body: '- [ ] a\n', start: 8, end: 8 })
    expect(enterInTask('- [ ] milk', 2, 2)).toBeNull()
    expect(enterInTask('plain', 3, 3)).toBeNull()
  })
})

describe('tags and order', () => {
  it('keeps each tag once, whatever its capitals', () => {
    expect(addTag(['Work'], ' #work, home ,, two  words')).toEqual(['Work', 'home', 'two words'])
    const notes = [note({ tags: ['Work', 'काम'] }), note({ tags: ['work'] })]
    expect(tagCounts(notes)).toEqual([
      { tag: 'Work', count: 2 },
      { tag: 'काम', count: 1 },
    ])
    expect(noteMatches(notes[1], '#WO')).toBe(true)
    expect(noteMatches(notes[1], 'home')).toBe(false)
  })

  it('sorts by date or name with pinned notes first', () => {
    const notes = [
      note({ id: 'a', title: 'Zebra', updatedAt: 3, createdAt: 1 }),
      note({ id: 'b', title: 'item 10', updatedAt: 2, createdAt: 2 }),
      note({ id: 'c', title: 'Item 9', updatedAt: 1, createdAt: 3 }),
      note({ id: 'd', title: 'mid', pinned: true, updatedAt: 0 }),
    ]
    const ids = (sort: 'edited' | 'created' | 'name') => sortNotes(notes, sort).map((one) => one.id)
    expect(ids('edited')).toEqual(['d', 'a', 'b', 'c'])
    expect(ids('created')).toEqual(['d', 'c', 'b', 'a'])
    expect(ids('name')).toEqual(['d', 'c', 'b', 'a'])
  })
})

describe('notes as files', () => {
  it('comes back the same from .md and .txt', () => {
    const one = { title: 'Trip', body: 'Pack\n\n- [ ] bag' }
    expect(noteToText(one, 'md')).toBe('# Trip\n\nPack\n\n- [ ] bag')
    expect(noteFromText('Trip.md', noteToText(one, 'md'))).toEqual(one)
    expect(noteFromText('Trip.txt', noteToText(one, 'txt'))).toEqual(one)
    expect(noteToText({ title: 'Untitled', body: 'words' }, 'md')).toBe('words')
    expect(noteToText({ title: 'Trip', body: '# Trip\nx' }, 'md')).toBe('# Trip\nx')
  })

  it('names a plain file after the file and tidies its line ends', () => {
    expect(noteFromText('list.txt', '\uFEFFa\r\nb')).toEqual({ title: 'list', body: 'a\nb' })
    expect(noteFromText('empty.md', '')).toEqual({ title: 'empty', body: '' })
  })
})
