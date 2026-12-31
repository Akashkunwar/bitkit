import { beforeEach, describe, expect, it } from 'vitest'
import { parseBackup, restoreBackup, takeFromBackup, type Backup } from '../lib/backup'
import { mergeLocal, mergePref } from '../lib/backupMerge'
import { defaultCounters, emptyProfile } from '../lib/bizDocs'
import { db, getPref, newNote, setPref } from '../lib/db'
import { reportRows } from '../tools/settings/restoreLabels'

const backupOf = (prefs: Record<string, unknown>, more: Partial<Backup> = {}): Backup => ({
  app: 'bitkit',
  version: 2,
  exportedAt: '2026-01-01T00:00:00.000Z',
  notes: [],
  prefs: Object.entries(prefs).map(([key, value]) => ({ key, value })),
  local: {},
  ...more,
})

const work = { id: 'w', label: 'Work', secret: 'GEZDGNBVGY3TQOJQ' }
const bank = { id: 'b', label: 'Bank', secret: 'JBSWY3DPEHPK3PXP' }
const email = { id: 'e', label: 'Email', secret: 'KRSXG5CTMVRXEZLU' }

beforeEach(async () => {
  await db.notes.clear()
  await db.prefs.clear()
  localStorage.clear()
})

describe('merging a backup into a device that already has things', () => {
  it('adds the authenticator accounts, pins and pipelines this device is missing', async () => {
    const mine = { id: 'p9', name: 'Photo prep', steps: [{ toolId: 'pdf' }], createdAt: 1, runs: 0 }
    const theirs = { id: 'p1', name: 'Shrink scans', steps: [{ toolId: 'pdf' }], createdAt: 2, runs: 3 }
    await setPref('totp-accounts', [work])
    await setPref('favorites', ['json'])
    await setPref('pipelines', [mine])

    const result = await restoreBackup(
      backupOf({ 'totp-accounts': [bank, email], favorites: ['qr', 'json'], pipelines: [theirs] }),
      'merge',
    )

    expect(await getPref('totp-accounts', [])).toEqual([work, bank, email])
    expect(await getPref('favorites', [])).toEqual(['json', 'qr'])
    expect(await getPref('pipelines', [])).toEqual([mine, theirs])
    expect(result.prefsWritten).toBe(3)
    expect(reportRows(result.lines, 'added', 'en').map((row) => row.text)).toEqual([
      '2 authenticator accounts: Bank, Email',
      '1 pinned tool: QR code',
      '1 pipeline: Shrink scans',
    ])
    expect(reportRows(result.lines, 'same', 'en').map((row) => row.text)).toEqual(['1 pinned tool: JSON formatter'])
  })

  it('changes nothing the second time, and counts nothing as written', async () => {
    const file = backupOf({
      'totp-accounts': [bank],
      favorites: ['qr'],
      'tool-usage': { qr: { count: 4, last: 100 } },
      'calc-history': [{ expr: '1+1', result: 2, at: 5 }],
    })
    await setPref('totp-accounts', [work])
    await setPref('tool-usage', { qr: { count: 2, last: 300 } })
    await restoreBackup(file, 'merge')
    const once = await db.prefs.toArray()
    const again = await restoreBackup(file, 'merge')
    expect(await db.prefs.toArray()).toEqual(once)
    expect(again.prefsWritten).toBe(0)
    expect(again.lines.every((line) => line.outcome === 'same')).toBe(true)
    expect(await getPref('tool-usage', {})).toEqual({ qr: { count: 4, last: 300 } })
  })

  it('reports what stayed out instead of claiming it was written', async () => {
    await setPref('markdown-draft', 'mine')
    await setPref('tool-settings:finance', { rate: 9 })
    const result = await restoreBackup(
      backupOf({ 'markdown-draft': 'theirs', 'tool-settings:finance': { rate: 7 } }),
      'merge',
    )
    expect(await getPref('markdown-draft', '')).toBe('mine')
    expect(result.prefsWritten).toBe(0)
    expect(reportRows(result.lines, 'kept', 'en').map((row) => row.text)).toEqual([
      'Markdown draft',
      'Finance calculators settings',
    ])
  })

  it('can swap in the version that was left out, and put the old one back', async () => {
    await setPref('markdown-draft', 'mine')
    const file = backupOf({ 'markdown-draft': 'theirs', favorites: ['qr'] })
    const putBack = await takeFromBackup(file, 'markdown-draft')
    expect(await getPref('markdown-draft', '')).toBe('theirs')
    expect(await getPref('favorites', null)).toBeNull()
    await putBack()
    expect(await getPref('markdown-draft', '')).toBe('mine')
  })

  it('does not claim a swap when accounts here are in a form it cannot replace', async () => {
    await setPref('totp-accounts', { cipher: 'abc' })
    await expect(takeFromBackup(backupOf({ 'totp-accounts': [bank] }), 'totp-accounts')).rejects.toThrow()
    expect(await getPref('totp-accounts', null)).toEqual({ cipher: 'abc' })
  })

  it('says when a note here is newer than the one in the file', async () => {
    await db.notes.put({ ...newNote(), id: 'n', title: 'Shopping', body: 'new', updatedAt: 20 })
    const old = { ...newNote(), id: 'n', title: 'Shopping', body: 'old', updatedAt: 10 }
    const result = await restoreBackup(backupOf({}, { notes: [old] }), 'merge')
    expect((await db.notes.get('n'))?.body).toBe('new')
    expect(result.lines).toEqual([{ key: 'notes', outcome: 'kept', count: 1, names: ['Shopping'] }])
  })

  it('does not let an undated note in the file beat a dated one here', async () => {
    await db.notes.put({ ...newNote(), id: 'n', body: 'here', updatedAt: Date.parse('2026-06-01') })
    const json = JSON.stringify(backupOf({}, { notes: [{ id: 'n', title: 'A', body: 'file' }] as never }))
    await restoreBackup(parseBackup(json), 'merge')
    expect((await db.notes.get('n'))?.body).toBe('here')
  })
})

