import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createBackup, wipeEverything } from '../lib/backup'
import {
  clearResults,
  deleteOld,
  KEPT_FOR_MS,
  keepSaved,
  keepShown,
  LARGEST_TOTAL,
  MOST_KEPT,
  NEVER_KEPT,
  replacedBy,
  tooMany,
  watchResults,
  type KeptResult,
} from '../lib/recentResults'
import { keepsResults, setKeepsResults } from '../lib/resultKeeper'
import { getTool } from '../registry'

const all = () =>
  new Promise<KeptResult[]>((resolve, reject) => {
    const stop = watchResults(
      (list) => {
        resolve(list)
        queueMicrotask(() => stop())
      },
      () => reject(new Error('no store')),
    )
  })
const result = (over: Partial<KeptResult>): KeptResult => ({
  id: 'a',
  toolId: 'json',
  at: 1000,
  saved: false,
  size: 10,
  data: 'x',
  ...over,
})

describe('which results go', () => {
  const now = 10 * KEPT_FOR_MS
  it('drops them after a day, and any from a clock that was wrong', () => {
    const list = [
      result({ id: 'new', at: now - 1000 }),
      result({ id: 'old', at: now - KEPT_FOR_MS }),
      result({ id: 'future', at: now + KEPT_FOR_MS }),
    ]
    expect(tooMany(list, now).sort()).toEqual(['future', 'old'])
  })
  it('keeps the newest when there are too many or they are too big', () => {
    const many = Array.from({ length: MOST_KEPT + 3 }, (_, i) => result({ id: String(i), at: now - i }))
    expect(tooMany(many, now)).toEqual([40, 41, 42].map(String))
    const big = [0, 1, 2].map((i) => result({ id: String(i), at: now - i, size: LARGEST_TOTAL / 2 }))
    expect(tooMany(big, now)).toEqual(['2'])
  })
  it('replaces a result that is still being changed, but not an earlier download', () => {
    const next = result({ id: 'next', at: 2000 })
    expect(
      replacedBy(next, [result({}), result({ id: 'b', saved: true }), result({ id: 'c', toolId: 'csv' })]),
    ).toEqual(['a'])
  })
})

describe('keeping results', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => clearResults())

  it('is off until it is switched on', async () => {
    expect(keepsResults()).toBe(false)
    await keepShown('json', undefined, '{"a":1}')
    expect(await all()).toEqual([])
  })

  it('keeps text and downloads, and nothing from tools for secrets', async () => {
    setKeepsResults(true)
    await keepShown('json', undefined, '{"a":1}')
    await keepShown('json', undefined, '{"a":2}')
    await keepSaved('/hi/qr', new Blob(['png']), 'qr.png')
    await keepSaved('/recent-results', new Blob(['png']), 'again.png')
    await keepShown('password', undefined, 'hunter2')
    await keepShown('qr', undefined, 'WIFI:T:WPA;S:Home;P:hunter2;;')
    await keepSaved('/authenticator', new Blob(['key']), 'codes.txt')
    const list = await all()
    expect(list.map(({ toolId, name, data }) => [toolId, name ?? data]).sort()).toEqual([
      ['json', '{"a":2}'],
      ['qr', 'qr.png'],
    ])
    await deleteOld()
    expect(await all()).toHaveLength(2)
  })

  it('stays out of backups and goes with everything else', async () => {
    setKeepsResults(true)
    await keepShown('json', undefined, 'private words')
    const backup = JSON.stringify(await createBackup({ withPrivate: true }))
    expect(backup).not.toContain('private words')
    expect(backup).not.toContain('bitkit-keep-results')
    await wipeEverything()
    expect(await all()).toEqual([])
    expect(keepsResults()).toBe(false)
  })

  it('names tools that exist', () => {
    for (const id of NEVER_KEPT) expect(getTool(id), id).toBeDefined()
  })
})
