/** Reads and writes ASN.1, the format of certificates and digital signatures. */

export type Der = {
  /** First byte: what kind of value it is. */
  tag: number
  /** The whole value, with its tag and length. */
  whole: Uint8Array
  content: Uint8Array
  children: Der[]
}

export class DerError extends Error {
  constructor(message = 'Not valid ASN.1') {
    super(message)
    this.name = 'DerError'
  }
}

const CONSTRUCTED = 0x20
const MOST_LEVELS = 40

/** Also takes the older form without lengths (BER), which some programs still write. */
function read(bytes: Uint8Array, at: number, level: number): { value: Der; end: number } {
  if (at + 2 > bytes.length || level > MOST_LEVELS) throw new DerError()
  const tag = bytes[at]
  // Tags of several bytes are not used in anything read here.
  if ((tag & 0x1f) === 0x1f) throw new DerError()
  let length = bytes[at + 1]
  let start = at + 2
  if (length === 0x80) {
    const children: Der[] = []
    let next = start
    while (bytes[next] !== 0 || bytes[next + 1] !== 0) {
      const { value, end } = read(bytes, next, level + 1)
      children.push(value)
      next = end
    }
    return {
      value: { tag, whole: bytes.subarray(at, next + 2), content: bytes.subarray(start, next), children },
      end: next + 2,
    }
  }
  if (length > 0x80) {
    const size = length - 0x80
    if (size > 4 || start + size > bytes.length) throw new DerError()
    length = 0
    for (let i = 0; i < size; i += 1) length = length * 256 + bytes[start + i]
    start += size
  }
  const end = start + length
  if (end > bytes.length) throw new DerError()
  const content = bytes.subarray(start, end)
  const children: Der[] = []
  if (tag & CONSTRUCTED) {
    for (let next = start; next < end;) {
      const child = read(bytes, next, level + 1)
      if (child.end > end) throw new DerError()
      children.push(child.value)
      next = child.end
    }
  }
  return { value: { tag, whole: bytes.subarray(at, end), content, children }, end }
}

/** What stands behind the first value is ignored: a signature in a PDF is filled up with zeros. */
export const parseDer = (bytes: Uint8Array): Der => read(bytes, 0, 0).value

export function child(value: Der | undefined, index: number): Der {
  const found = value?.children[index]
  if (!found) throw new DerError()
  return found
}

export function concat(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0))
  let at = 0
  for (const part of parts) {
    out.set(part, at)
    at += part.length
  }
  return out
}

export const sameBytes = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((byte, i) => byte === b[i])

/** The bytes of an octet string, which the older form may cut into pieces. */
export const octets = (value: Der): Uint8Array =>
  value.children.length ? concat(...value.children.map(octets)) : value.content

export function oidOf(value: Der): string {
  if (value.tag !== 0x06) throw new DerError()
  const numbers: number[] = []
  let current = 0
  for (const byte of value.content) {
    current = current * 128 + (byte & 127)
    if (byte & 128) continue
    numbers.push(current)
    current = 0
  }
  const [first = 0, ...rest] = numbers
  const root = Math.min(2, Math.floor(first / 40))
  return [root, first - root * 40, ...rest].join('.')
}

/** Small whole numbers, such as a version or a count of rounds. */
export function smallInt(value: Der): number {
  if (value.tag !== 0x02 || value.content.length > 6) throw new DerError()
  return value.content.reduce((sum, byte) => sum * 256 + byte, 0)
}

export function textOf(value: Der): string {
  const { tag, content } = value
  if (tag === 0x1e || tag === 0x1c) {
    const step = tag === 0x1e ? 2 : 4
    let text = ''
    for (let i = 0; i + step <= content.length; i += step) {
      const code = content.subarray(i, i + step).reduce((sum, byte) => sum * 256 + byte, 0)
      text += step === 2 ? String.fromCharCode(code) : code <= 0x10ffff ? String.fromCodePoint(code) : ''
    }
    return text
  }
  if (tag === 0x0c) return new TextDecoder().decode(content)
  return new TextDecoder('latin1').decode(content)
}

export function timeOf(value: Der): Date {
  const text = new TextDecoder('latin1').decode(value.content)
  const match = /^(\d{2}|\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?(?:[.,]\d+)?(Z|[+-]\d{4})?$/.exec(text)
  if (!match) throw new DerError('Not a time')
  const [, y, month, day, hour, minute, second = '00', zone = 'Z'] = match
  // Two digits mean 1950 to 2049.
  const year = y.length === 4 ? y : `${Number(y) < 50 ? 20 : 19}${y}`
  const offset = zone === 'Z' ? 'Z' : `${zone.slice(0, 3)}:${zone.slice(3)}`
  const time = new Date(`${year}-${month}-${day}T${hour}:${minute}:${second}${offset}`)
  if (Number.isNaN(time.getTime())) throw new DerError('Not a time')
  return time
}

// ---------------------------------------------------------------- writing

export function der(tag: number, ...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const content = concat(...parts)
  const size: number[] = []
  if (content.length < 128) size.push(content.length)
  else {
    for (let rest = content.length; rest; rest = Math.floor(rest / 256)) size.unshift(rest & 255)
    size.unshift(0x80 + size.length)
  }
  return concat(Uint8Array.of(tag, ...size), content)
}

export const sequence = (...parts: Uint8Array[]) => der(0x30, ...parts)
export const octetString = (bytes: Uint8Array) => der(0x04, bytes)
export const nothing = () => der(0x05)

/** The parts of a set stand in the order of their bytes. */
export const setOf = (...parts: Uint8Array[]) => der(0x31, ...parts.sort(compare))

function compare(a: Uint8Array, b: Uint8Array): number {
  for (let i = 0; i < Math.min(a.length, b.length); i += 1) if (a[i] !== b[i]) return a[i] - b[i]
  return a.length - b.length
}

export function oid(text: string): Uint8Array<ArrayBuffer> {
  const [first, second, ...rest] = text.split('.').map(Number)
  const bytes = [first * 40 + second, ...rest].flatMap((number) => {
    const out = [number & 127]
    for (let left = Math.floor(number / 128); left; left = Math.floor(left / 128)) out.unshift((left & 127) | 128)
    return out
  })
  return der(0x06, Uint8Array.from(bytes))
}

/** A whole number from its bytes, without a sign. */
export function integer(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  let from = 0
  while (from < bytes.length - 1 && !bytes[from]) from += 1
  const plain = bytes.subarray(from)
  return plain[0] & 128 ? der(0x02, Uint8Array.of(0), plain) : der(0x02, plain)
}

export function utcTime(date: Date): Uint8Array<ArrayBuffer> {
  const digits = date.toISOString().replace(/\.\d+|[-:T]/g, '')
  const long = date.getUTCFullYear() >= 2050
  return der(long ? 0x18 : 0x17, new TextEncoder().encode(long ? digits : digits.slice(2)))
}
