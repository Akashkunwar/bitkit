import { beforeEach, describe, expect, it } from 'vitest'
import {
  createBackup,
  isLockedBackup,
  lockedBackupBlob,
  openLockedBackup,
  parseBackup,
  privateItems,
  restoreBackup,
  wipeEverything,
} from '../lib/backup'
import { backupIsDue, isDue, noteBackup, readBackupState, remindLater, setReminder } from '../lib/backupState'
import { db, getPref, setPref } from '../lib/db'
import { goesInBackup, PRIVATE_KEYS } from '../lib/deviceData'
import { lowerIsBetter, mergeGameValue } from '../lib/gameMerge'

const SECRET = 'JBSWY3DPEHPK3PXP'
const account = { id: 'a', issuer: 'Example', label: 'me', secret: SECRET, digits: 6, period: 30, algorithm: 'SHA1' }
const DAY = 86_400_000

/** jsdom blobs cannot be read directly. */
const bytesOf = (blob: Blob) =>
  new Promise<Uint8Array>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer))
    reader.onerror = () => reject(reader.error)
    reader.readAsArrayBuffer(blob)
  })

const again = (backup: unknown) => parseBackup(JSON.stringify(backup))

beforeEach(async () => {
  await db.notes.clear()
  await db.prefs.clear()
  localStorage.clear()
  sessionStorage.clear()
})

describe('what a backup holds', () => {
  it('takes game scores, playground code and the live clock', async () => {
    localStorage.setItem('bitkit.game.stack.best', '1234')
    localStorage.setItem('bitkit.playground.v1', '{"html":"<p>mine</p>","css":"","js":""}')
    localStorage.setItem('bitkit-live-clock', '{"zones":["Asia/Kolkata"]}')
    localStorage.setItem('somebody-else', 'no')
    const { local } = again(await createBackup())
    expect(Object.keys(local).sort()).toEqual(['bitkit-live-clock', 'bitkit.game.stack.best', 'bitkit.playground.v1'])
  })

  it('leaves out what is only true of this browser', () => {
    expect(goesInBackup('bitkit-cdn-engines')).toBe(false)
    expect(goesInBackup('bitkit-install-dismissed')).toBe(false)
    expect(goesInBackup('bitkit-theme')).toBe(true)
    expect(goesInBackup('token')).toBe(false)
  })

  it('leaves secrets out of a plain file, and says so in the file', async () => {
    await setPref('totp-accounts', [account])
    expect((await privateItems()).map((line) => line.key)).toEqual(['totp-accounts'])
    const plain = await createBackup()
    expect(JSON.stringify(plain)).not.toContain(SECRET)
    expect(plain.leftOut).toEqual(['totp-accounts'])
    expect(JSON.stringify(await createBackup({ withPrivate: true }))).toContain(SECRET)
  })

  it('leaves out signatures and a remembered body, but not the choice of units', async () => {
    const signature = {
      id: 's',
      kind: 'signature',
      dataUrl: 'data:image/png;base64,AAAA',
      width: 9,
      height: 9,
      made: 1,
    }
    await setPref('pdf-signatures', [signature])
    await setPref('tool-settings:health', { units: 'imperial', body: null })
    const { prefs, leftOut } = await createBackup()
    expect(leftOut).toEqual(['pdf-signatures'])
    expect(prefs.map((row) => row.key)).toEqual(['tool-settings:health'])
    await setPref('tool-settings:health', { units: 'imperial', body: { texts: { kg: '61.374' }, sex: 'female' } })
    const second = await createBackup()
    expect(second.leftOut).toEqual(['pdf-signatures', 'tool-settings:health'])
    expect(JSON.stringify(second)).not.toContain('61.374')
    expect((await createBackup({ withPrivate: true })).prefs).toHaveLength(2)
  })

  it('says nothing about secrets when there are none', async () => {
    expect((await createBackup()).leftOut).toBeUndefined()
  })
})

describe('a backup with a password', () => {
  it('opens with the password and holds the secrets', async () => {
    await setPref('totp-accounts', [account])
    const blob = await lockedBackupBlob(await createBackup({ withPrivate: true }), 'four odd green lamps', {
      iterations: 10_000,
    })
    const bytes = await bytesOf(blob)
    expect(isLockedBackup(bytes)).toBe(true)
    expect(new TextDecoder().decode(bytes)).not.toContain(SECRET)
    await expect(openLockedBackup(bytes, 'wrong')).rejects.toMatchObject({ kind: 'password' })
    const opened = await openLockedBackup(bytes, 'four odd green lamps')
    expect(opened.prefs.find((row) => row.key === 'totp-accounts')?.value).toEqual([account])
  })

  it('does not take a plain file for a locked one', async () => {
    expect(isLockedBackup(new TextEncoder().encode(JSON.stringify(await createBackup())))).toBe(false)
  })
})

