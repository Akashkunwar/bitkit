export const CHARSETS = {
  lower: 'abcdefghijklmnopqrstuvwxyz',
  upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  digits: '0123456789',
  symbols: '!@#$%^&*()-_=+[]{};:,.<>?/~',
} as const

export type CharsetKey = keyof typeof CHARSETS

const AMBIGUOUS = new Set('0O1lI|`\'"S5B8Z2')

export type PasswordOptions = {
  length: number
  sets: CharsetKey[]
  excludeAmbiguous?: boolean
  requireEachSet?: boolean
}

/** Unbiased random integer in [0, max) using rejection sampling. */
function randomInt(max: number): number {
  if (max <= 1) return 0
  // A single byte only covers max <= 256; beyond that the rejection window
  // collapses to zero and the loop never terminates. Widen to 32 bits.
  if (max > 256) {
    const limit = 2 ** 32 - (2 ** 32 % max)
    const wide = new Uint32Array(1)
    for (;;) {
      crypto.getRandomValues(wide)
      if (wide[0] < limit) return wide[0] % max
    }
  }
  const range = 256 - (256 % max)
  const buf = new Uint8Array(1)
  for (;;) {
    crypto.getRandomValues(buf)
    if (buf[0] < range) return buf[0] % max
  }
}

function pick(alphabet: string): string {
  return alphabet[randomInt(alphabet.length)]
}

export function buildAlphabet(sets: CharsetKey[], excludeAmbiguous?: boolean): string {
  let alphabet = sets.map((key) => CHARSETS[key]).join('')
  if (excludeAmbiguous) alphabet = [...alphabet].filter((ch) => !AMBIGUOUS.has(ch)).join('')
  return alphabet
}

export function generatePassword(options: PasswordOptions): string {
  const sets = options.sets.length ? options.sets : (['lower'] as CharsetKey[])
  const alphabet = buildAlphabet(sets, options.excludeAmbiguous)
  if (!alphabet.length) throw new Error('No characters available with these options.')
  const chars: string[] = []
  for (let i = 0; i < options.length; i += 1) chars.push(pick(alphabet))

  if (options.requireEachSet && options.length >= sets.length) {
    // Overwrite random distinct positions with one char from each required set.
    const positions = new Set<number>()
    while (positions.size < sets.length) positions.add(randomInt(options.length))
    const posList = [...positions]
    sets.forEach((key, i) => {
      const setAlphabet = buildAlphabet([key], options.excludeAmbiguous) || CHARSETS[key]
      chars[posList[i]] = pick(setAlphabet)
    })
  }
  return chars.join('')
}

export function entropyBits(length: number, alphabetSize: number): number {
  if (alphabetSize <= 1 || length <= 0) return 0
  return length * Math.log2(alphabetSize)
}

export type Strength = { bits: number; score: 0 | 1 | 2 | 3 | 4; label: string }

export function scoreStrength(bits: number): Strength {
  if (bits < 40) return { bits, score: 0, label: 'Very weak' }
  if (bits < 60) return { bits, score: 1, label: 'Weak' }
  if (bits < 80) return { bits, score: 2, label: 'Fair' }
  if (bits < 110) return { bits, score: 3, label: 'Strong' }
  return { bits, score: 4, label: 'Excellent' }
}

export function generateHexToken(bytes: number): string {
  const buf = crypto.getRandomValues(new Uint8Array(bytes))
  return [...buf].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export function generateBase64UrlToken(bytes: number): string {
  const buf = crypto.getRandomValues(new Uint8Array(bytes))
  return btoa(String.fromCharCode(...buf))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '')
}

export function generateUuid(): string {
  return crypto.randomUUID()
}

/** PIN of given length, digits only. */
export function generatePin(length: number): string {
  let out = ''
  for (let i = 0; i < length; i += 1) out += String(randomInt(10))
  return out
}

/** The URL-safe alphabet Nano ID uses by default. */
export const NANOID_ALPHABET = 'useandom-26T198340PX75pxJACKVERYMINDBUSHWOLF_GQZbfghjklqvwyzrict'

