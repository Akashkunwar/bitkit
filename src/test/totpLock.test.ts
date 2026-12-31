import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createBackup, privateItems, restoreBackup, takeFromBackup, type Backup } from '../lib/backup'
import { mergePref } from '../lib/backupMerge'
import { db, getPref, setPref } from '../lib/db'
import { accountKey, isLocked, lockAccounts, openAccounts, TOTP_KEY, type AccountKey } from '../lib/totpLock'
import { accountsIn, changeAccounts, forgetAccounts, readAccounts } from '../lib/totpStore'

const work = { id: 'w', label: 'Work', secret: 'GEZDGNBVGY3TQOJQ' }
// A field another version may add must survive locking.
const bank = { id: 'b', label: 'बैंक', secret: 'JBSWY3DPEHPK3PXP', digits: 8 }
const quick = { salt: btoa('0123456789abcdef'), iterations: 10_000 }

let key: AccountKey
let other: AccountKey
beforeAll(async () => {
  key = await accountKey('four plain garden words', quick)
  other = await accountKey('something else', { ...quick, salt: btoa('fedcba9876543210') })
})
beforeEach(async () => {
  await db.notes.clear()
  await db.prefs.clear()
})

describe('accounts under a passphrase', () => {
  it('hides every name and secret, and opens again whole', async () => {
    const lock = await lockAccounts([work, bank], key)
    const stored = JSON.stringify(lock)
    for (const word of [work.secret, bank.secret, 'Work', 'बैंक']) expect(stored).not.toContain(word)
    expect(isLocked(JSON.parse(stored))).toBe(true)
    expect(lock.count).toBe(2)
    expect(await openAccounts(JSON.parse(stored), key)).toEqual([work, bank])
  })

  it('stays shut with another passphrase, or after a change to any part', async () => {
    const lock = await lockAccounts([work], key)
    const wrong = await accountKey('Four plain garden words', lock)
    await expect(openAccounts(lock, wrong)).rejects.toMatchObject({ kind: 'passphrase' })
    await expect(openAccounts({ ...lock, count: 5 }, key)).rejects.toMatchObject({ kind: 'passphrase' })
  })

  it('opens however an accented letter was typed', async () => {
    const composed = await accountKey('caf\u00e9 garden', quick)
    const lock = await lockAccounts([work], composed)
    expect(await openAccounts(lock, await accountKey('cafe\u0301 garden', lock))).toEqual([work])
  })

  it('uses a new salt for each passphrase and a new vector for each save', async () => {
    const [a, b] = [await accountKey('one two three'), await accountKey('one two three')]
    expect(a.salt).not.toBe(b.salt)
    expect(a.iterations).toBeGreaterThanOrEqual(600_000)
    expect((await lockAccounts([work], key)).iv).not.toBe((await lockAccounts([work], key)).iv)
  })

  it('takes nothing else for a lock', () => {
    for (const value of [
      null,
      [],
      { cipher: 'abc' },
      { locked: 1, count: 1, iterations: 1e12, salt: 'a', iv: 'a', data: 'a' },
    ])
      expect(isLocked(value)).toBe(false)
  })
})

describe('changing saved accounts', () => {
  it('locks, adds, changes the passphrase and takes it off without losing one', async () => {
    await setPref(TOTP_KEY, [work])
    await changeAccounts(null, (list) => list, key)
    expect(isLocked(await readAccounts())).toBe(true)
    await changeAccounts(key, (list) => [...list, bank])
    await changeAccounts(key, (list) => list, other)
    await expect(accountsIn(await readAccounts(), key)).rejects.toMatchObject({ kind: 'locked' })
    await changeAccounts(other, (list) => list, null)
    expect(await readAccounts()).toEqual([work, bank])
  })

  it('refuses to change locked accounts without the key', async () => {
    const lock = await lockAccounts([work], key)
    await setPref(TOTP_KEY, lock)
    await expect(changeAccounts(null, () => [])).rejects.toMatchObject({ kind: 'locked' })
    expect(await readAccounts()).toEqual(lock)
  })

  it('keeps accounts added by two tabs at the same moment', async () => {
    await setPref(TOTP_KEY, await lockAccounts([], key))
    const add = (id: string) => changeAccounts(key, (list) => [...list, { ...work, id }])
    await Promise.all(['1', '2', '3'].map(add))
    const ids = (await accountsIn(await readAccounts(), key)).map((account) => account.id)
    expect(ids.sort()).toEqual(['1', '2', '3'])
  })

  it('puts forgotten accounts back, but never over new ones', async () => {
    const lock = await lockAccounts([work], key)
    await setPref(TOTP_KEY, lock)
    const putBack = await forgetAccounts()
    expect(await readAccounts()).toEqual([])
    expect(await putBack()).toBe(true)
    expect(await readAccounts()).toEqual(lock)
    const again = await forgetAccounts()
    await setPref(TOTP_KEY, [bank])
    expect(await again()).toBe(false)
    expect(await readAccounts()).toEqual([bank])
  })
})

describe('locked accounts and backups', () => {
  const backupOf = (value: unknown): Backup => ({
    app: 'bitkit',
    version: 2,
    exportedAt: '2026-01-01T00:00:00.000Z',
    notes: [],
    prefs: [{ key: TOTP_KEY, value }],
    local: {},
  })

  it('counts them, and still leaves them out of a plain backup', async () => {
    await setPref(TOTP_KEY, await lockAccounts([work, bank], key))
    expect(await privateItems()).toMatchObject([{ key: TOTP_KEY, count: 2 }])
    expect((await createBackup()).prefs.some((row) => row.key === TOTP_KEY)).toBe(false)
  })

  it('brings them to a new device, still locked', async () => {
    const lock = await lockAccounts([work, bank], key)
    const { lines } = await restoreBackup(backupOf(lock), 'merge')
    expect(lines).toMatchObject([{ outcome: 'added', count: 2 }])
    expect(await accountsIn(await getPref(TOTP_KEY, null), key)).toEqual([work, bank])
    expect((await restoreBackup(backupOf(lock), 'merge')).lines).toMatchObject([{ outcome: 'same', count: 2 }])
  })

  it('never writes over accounts on this device by itself, in either direction', async () => {
    const lock = await lockAccounts([bank], key)
    expect(mergePref(TOTP_KEY, [work], lock)).toMatchObject({ value: [work], lines: [{ outcome: 'kept', count: 1 }] })
    expect(mergePref(TOTP_KEY, lock, [work, bank])).toMatchObject({
      value: lock,
      lines: [{ outcome: 'kept', count: 2 }],
    })
    await setPref(TOTP_KEY, [work])
    const putBack = await takeFromBackup(backupOf(lock), TOTP_KEY)
    expect(await readAccounts()).toEqual(lock)
    await putBack()
    expect(await readAccounts()).toEqual([work])
  })
})
