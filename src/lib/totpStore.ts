import { getPref, updatePref } from './db'
import {
  fits,
  isLocked,
  lockAccounts,
  LockError,
  openAccounts,
  TOTP_KEY,
  type Account,
  type AccountKey,
} from './totpLock'

/** Reads and writes the stored accounts, locked or not. */

export const readAccounts = () => getPref<unknown>(TOTP_KEY, [])

export const asList = (value: unknown): Account[] => (Array.isArray(value) ? (value as Account[]) : [])

/** The accounts in a stored value. Throws a LockError when `key` is not the one for it. */
export async function accountsIn(stored: unknown, key: AccountKey | null): Promise<Account[]> {
  if (!isLocked(stored)) return asList(stored)
  if (!key || !fits(key, stored)) throw new LockError('locked')
  return openAccounts(stored, key)
}

/** Encrypting cannot happen inside a database transaction, so the write only goes ahead if nothing changed meanwhile. */
async function swap(before: unknown, after: unknown): Promise<boolean> {
  let done = false
  await updatePref<unknown>(TOTP_KEY, [], (now) => {
    done = JSON.stringify(now) === JSON.stringify(before)
    return done ? after : now
  })
  return done
}

/**
 * Changes the stored accounts themselves, never a tab's copy of them, so that
 * an account added in another tab is not lost. `next` locks them with another
 * key, or with none when it is null.
 */
export async function changeAccounts(
  key: AccountKey | null,
  change: (list: Account[]) => Account[],
  next: AccountKey | null | undefined = undefined,
): Promise<Account[]> {
  for (let tries = 0; tries < 8; tries += 1) {
    const before = await readAccounts()
    const list = change(await accountsIn(before, key))
    const target = next === undefined ? (isLocked(before) ? key : null) : next
    if (await swap(before, target ? await lockAccounts(list, target) : list)) return list
  }
  throw new LockError('busy')
}

/** For a forgotten passphrase. Returns a function that puts the locked accounts back, unless new ones were added. */
export async function forgetAccounts(): Promise<() => Promise<boolean>> {
  const before = await readAccounts()
  await updatePref<unknown>(TOTP_KEY, [], () => [])
  return () => swap([], before)
}