/** A Nano ID: `size` unbiased picks from `alphabet`. */
export function generateNanoId(size = 21, alphabet = NANOID_ALPHABET): string {
  const chars = [...new Set(alphabet)]
  if (chars.length < 2) throw new Error('The alphabet needs at least two different characters.')
  if (chars.length > 65536) throw new Error('The alphabet is too long.')
  const n = Math.max(1, Math.floor(size))
  let out = ''
  for (let i = 0; i < n; i += 1) out += chars[randomInt(chars.length)]
  return out
}

/**
 * How many ids can be made before there is a 1% chance that two match:
 * the birthday bound n ≈ sqrt(2 · N · ln(1 / (1 − p))) for N possible ids.
 */
export function nanoIdSafeCount(size: number, alphabetSize: number, probability = 0.01): number {
  if (alphabetSize < 2 || size < 1) return 0
  const lnSpace = size * Math.log(alphabetSize)
  const lnCount = 0.5 * (Math.log(2) + lnSpace + Math.log(-Math.log(1 - probability)))
  return Math.exp(lnCount)
}

function uuidFromBytes(bytes: Uint8Array): string {
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`
}

/** UUID v7 (RFC 9562): a 48-bit Unix millisecond time, then 74 random bits. Sorts by creation time. */
export function generateUuidV7(time = Date.now(), random = crypto.getRandomValues(new Uint8Array(10))): string {
  const bytes = new Uint8Array(16)
  let ms = Math.max(0, Math.floor(time))
  for (let i = 5; i >= 0; i -= 1) {
    bytes[i] = ms % 256
    ms = Math.floor(ms / 256)
  }
  bytes.set(random.subarray(0, 10), 6)
  bytes[6] = (bytes[6] & 0x0f) | 0x70
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  return uuidFromBytes(bytes)
}

/** 100-nanosecond intervals between 1582-10-15 (the Gregorian epoch) and 1970-01-01. */
const GREGORIAN_OFFSET = 0x01b21dd213814000n

let v1Last = 0n

/**
 * UUID v1 (RFC 9562): a 60-bit count of 100 ns ticks since 1582, a 14-bit clock
 * sequence, and a 48-bit node. The node is random with the multicast bit set, as
 * the RFC asks when no real MAC address is used.
 */
export function generateUuidV1(
  time = Date.now(),
  random = crypto.getRandomValues(new Uint8Array(8)),
  ticksWithinMs?: number,
): string {
  let ticks = BigInt(Math.floor(time)) * 10_000n + GREGORIAN_OFFSET
  if (ticksWithinMs !== undefined) ticks += BigInt(ticksWithinMs)
  else {
    // Several ids in the same millisecond still get distinct, increasing timestamps.
    if (ticks <= v1Last) ticks = v1Last + 1n
    v1Last = ticks
  }
  const low = ticks & 0xffffffffn
  const mid = (ticks >> 32n) & 0xffffn
  const high = (ticks >> 48n) & 0x0fffn
  const bytes = new Uint8Array(16)
  const view = new DataView(bytes.buffer)
  view.setUint32(0, Number(low))
  view.setUint16(4, Number(mid))
  view.setUint16(6, Number(high) | 0x1000)
  bytes[8] = (random[0] & 0x3f) | 0x80
  bytes[9] = random[1]
  bytes.set(random.subarray(2, 8), 10)
  bytes[10] |= 0x01
  return uuidFromBytes(bytes)
}

/** Reads the creation time back out of a v1 or v7 UUID. */
export function uuidTime(id: string): Date | null {
  const hex = id.replace(/-/g, '').toLowerCase()
  if (!/^[0-9a-f]{32}$/.test(hex)) return null
  const version = hex[12]
  if (version === '7') return new Date(parseInt(hex.slice(0, 12), 16))
  if (version === '1') {
    const ticks =
      (BigInt(`0x${hex.slice(13, 16)}`) << 48n) |
      (BigInt(`0x${hex.slice(8, 12)}`) << 32n) |
      BigInt(`0x${hex.slice(0, 8)}`)
    return new Date(Number((ticks - GREGORIAN_OFFSET) / 10_000n))
  }
  return null
}
