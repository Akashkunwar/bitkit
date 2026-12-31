import { afterEach, describe, expect, it } from 'vitest'
import { mergePref } from '../lib/backupMerge'
import { db } from '../lib/db'
import {
  arrange,
  findNickname,
  MOST_SHARED,
  nicknameTaken,
  pinAt,
  place,
  readSet,
  tidyFolders,
  tidyNicknames,
  writeSet,
} from '../lib/myTools'

const work = { id: 'w', name: 'Work', tools: ['pdf', 'qr'] }
const exam = { id: 'e', name: 'Exam forms', tools: ['compress'] }

describe('pinned tools in folders', () => {
  it('shows loose tools first, then each folder, in that order', () => {
    const now = arrange(['qr', 'json', 'compress', 'pdf', 'table'], [work, exam])
    expect(now.loose).toEqual(['json', 'table'])
    expect(now.folders.map((folder) => folder.tools)).toEqual([['pdf', 'qr'], ['compress']])
    expect(now.order).toEqual(['json', 'table', 'pdf', 'qr', 'compress'])
  })

  it('leaves out a filed tool that is not pinned', () => {
    expect(arrange(['qr'], [work]).folders[0].tools).toEqual(['qr'])
  })

  it('moves a tool within, into and out of a folder', () => {
    const now = arrange(['json', 'table', 'pdf', 'qr'], [work])
    expect(place(now, 'table', null, 0).loose).toEqual(['table', 'json'])
    expect(place(now, 'json', 'w', 1).order).toEqual(['table', 'pdf', 'json', 'qr'])
    expect(place(now, 'qr', null, 99).order).toEqual(['json', 'table', 'qr', 'pdf'])
  })

  it('repairs what was saved', () => {
    const saved = [work, { id: 'x', name: '  ', tools: [] }, null, { ...exam, tools: ['qr', 'compress', 5] }, 'no']
    expect(tidyFolders(saved)).toEqual([work, exam])
    expect(tidyFolders('nonsense')).toEqual([])
    expect(tidyNicknames({ qr: ' q  code ', pdf: 4, json: '' })).toEqual({ qr: 'q code' })
    expect(tidyNicknames([1])).toEqual({})
  })
})

describe('number keys', () => {
  afterEach(() => db.prefs.clear())
  it('follow the order on the screen', async () => {
    await db.prefs.bulkPut([
      { key: 'favorites', value: ['qr', 'json', 'pdf'] },
      { key: 'pin-folders', value: [work] },
    ])
    expect(await Promise.all([1, 2, 3, 4].map(pinAt))).toEqual(['json', 'pdf', 'qr', undefined])
  })
})

describe('short names', () => {
  const names = { compress: 'Office Form', qr: 'q', json: 'फ़ॉर्म' }
  it('match in any case, whole or from the start', () => {
    expect(findNickname(names, ' office form ').exact).toBe('compress')
    expect(findNickname(names, 'off').starts).toEqual(['compress'])
    expect(findNickname(names, 'Q').exact).toBe('qr')
    expect(findNickname(names, 'फॉर्म').exact).toBe('json')
    expect(findNickname(names, 'o')).toEqual({ exact: undefined, starts: [] })
    expect(findNickname(names, '')).toEqual({ starts: [] })
  })
  it('belong to one tool at a time', () => {
    expect(nicknameTaken(names, 'OFFICE form', 'pdf')).toBe('compress')
    expect(nicknameTaken(names, 'office form', 'compress')).toBeNull()
  })
})

describe('a shared list', () => {
  it.each(['Exam forms', 'परीक्षा फ़ॉर्म', 'a~b.c (1)*!', "100% #1 & more's", ''])('keeps the name %s', (name) => {
    const link = writeSet({ name, tools: ['qr', 'compress'] })
    expect(link).toMatch(/^#set=[A-Za-z0-9%_-]*~qr\.compress$/)
    expect(readSet(link)).toEqual({ name, tools: ['qr', 'compress'] })
  })

  it('holds nothing but the name and the tools', () => {
    expect(writeSet({ name: 'Work', tools: ['pdf'] })).toBe('#set=Work~pdf')
  })

  it('takes only what looks like tools from a doctored link', () => {
    expect(readSet('#set=x~qr.<b>.../../a.QR.pdf')).toEqual({ name: 'x', tools: ['qr', 'pdf'] })
    expect(readSet('#set=%E0%A4~qr')).toEqual({ name: '', tools: ['qr'] })
    expect(readSet('#set=x%7Eqr')).toEqual({ name: 'x', tools: ['qr'] })
    expect(readSet('#set=safe%E2%80%AEname~qr')?.name).toBe('safe name')
    expect(readSet(`#set=${'n'.repeat(500)}~qr`)?.name).toHaveLength(40)
    expect(readSet(`#set=x~${Array.from({ length: 200 }, (_, i) => `t${i}`).join('.')}`)?.tools).toHaveLength(
      MOST_SHARED,
    )
    for (const bad of ['', '#', '#set=', '#set=x', '#set=x~', '#share-tools']) expect(readSet(bad)).toBeNull()
  })
})

describe('restoring a backup', () => {
  it('joins folders with the same name and keeps both sets of short names', () => {
    const folders = mergePref('pin-folders', [work], [{ id: 'z', name: 'work', tools: ['qr', 'json'] }, exam])
    expect(folders.value).toEqual([{ ...work, tools: ['pdf', 'qr', 'json'] }, exam])
    const names = mergePref('tool-nicknames', { qr: 'q' }, { qr: 'code', pdf: 'p' })
    expect(names.value).toEqual({ qr: 'q', pdf: 'p' })
  })
})