describe('Replace', () => {
  it('keeps the secrets the file says it has no copy of', async () => {
    await setPref('totp-accounts', [account])
    const plain = again(await createBackup())
    const { lines } = await restoreBackup(plain, 'replace')
    expect(await getPref('totp-accounts', null)).toEqual([account])
    expect(lines.find((line) => line.key === 'totp-accounts')?.outcome).toBe('kept')
  })

  it('keeps scores when the file is too old to hold any', async () => {
    localStorage.setItem('bitkit.game.stack.best', '50')
    const { allLocal: _, ...old } = await createBackup()
    await restoreBackup(again({ ...old, local: {} }), 'replace')
    expect(localStorage.getItem('bitkit.game.stack.best')).toBe('50')
  })

  it('clears scores that are not in a file that would have had them', async () => {
    const empty = again(await createBackup())
    localStorage.setItem('bitkit.game.stack.best', '50')
    await restoreBackup(empty, 'replace')
    expect(localStorage.getItem('bitkit.game.stack.best')).toBeNull()
  })

  it('leaves the date of the last backup and its folder alone', async () => {
    await noteBackup(5)
    const backup = again(await createBackup())
    expect(backup.prefs.some((row) => row.key.startsWith('device:'))).toBe(false)
    await restoreBackup(backup, 'replace')
    expect((await readBackupState()).at).toBe(5)
  })
})

describe('merging game scores', () => {
  it('keeps the better best, whichever way round the game counts', () => {
    expect(lowerIsBetter('stack')).toBe(false)
    expect(lowerIsBetter('mines.expert')).toBe(true)
    expect(mergeGameValue('bitkit.game.stack.best', 10, 20)).toBe(20)
    expect(mergeGameValue('bitkit.game.mines.expert.best', 90, 60)).toBe(60)
  })

  it('takes the device value over one it cannot read', async () => {
    localStorage.setItem('bitkit.game.stack.best', '10')
    const backup = again({ ...(await createBackup()), local: { 'bitkit.game.stack.best': '"many"' } })
    const { lines } = await restoreBackup(backup, 'merge')
    expect(localStorage.getItem('bitkit.game.stack.best')).toBe('10')
    expect(lines).toContainEqual({ key: 'bitkit.game.stack.best', outcome: 'unreadable', count: 1, names: [] })
  })
})

describe('clearing everything', () => {
  it('removes every BitKit value and nothing of anybody else', async () => {
    await db.notes.put({ id: 'n', title: 'a', body: 'b', pinned: false, updatedAt: 1 })
    for (const key of PRIVATE_KEYS) await setPref(key, [1])
    await noteBackup()
    for (const key of ['bitkit-theme', 'bitkit.game.stack.best', 'bitkit.playground.v1', 'bitkit-cdn-engines', 'other'])
      localStorage.setItem(key, 'x')
    sessionStorage.setItem('bitkit-draft:tree', '"{}"')
    await wipeEverything()
    expect(Object.keys(localStorage)).toEqual(['other'])
    expect(Object.keys(sessionStorage)).toEqual([])
    expect([await db.notes.count(), await db.prefs.count()]).toEqual([0, 0])
  })
})

describe('the monthly reminder', () => {
  it('waits a month from the first thing worth keeping', async () => {
    expect(await backupIsDue(0)).toBeNull()
    expect((await readBackupState()).since).toBeNull()
    await db.notes.put({ id: 'n', title: 'a', body: 'b', pinned: false, updatedAt: 1 })
    expect(await backupIsDue(1 * DAY)).toBeNull()
    expect(await backupIsDue(30 * DAY)).toBeNull()
    expect(await backupIsDue(31 * DAY)).not.toBeNull()
  })

  it('starts again after a backup or "Next month", and can be turned off', async () => {
    await db.notes.put({ id: 'n', title: 'a', body: 'b', pinned: false, updatedAt: 1 })
    await noteBackup(0)
    expect(await backupIsDue(29 * DAY)).toBeNull()
    expect((await backupIsDue(30 * DAY))?.at).toBe(0)
    await remindLater(30 * DAY)
    expect(await backupIsDue(59 * DAY)).toBeNull()
    expect(await backupIsDue(60 * DAY)).not.toBeNull()
    await setReminder(false)
    expect(await backupIsDue(90 * DAY)).toBeNull()
  })

  it('never fires without a starting date', () => {
    expect(isDue({ at: null, since: null, remind: true }, 1e15)).toBe(false)
  })
})
