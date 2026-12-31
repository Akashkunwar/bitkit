import { deriveKey, ITERATIONS } from './fileCrypt'

/**
 * Authenticator accounts under a passphrase, with the same key and cipher as
 * Encrypt file. Only the number of accounts can be read without it. The key
 * lives in the open page and nowhere else, so a lost passphrase cannot be
 * recovered.
 */

export const TOTP_KEY = 'totp-accounts'
export const PASSPHRASE_MIN = 8

export type Account = {
  id: string
  label: string
  secret: string
  /** How the codes are made. Left out for the standard: SHA1, six digits, thirty seconds. */
  algorithm?: string
  digits?: number
  period?: number
}

export type LockedAccounts = {
  locked: 1
  count: number
  iterations: number
  /** Base64, as are `iv` and `data`: a backup is JSON. */
  salt: string
  iv: string
  data: string
}

export type AccountKey = { key: CryptoKey; salt: string; iterations: number }

export class LockError extends Error {
  /** `passphrase` also covers a value that was changed after it was locked: the cipher cannot tell those apart. */
  readonly kind: 'passphrase' | 'locked' | 'busy'
  constructor(kind: LockError['kind']) {
    super(kind)
    this.name = 'LockError'
    this.kind = kind
  }
}

const SALT_SIZE = 16
const IV_SIZE = 12

const toBase64 = (bytes: Uint8Array) => btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''))
const fromBase64 = (text: string) => Uint8Array.from(atob(text), (char) => char.charCodeAt(0))

export function isLocked(value: unknown): value is LockedAccounts {
  if (!value || typeof value !== 'object') return false
  const { locked, count, iterations, salt, iv, data } = value as Record<string, unknown>
  return (
    locked === 1 &&
    Number.isInteger(count) &&
    // A doctored backup must not be able to hang the page.
    Number.isInteger(iterations) &&
    (iterations as number) >= 10_000 &&
    (iterations as number) <= 10_000_000 &&
    [salt, iv, data].every((part) => typeof part === 'string' && /^[A-Za-z0-9+/]+={0,2}$/.test(part))
  )
}

/** The count and the settings of the key are sealed as well, so nobody can change them unnoticed. */
const sealed = (count: number, iterations: number, salt: string) =>
  new TextEncoder().encode(`${TOTP_KEY}|1|${count}|${iterations}|${salt}`) as BufferSource

/** One accented letter can be typed in two ways; both must open the same lock. */
const normal = (passphrase: string) => passphrase.normalize('NFC')

/** A new key for `passphrase`, or the one that fits `lock`. Slow on purpose. */
export async function accountKey(
  passphrase: string,
  lock: Pick<LockedAccounts, 'salt' | 'iterations'> = {
    salt: toBase64(crypto.getRandomValues(new Uint8Array(SALT_SIZE))),
    iterations: ITERATIONS,
  },
): Promise<AccountKey> {
  const { salt, iterations } = lock
  return { key: await deriveKey(normal(passphrase), fromBase64(salt), iterations), salt, iterations }
}

export const fits = (key: AccountKey, lock: LockedAccounts) =>
  key.salt === lock.salt && key.iterations === lock.iterations

export async function lockAccounts(
  accounts: readonly Account[],
  { key, salt, iterations }: AccountKey,
): Promise<LockedAccounts> {
  const iv = crypto.getRandomValues(new Uint8Array(IV_SIZE))
  const plain = new TextEncoder().encode(JSON.stringify(accounts))
  const data = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource, additionalData: sealed(accounts.length, iterations, salt) },
    key,
    plain as BufferSource,
  )
  return {
    locked: 1,
    count: accounts.length,
    iterations,
    salt,
    iv: toBase64(iv),
    data: toBase64(new Uint8Array(data)),
  }
}

export async function openAccounts(lock: LockedAccounts, { key }: AccountKey): Promise<Account[]> {
  try {
    const plain = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: fromBase64(lock.iv) as BufferSource,
        additionalData: sealed(lock.count, lock.iterations, lock.salt),
      },
      key,
      fromBase64(lock.data) as BufferSource,
    )
    return JSON.parse(new TextDecoder().decode(plain)) as Account[]
  } catch {
    throw new LockError('passphrase')
  }
}
