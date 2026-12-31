import { decodeBase32, OTP_ALGORITHMS, OTP_DIGITS, LONGEST_PERIOD, type OtpAlgorithm, type OtpSettings } from './totp'

/**
 * What the QR code of a two-step login holds: one otpauth:// link per account,
 * or the otpauth-migration:// link that Google Authenticator shows for "Transfer
 * accounts", with many of them in one.
 */

export type OtpAccount = OtpSettings & { label: string; secret: string }

export type OtpProblem =
  /** Looks like such a link, but is cut short or damaged. */
  | 'broken'
  /** Codes that follow a counter instead of the clock. */
  | 'counter'
  /** A number of digits, a time or a way to make codes that BitKit does not know. */
  | 'settings'

export type OtpPart = { batch: number; index: number; count: number }

export type OtpLinks = {
  accounts: OtpAccount[]
  problems: OtpProblem[]
  /** Google splits a long list over several codes with one `batch` number. `index` starts at 1. */
  parts: OtpPart[]
}

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
/** More than anyone has, and little enough to list. */
const MOST_ACCOUNTS = 500
/** Google puts about ten accounts in a code. */
const MOST_PARTS = 100

export const hasOtpLink = (text: string): boolean => /otpauth(?:-migration)?:\/\//i.test(text)

export function encodeSecret(bytes: Uint8Array): string {
  let out = ''
  let value = 0
  let bits = 0
  for (const byte of bytes) {
    value = ((value << 8) | byte) & 0xfff
    bits += 8
    while (bits >= 5) {
      bits -= 5
      out += ALPHABET[(value >>> bits) & 31]
    }
  }
  return bits ? out + ALPHABET[(value << (5 - bits)) & 31] : out
}

function decoded(text: string): string {
  try {
    return decodeURIComponent(text)
  } catch {
    return text
  }
}

/** "GitHub: maya", from a name that may or may not say the service already. */
function labelFor(name: string, issuer: string): string {
  const [, service = '', person = name] = /^([^:]*):\s*(.*)$/s.exec(name) ?? []
  const who = person.trim()
  const by = issuer.trim() || service.trim()
  return (by && who && by !== who ? `${by}: ${who}` : by || who).slice(0, 200)
}

function usable(secret: string): boolean {
  try {
    return decodeBase32(secret).length > 0
  } catch {
    return false
  }
}

/** The key of a link, without the words of a message that follow it: "THANKS" would pass as part of the key. */
function keyIn(text: string): string {
  const [first = '', ...rest] = text.trim().split(/\s+/)
  // Keys are also written in groups of four.
  const key = first.length > 8 ? first : [first, ...rest].join('')
  return key
    .replace(/[.)\]}]+$/, '')
    .toUpperCase()
    .replace(/[=-]/g, '')
}

