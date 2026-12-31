import { useEffect, useRef, useSyncExternalStore } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

/**
 * A link that opens a tool with the same text and settings in it.
 *
 * What was typed goes after the # of the address. Browsers never send that part
 * to a server; it travels only with the link itself. It is taken out of the
 * address bar as soon as it has been read, so it does not stay in the history.
 */

type Plain = string | number | boolean
export type ShareValue = Plain | null | string[] | number[] | string[][] | { [name: string]: Plain }
export type ShareField<T> = readonly [
  value: T,
  set: (value: T) => void,
  /** The choices the tool knows, or a test. A link can be written by anyone. */
  allowed?: readonly T[] | ((value: T) => boolean),
]
export type AnyField = ShareField<ShareValue>

const PREFIX = '#share='
/** Chat apps and mail cut long links. */
export const LONG_LINK = 4_000
/** Beyond this browsers themselves give up. */
export const MAX_LINK = 60_000
/** A tiny link can unpack to something enormous. */
const MAX_UNPACKED = 3_000_000

function toBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (let at = 0; at < bytes.length; at += 0x8000) binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000))
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
  const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(binary, (letter) => letter.charCodeAt(0))
}

async function through(bytes: Uint8Array<ArrayBuffer>, step: GenericTransformStream): Promise<Uint8Array> {
  const writer = step.writable.getWriter()
  // Damaged input fails both ends. The reader below reports it.
  const quiet = () => undefined
  writer.write(bytes).catch(quiet)
  writer.close().catch(quiet)
  const reader = step.readable.getReader() as ReadableStreamDefaultReader<Uint8Array>
  const parts: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.length
    if (size > MAX_UNPACKED) {
      void reader.cancel().catch(() => undefined)
      throw new Error('too large')
    }
    parts.push(value)
  }
  const out = new Uint8Array(size)
  let at = 0
  for (const part of parts) {
    out.set(part, at)
    at += part.length
  }
  return out
}

/** `z` is squeezed, `p` is plain for browsers that cannot squeeze. */
export async function packShare(values: Record<string, ShareValue>): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(values))
  if (typeof CompressionStream !== 'undefined') {
    try {
      const small = await through(bytes, new CompressionStream('deflate-raw'))
      if (small.length < bytes.length) return `z${toBase64Url(small)}`
    } catch {
      /* An older browser knows CompressionStream but not this kind. */
    }
  }
  return `p${toBase64Url(bytes)}`
}

/** Null when the link is damaged or cut short. */
export async function unpackShare(packed: string): Promise<Record<string, unknown> | null> {
  try {
    const bytes = fromBase64Url(packed.slice(1))
    if (bytes.length > MAX_UNPACKED) return null
    const plain = packed[0] === 'z' ? await through(bytes, new DecompressionStream('deflate-raw')) : bytes
    if (packed[0] !== 'z' && packed[0] !== 'p') return null
    const value: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(plain))
    return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null
  } catch {
    return null
  }
}