describe('merge rules', () => {
  const merged = (key: string, mine: unknown, theirs: unknown) => {
    const { value, lines } = mergePref(key, mine, theirs)
    return { value, outcomes: lines.map((line) => `${line.outcome} ${line.count}`) }
  }

  it('treats the same authenticator key as one account, however it was typed or named', () => {
    const typed = { id: 'x', label: 'My bank', secret: 'jbsw y3dp-ehpk 3pxp' }
    expect(merged('totp-accounts', [bank], [typed])).toEqual({ value: [bank], outcomes: ['same 1'] })
  })

  it('never lets two accounts share an id, which would delete them together', () => {
    const { value } = merged('totp-accounts', [work], [{ ...bank, id: work.id }])
    const list = value as (typeof work)[]
    expect(list.map((account) => account.label)).toEqual(['Work', 'Bank'])
    expect(new Set(list.map((account) => account.id)).size).toBe(2)
  })

  it('leaves saved accounts alone when they are in a form it does not know', () => {
    const locked = { cipher: 'abc' }
    expect(merged('totp-accounts', locked, [bank, email])).toEqual({ value: locked, outcomes: ['kept 2'] })
  })

  it('keeps this device’s pipeline when both were edited, but the higher run count', () => {
    const mine = { id: 'p', name: 'A', steps: [{ toolId: 'pdf' }], createdAt: 1, runs: 1 }
    const edited = { ...mine, steps: [{ toolId: 'json' }] }
    expect(merged('pipelines', [mine], [edited])).toEqual({ value: [mine], outcomes: ['kept 1'] })
    expect(merged('pipelines', [mine], [{ ...mine, runs: 5 }]).value).toEqual([{ ...mine, runs: 5 }])
  })

  it('uses the newer of two presets with one name, and says when there is no room', () => {
    const preset = (name: string, savedAt: number, size = 1) => ({ id: name + savedAt, name, savedAt, value: { size } })
    const mine = [preset('A', 10), ...Array.from({ length: 10 }, (_, i) => preset(`m${i}`, i))]
    const result = merged('named-presets:finance', mine, [preset('A', 20, 2), preset('old', 1), preset('new', 30)])
    const list = result.value as ReturnType<typeof preset>[]
    expect(list).toHaveLength(12)
    expect(list.find((item) => item.name === 'A')?.value).toEqual({ size: 2 })
    expect(list.some((item) => item.name === 'new')).toBe(true)
    expect(result.outcomes.sort()).toEqual(['added 1', 'full 1', 'updated 1'])
  })

  it('takes the backup when the device only holds what a tool saves on opening', () => {
    const shop = { ...emptyProfile(), name: 'Corner shop', bank: '123' }
    expect(merged('bizdocs-profile', emptyProfile(), shop).value).toEqual(shop)
    expect(merged('bizdocs-profile', shop, { ...shop, name: 'Other' })).toEqual({ value: shop, outcomes: ['kept 1'] })
    // The other way round there is nothing to bring in, so nothing to report.
    expect(merged('bizdocs-profile', shop, emptyProfile())).toEqual({ value: shop, outcomes: [] })
    const target = { date: '2027-05-01', time: '09:00', label: 'Trip' }
    expect(
      merged('timers-date-target', { date: '2027-01-01', time: '00:00', label: 'New Year' }, target).value,
    ).toEqual(target)
  })

  it('stays quiet about starting values nobody chose', () => {
    expect(merged('bizdocs-counters', undefined, defaultCounters()).outcomes).toEqual([])
    expect(merged('bizdocs-profile', emptyProfile(), emptyProfile()).outcomes).toEqual([])
    expect(mergeLocal('bitkit-theme', 'system', 'system').lines).toEqual([])
  })

  it('never moves document numbers backwards', () => {
    const at = (next: number) => ({ ...defaultCounters(), quote: { prefix: 'QT-', next } })
    expect((merged('bizdocs-counters', at(9), at(4)).value as ReturnType<typeof at>).quote.next).toBe(9)
    expect((merged('bizdocs-counters', at(1), at(4)).value as ReturnType<typeof at>).quote.next).toBe(4)
  })

  it('keeps the better typing record and the longer practice', () => {
    expect(
      merged(
        'typing-best',
        { 'time-30': { wpm: 60, acc: 98 } },
        { 'time-30': { wpm: 50, acc: 99 }, 'words-10': { wpm: 40, acc: 90 } },
      ).value,
    ).toEqual({ 'time-30': { wpm: 60, acc: 98 }, 'words-10': { wpm: 40, acc: 90 } })
  })

  it('takes a backup list when the one here was emptied or reset', () => {
    expect(merged('totp-accounts', [], [bank]).value).toEqual([bank])
    expect(merged('tool-settings:frame', null, { pad: 4 }).value).toEqual({ pad: 4 })
  })

  it('merges a list it has never heard of by id, and keeps other clashes here', () => {
    expect(merged('future-list', [{ id: 'a' }], [{ id: 'b' }, { id: 'a' }]).value).toEqual([{ id: 'a' }, { id: 'b' }])
    expect(merged('future-pair', [1, 2], [3, 4])).toEqual({ value: [1, 2], outcomes: ['kept 1'] })
  })

  it('skips damaged entries and says so', () => {
    expect(merged('totp-accounts', [work], [null, { label: 'no key' }, 7, bank])).toEqual({
      value: [work, bank],
      outcomes: ['unreadable 3', 'added 1'],
    })
    expect(merged('favorites', ['qr'], 'qr')).toEqual({ value: ['qr'], outcomes: ['unreadable 1'] })
  })

  it('keeps a theme or language chosen here, and takes the backup’s when nothing was chosen', () => {
    expect(mergeLocal('bitkit-theme', 'midnight', 'paper')).toMatchObject({ value: 'midnight', changed: false })
    expect(mergeLocal('bitkit-theme', 'system', 'paper')).toMatchObject({ value: 'paper', changed: true })
    expect(mergeLocal('bitkit-theme', 'midnight', 'system')).toEqual({ value: 'midnight', changed: false, lines: [] })
    expect(mergeLocal('bitkit-language', 'hi', 'en')).toMatchObject({ value: 'hi', changed: false })
    expect(mergeLocal('bitkit-language', 'en', 'hi')).toMatchObject({ value: 'hi', changed: true })
  })
})

describe('replacing', () => {
  it('writes the file exactly, except lists that would crash a tool', async () => {
    await setPref('totp-accounts', [work])
    const result = await restoreBackup(backupOf({ 'totp-accounts': [bank], favorites: 'broken' }), 'replace')
    expect(await getPref('totp-accounts', [])).toEqual([bank])
    expect(await getPref('favorites', null)).toBeNull()
    expect(result.prefsWritten).toBe(1)
    expect(reportRows(result.lines, 'unreadable', 'en')).toHaveLength(1)
  })
})