function readLink(link: string): OtpAccount | OtpProblem {
  const parts = /^otpauth:\/\/([a-z]+)\/?([^?#]*)\?([^#]*)/i.exec(link)
  if (!parts) return 'broken'
  const [, kind, name, query] = parts
  if (kind.toLowerCase() === 'hotp') return 'counter'
  if (kind.toLowerCase() !== 'totp') return 'broken'
  // Copied from the source of a page, & is written &amp;.
  const pairs = [...new URLSearchParams(query.replace(/&amp;/gi, '&'))]
  const params = new Map(pairs.map(([key, value]) => [key.toLowerCase(), value.trim()]))
  const word = (key: string) => params.get(key)?.split(/\s/)[0]
  const secret = keyIn(params.get('secret') ?? '')
  if (!usable(secret)) return 'broken'
  const wanted = (word('algorithm') || 'SHA1').toUpperCase().replace(/^HMAC|[-_\s]/g, '')
  const algorithm = OTP_ALGORITHMS.find((known) => known === wanted)
  const digits = Number(word('digits') || 6)
  const period = Number(word('period') || 30)
  if (!algorithm || !OTP_DIGITS.includes(digits)) return 'settings'
  if (!Number.isInteger(period) || period < 1 || period > LONGEST_PERIOD) return 'settings'
  return { label: labelFor(decoded(name), params.get('issuer') ?? ''), secret, algorithm, digits, period }
}

/** The numbered fields of a protocol buffer: whole numbers and pieces of bytes. */
function fieldsOf(bytes: Uint8Array): { id: number; value: number | Uint8Array }[] {
  const out: { id: number; value: number | Uint8Array }[] = []
  let at = 0
  const number = () => {
    let value = 0
    for (let power = 0; power < 10; power += 1) {
      if (at >= bytes.length) throw new Error('cut short')
      const byte = bytes[at]
      at += 1
      value += (byte & 0x7f) * 2 ** (7 * power)
      if (byte < 0x80) return value
    }
    throw new Error('not a number')
  }
  while (at < bytes.length) {
    const tag = number()
    const id = Math.floor(tag / 8)
    if (tag % 8 === 0) out.push({ id, value: number() })
    else if (tag % 8 === 2) {
      const length = number()
      if (at + length > bytes.length) throw new Error('cut short')
      out.push({ id, value: bytes.slice(at, at + length) })
      at += length
    } else throw new Error('unknown kind')
  }
  return out
}

const GOOGLE_ALGORITHMS: Record<number, OtpAlgorithm> = { 0: 'SHA1', 1: 'SHA1', 2: 'SHA256', 3: 'SHA512' }
const GOOGLE_DIGITS: Record<number, number> = { 0: 6, 1: 6, 2: 8 }

function readTransfer(link: string): OtpLinks {
  const query = link.slice(link.indexOf('?') + 1)
  // A + that was not encoded arrives as a space.
  const data = (new URLSearchParams(query).get('data') ?? '').replace(/ /g, '+').replace(/-/g, '+').replace(/_/g, '/')
  if (!data) throw new Error('empty')
  const fields = fieldsOf(Uint8Array.from(atob(data), (char) => char.charCodeAt(0)))
  const accounts: OtpAccount[] = []
  const problems: OtpProblem[] = []
  for (const { id, value } of fields) {
    if (id !== 1 || typeof value === 'number') continue
    const entry = new Map(fieldsOf(value).map((field) => [field.id, field.value]))
    const bytes = entry.get(1)
    const word = (key: number) => {
      const found = entry.get(key)
      return found instanceof Uint8Array ? new TextDecoder().decode(found) : ''
    }
    const algorithm = GOOGLE_ALGORITHMS[Number(entry.get(4) ?? 0)]
    const digits = GOOGLE_DIGITS[Number(entry.get(5) ?? 0)]
    if (!(bytes instanceof Uint8Array) || !bytes.length) problems.push('broken')
    else if (entry.get(6) === 1) problems.push('counter')
    else if (!algorithm || !digits) problems.push('settings')
    else {
      const secret = encodeSecret(bytes)
      if (usable(secret)) accounts.push({ label: labelFor(word(2), word(3)), secret, algorithm, digits, period: 30 })
      else problems.push('broken')
    }
  }
  const whole = (id: number) => fields.find((field) => field.id === id && typeof field.value === 'number')?.value
  const part = { batch: Number(whole(5) ?? 0), index: Number(whole(4) ?? 0) + 1, count: Number(whole(3) ?? 1) }
  const split = part.count > 1 && part.count <= MOST_PARTS && part.index <= part.count
  return { accounts, problems, parts: split ? [part] : [] }
}

/** Names are often written into a link with their spaces, so a link runs to the end of its line or to the next one. */
const linksIn = (text: string): string[] =>
  text
    .split(/\r?\n|(?=otpauth(?:-migration)?:\/\/)/i)
    .filter((part) => /^otpauth/i.test(part))
    .map((part) => part.replace(/["'<>,;\s]+$/, ''))

/** Every account in a text, such as a scanned code or a pasted list of links. Null when it holds no such link. */
export function readOtpLinks(text: string): OtpLinks | null {
  if (!hasOtpLink(text)) return null
  const all: OtpLinks = { accounts: [], problems: [], parts: [] }
  for (const link of linksIn(text).slice(0, MOST_ACCOUNTS)) {
    if (/^otpauth-migration/i.test(link)) {
      try {
        const { accounts, problems, parts } = readTransfer(link)
        if (!accounts.length && !problems.length) all.problems.push('broken')
        all.accounts.push(...accounts)
        all.problems.push(...problems)
        all.parts.push(...parts)
      } catch {
        all.problems.push('broken')
      }
      continue
    }
    const read = readLink(link)
    if (typeof read === 'string') all.problems.push(read)
    else all.accounts.push(read)
  }
  all.accounts.splice(MOST_ACCOUNTS)
  return all
}