export async function shareLinkFor(values: Record<string, ShareValue>, address: string): Promise<string> {
  return address.replace(/#.*$/, '') + PREFIX + (await packShare(values))
}

function sameShape(value: unknown, sample: ShareValue): boolean {
  if (sample === null) return value === null || typeof value !== 'object'
  if (Array.isArray(sample)) {
    if (!Array.isArray(value)) return false
    const kind = Array.isArray(sample[0]) ? 'row' : typeof (sample[0] ?? '')
    return value.every((item) =>
      kind === 'row' ? Array.isArray(item) && item.every((cell) => typeof cell === 'string') : typeof item === kind,
    )
  }
  if (typeof sample === 'object') {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false
    return Object.entries(sample).every(([key, part]) => sameShape((value as Record<string, unknown>)[key], part))
  }
  return typeof value === typeof sample && (typeof value !== 'number' || Number.isFinite(value))
}

/** Hands each usable part of a link to the tool, and says whether there was any. */
export function applyShare(found: Record<string, unknown>, fields: Record<string, AnyField>): boolean {
  let used = false
  for (const [name, [now, set, allowed]] of Object.entries(fields)) {
    if (!Object.hasOwn(found, name)) continue
    let value = found[name] as ShareValue
    if (!sameShape(value, now)) continue
    if (now && typeof now === 'object' && !Array.isArray(now)) {
      const given = value as { [name: string]: Plain }
      value = Object.fromEntries(Object.keys(now).map((key) => [key, given[key]]))
    }
    if (typeof allowed === 'function' ? !allowed(value) : allowed && !allowed.includes(value)) continue
    set(value)
    used = true
  }
  return used
}

// --- what looks like a secret ---

export type SecretKind = 'key' | 'token' | 'password' | 'card' | 'email'

function passesLuhn(digits: string): boolean {
  let sum = 0
  for (let at = 0; at < digits.length; at++) {
    let digit = Number(digits[digits.length - 1 - at])
    if (at % 2) digit = digit > 4 ? digit * 2 - 9 : digit * 2
    sum += digit
  }
  return sum % 10 === 0
}

/** Things people regret putting in a link. It can miss some, so the general warning is always shown as well. */
export function findSecrets(text: string): SecretKind[] {
  const found: SecretKind[] = []
  if (
    /-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(text) ||
    /\b(AKIA|ASIA)[0-9A-Z]{16}\b/.test(text) ||
    /\b(sk|pk|rk)[-_](live|test|proj|ant)?[-_]?[A-Za-z0-9_-]{16,}/.test(text) ||
    /\b(gh[pousr]_[A-Za-z0-9]{20,}|github_pat_\w{20,}|xox[abpr]-[\w-]{10,}|AIza[\w-]{30,})/.test(text)
  )
    found.push('key')
  if (/\beyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]*/.test(text) || /\bbearer\s+[\w.~+/-]{16,}/i.test(text)) found.push('token')
  if (
    /(?:pass(?:word|wd|phrase)?|secret|api[_-]?key|access[_-]?token|auth[_-]?token)["']?\s*[:=]\s*["']?[^\s"',;&]{4,}/i.test(
      text,
    ) ||
    /\b[a-z][a-z\d+.-]*:\/\/[^\s/:@]+:[^\s/@]+@/i.test(text)
  )
    found.push('password')
  for (const [digits] of text.matchAll(/(?<!\d)(?:\d[ -]?){12,18}\d(?!\d)/g)) {
    const plain = digits.replace(/\D/g, '')
    if (/^[3-6]/.test(plain) && passesLuhn(plain)) {
      found.push('card')
      break
    }
  }
  if (/[\w.+-]+@[\w-]+\.[a-z]{2,}/i.test(text)) found.push('email')
  return found
}

// --- the tool on the page ---

type Source = { read: () => Record<string, ShareValue> }

let sources: readonly Source[] = []
/** The page that was opened from such a link. */
let arrival: { path: string; hash: string; state: 'opened' | 'broken' } | null = null
const listeners = new Set<() => void>()

function change(run: () => void): void {
  run()
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** True while the open tool can put its text and settings in a link. */
export const useCanShareInput = () =>
  useSyncExternalStore(
    subscribe,
    () => sources.length > 0,
    () => false,
  )

export const useShareArrival = () =>
  useSyncExternalStore(
    subscribe,
    () => arrival,
    () => null,
  )

export function dismissShareArrival(): void {
  if (arrival) change(() => (arrival = null))
}

/** What the open tool holds now. */
export function sharedValues(): Record<string, ShareValue> {
  return Object.assign({}, ...sources.map((source) => source.read())) as Record<string, ShareValue>
}

/** For the third part of a field: a number from a link has to be one the tool itself allows. */
export const within = (low: number, high: number) => (value: number) => value >= low && value <= high

/**
 * Lets the link button in the title carry what is in the tool. Name each piece
 * once and never change the name, or older links stop working.
 *
 *     useShareLink({ text: [text, setText], indent: [indent, setIndent, ['2', '4', 'tab']] })
 *
 * A mode kept in the address by useQueryMode is in the link already. Leave out
 * passwords, keys and files.
 */
export function useShareLink<T extends Record<string, ShareValue>>(fields: {
  [K in keyof T]: ShareField<T[K]>
}): void {
  const latest = useRef(fields as unknown as Record<string, AnyField>)
  latest.current = fields as unknown as Record<string, AnyField>
  const navigate = useNavigate()
  const { hash, pathname } = useLocation()

  useEffect(() => {
    const source: Source = {
      read: () => Object.fromEntries(Object.entries(latest.current).map(([name, [value]]) => [name, value])),
    }
    change(() => (sources = [...sources, source]))
    return () => change(() => (sources = sources.filter((entry) => entry !== source)))
  }, [])

  const taken = useRef('')
  useEffect(() => {
    if (!hash.startsWith(PREFIX) || taken.current === hash) return
    taken.current = hash
    void unpackShare(hash.slice(PREFIX.length)).then((found) => {
      if (window.location.hash.startsWith(PREFIX)) {
        void navigate({ search: window.location.search, hash: '' }, { replace: true })
      }
      const used = !!found && applyShare(found, latest.current)
      // A tool can read a link in two places; one that found its part is enough.
      if (used || arrival?.path !== pathname || arrival.hash !== hash) {
        change(() => (arrival = { path: pathname, hash, state: used ? 'opened' : 'broken' }))
      }
    })
  }, [hash, pathname, navigate])

  useEffect(() => dismissShareArrival, [])
}
