import { useCallback, useEffect, useRef, useState } from 'react'
import { watchPref } from '../../lib/db'
import {
  accountKey,
  fits,
  isLocked,
  LockError,
  openAccounts,
  TOTP_KEY,
  type Account,
  type AccountKey,
} from '../../lib/totpLock'
import { accountsIn, asList, changeAccounts, forgetAccounts, readAccounts } from '../../lib/totpStore'

const IDLE_MS = 5 * 60_000

export type LockState =
  | 'loading'
  /** Saved as they are. */
  | 'plain'
  /** Under a passphrase that has not been typed yet. */
  | 'locked'
  /** Under a passphrase, and open in this page. */
  | 'open'

/** The saved accounts of this browser. The key to locked ones is dropped after a while without use, and on leaving. */
export function useAccounts() {
  const [state, setState] = useState<LockState>('loading')
  const [accounts, setAccounts] = useState<Account[]>([])
  const [count, setCount] = useState(0)
  const key = useRef<AccountKey | null>(null)
  const latest = useRef(0)

  const show = useCallback(async (stored: unknown) => {
    const turn = (latest.current += 1)
    if (!isLocked(stored)) {
      key.current = null
      setAccounts(asList(stored))
      setState('plain')
      return
    }
    setCount(stored.count)
    try {
      const list = await accountsIn(stored, key.current)
      if (turn !== latest.current) return
      setAccounts(list)
      setState('open')
    } catch {
      if (turn !== latest.current) return
      // Another tab set a different passphrase.
      key.current = null
      setAccounts([])
      setState('locked')
    }
  }, [])

  // Follows every open tab, so a key added in one shows its codes in the others.
  useEffect(() => watchPref<unknown>(TOTP_KEY, [], (stored) => void show(stored)), [show])

  const lock = useCallback(() => {
    latest.current += 1
    key.current = null
    setAccounts([])
    setState('locked')
  }, [])

  useEffect(() => {
    if (state !== 'open') return
    let last = Date.now()
    const used = () => {
      last = Date.now()
    }
    // Compared with the clock, because timers stand still while a phone sleeps.
    const check = () => {
      if (Date.now() - last >= IDLE_MS) lock()
    }
    const events = ['pointerdown', 'keydown'] as const
    // First in line, so that the press that wakes a sleeping page does not count as use before the check.
    const wake = () => {
      check()
      used()
    }
    events.forEach((name) => window.addEventListener(name, wake, true))
    document.addEventListener('visibilitychange', check)
    const timer = window.setInterval(check, 5_000)
    return () => {
      events.forEach((name) => window.removeEventListener(name, wake, true))
      document.removeEventListener('visibilitychange', check)
      window.clearInterval(timer)
    }
  }, [state, lock])

  const unlock = useCallback(
    async (passphrase: string) => {
      const stored = await readAccounts()
      if (!isLocked(stored)) return show(stored)
      const made = await accountKey(passphrase, stored)
      await openAccounts(stored, made)
      key.current = made
      return show(stored)
    },
    [show],
  )

  const change = useCallback(async (edit: (list: Account[]) => Account[]) => {
    setAccounts(await changeAccounts(key.current, edit))
  }, [])

  /** Sets, changes or, with null, takes off the passphrase. */
  const setPassphrase = useCallback(
    async (passphrase: string | null) => {
      const old = key.current
      const next = passphrase === null ? null : await accountKey(passphrase)
      if (isLocked(await readAccounts()) && !old) throw new LockError('locked')
      // Known before it is written, or the page would lock itself on hearing of the change.
      key.current = next
      try {
        await changeAccounts(old, (list) => list, next)
      } catch (err) {
        key.current = old
        throw err
      }
      await show(await readAccounts())
    },
    [show],
  )

  /** True when this is the passphrase in use. Asked again before it is changed or taken off. */
  const check = useCallback(async (passphrase: string) => {
    const stored = await readAccounts()
    if (!isLocked(stored)) return true
    try {
      const made = await accountKey(passphrase, stored)
      await openAccounts(stored, made)
      return fits(made, stored)
    } catch {
      return false
    }
  }, [])

  return { state, accounts, count, lock, unlock, change, setPassphrase, check, forget: forgetAccounts }
}
