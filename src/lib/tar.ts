import { pumpBytes } from './byteStream'
import { withOwnNames, type ZipEntry } from './zip'

const BLOCK = 512

export function isGzip(bytes: Uint8Array): boolean {
  return bytes.length > 2 && bytes[0] === 0x1f && bytes[1] === 0x8b
}

function gzipSupport(): void {
  if (typeof CompressionStream === 'undefined' || typeof DecompressionStream === 'undefined') {
    throw new Error('This browser cannot read or write gzip. Use a current Chrome, Edge, Safari, or Firefox.')
  }
}

export async function gzip(bytes: Uint8Array): Promise<Uint8Array> {
  gzipSupport()
  return pumpBytes(bytes, new CompressionStream('gzip'))
}

const ungzip = (bytes: Uint8Array) => pumpBytes(bytes, new DecompressionStream('gzip'))

/** Where another gzip part could begin: the two marks of the format, its only method, and no unknown flags. */
function startsPart(bytes: Uint8Array, at: number): boolean {
  return bytes[at] === 0x1f && bytes[at + 1] === 0x8b && bytes[at + 2] === 8 && bytes[at + 3] < 0x20
}

/** Places where the part that begins at `start` could end. An empty part ends with nine zeros of its own. */
function* partEnds(bytes: Uint8Array, start: number): Generator<number> {
  // Ten bytes of header and eight at the end are the least there can be.
  for (let at = start + 18; at + 18 <= bytes.length; at += 1) if (startsPart(bytes, at)) yield at
  let end = bytes.length
  while (end > start && bytes[end - 1] === 0) end -= 1
  for (let at = end; at <= Math.min(end + 9, bytes.length); at += 1) yield at
}

/**
 * A gzip file may hold several parts one after another, as pigz, bgzip and
 * `cat a.gz b.gz` write them, and tapes pad it with zeros. Browsers refuse
 * both, and do not say where the first part ended. Each part closes with a
 * checksum of its content, so the end is right when the part opens.
 */
async function ungzipParts(bytes: Uint8Array): Promise<Uint8Array | null> {
  const parts: Uint8Array[] = []
  let start = 0
  while (start < bytes.length) {
    if (parts.length && bytes.subarray(start).every((byte) => byte === 0)) break
    if (!startsPart(bytes, start)) return null
    let next = 0
    for (const end of partEnds(bytes, start)) {
      if (start === 0 && end === bytes.length) continue
      const part = await ungzip(bytes.subarray(start, end)).catch(() => null)
      if (!part) continue
      parts.push(part)
      next = end
      break
    }
    if (!next) return null
    start = next
  }
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0))
  let at = 0
  for (const part of parts) {
    out.set(part, at)
    at += part.length
  }
  return out
}

export async function gunzip(bytes: Uint8Array): Promise<Uint8Array> {
  gzipSupport()
  const whole = await ungzip(bytes)
    .catch(() => ungzipParts(bytes))
    .catch(() => null)
  if (!whole) throw new Error('That .gz file is damaged or was cut short, so it could not be opened.')
  return whole
}

function field(text: string, length: number): Uint8Array {
  const bytes = new TextEncoder().encode(text)
  if (bytes.length > length) throw new Error(`“${text}” does not fit in a tar header.`)
  const out = new Uint8Array(length)
  out.set(bytes)
  return out
}

function octal(value: number, length: number): Uint8Array {
  return field(value.toString(8).padStart(length - 1, '0') + '\0', length)
}

function headerFor(nameBytes: Uint8Array, size: number, mtime: number, type = '0'): Uint8Array {
  const header = new Uint8Array(BLOCK)
  header.set(nameBytes, 0)
  header.set(octal(0o644, 8), 100)
  header.set(octal(0, 8), 108)
  header.set(octal(0, 8), 116)
  header.set(octal(size, 12), 124)
  header.set(octal(mtime, 12), 136)
  header.fill(0x20, 148, 156)
  header[156] = type.charCodeAt(0)
  header.set(field('ustar\0', 6), 257)
  header.set(field('00', 2), 263)
  let sum = 0
  for (const byte of header) sum += byte
  const checksum = sum.toString(8).padStart(6, '0') + '\0 '
  header.set(new TextEncoder().encode(checksum), 148)
  return header
}

/** One "length key=value\n" record. The length counts its own digits too. */
function paxRecord(key: string, value: string): Uint8Array {
  const body = new TextEncoder().encode(` ${key}=${value}\n`)
  let length = body.length + 1
  while (String(length).length + body.length !== length) length = String(length).length + body.length
  const out = new Uint8Array(length)
  out.set(new TextEncoder().encode(String(length)))
  out.set(body, String(length).length)
  return out
}

/** The first 100 bytes of a name, never cutting a character in half. */
function shortName(name: string): Uint8Array {
  const enc = new TextEncoder()
  let out = ''
  for (const ch of name) {
    if (enc.encode(out + ch).length > 100) break
    out += ch
  }
  return enc.encode(out)
}

function isPlainAscii(name: string): boolean {
  return /^[\x20-\x7e]*$/.test(name)
}

/** The zeros that fill the last block of a file. */
export const tarPadding = (size: number) => new Uint8Array((BLOCK - (size % BLOCK)) % BLOCK)

/**
 * What stands in front of a file in a tar. A name that is long or not plain
 * ASCII also gets a pax record, which is how other tar tools keep it, and so
 * does a size past 8 GB. Null for a folder: folders come back with their files.
 */
export function tarHeader(path: string, size: number, mtime: number): Uint8Array | null {
  const name = path.replace(/^\.\//, '')
  if (!name || name.endsWith('/')) return null
  const large = size >= 8 ** 11
  const records: Uint8Array[] = []
  if (name.length > 100 || !isPlainAscii(name)) records.push(paxRecord('path', name))
  if (large) records.push(paxRecord('size', String(size)))
  const parts: Uint8Array[] = []
  if (records.length) {
    const length = records.reduce((sum, record) => sum + record.length, 0)
    parts.push(headerFor(new TextEncoder().encode('PaxHeader'), length, mtime, 'x'), ...records, tarPadding(length))
  }
  parts.push(headerFor(shortName(name), large ? 0 : size, mtime))
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0))
  let at = 0
  for (const part of parts) {
    out.set(part, at)
    at += part.length
  }
  return out
}

/** Uncompressed ustar. Two zero blocks end the archive. */
export function tarPack(entries: ZipEntry[], mtime = Math.floor(Date.now() / 1000)): Uint8Array {
  const parts: Uint8Array[] = []
  for (const entry of withOwnNames(entries)) {
    const header = tarHeader(entry.name, entry.data.length, mtime)
    if (header) parts.push(header, entry.data, tarPadding(entry.data.length))
  }
  parts.push(new Uint8Array(BLOCK * 2))
  const total = parts.reduce((n, part) => n + part.length, 0)
  const out = new Uint8Array(total)
  let offset = 0
  for (const part of parts) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}

export function tarGzip(entries: ZipEntry[]): Promise<Uint8Array> {
  return gzip(tarPack(entries))
}

function readString(block: Uint8Array, offset: number, length: number): string {
  let end = offset
  const limit = offset + length
  while (end < limit && block[end] !== 0) end += 1
  return new TextDecoder().decode(block.subarray(offset, end))
}

function readNumber(block: Uint8Array, offset: number, length: number): number {
  // Sizes past 8 GB, and every number some tools write, are binary with the top bit set.
  if (block[offset] & 0x80) {
    let value = block[offset] & 0x7f
    for (let i = 1; i < length; i += 1) value = value * 256 + block[offset + i]
    return value
  }
  const text = readString(block, offset, length).trim()
  if (!text) return 0
  const value = Number.parseInt(text, 8)
  if (!Number.isFinite(value)) throw new Error('That tar header has a size BitKit cannot read.')
  return value
}

function checksumMatches(block: Uint8Array): boolean {
  let sum = 0
  for (let i = 0; i < BLOCK; i += 1) sum += i >= 148 && i < 156 ? 0x20 : block[i]
  return Number.parseInt(readString(block, 148, 8).trim(), 8) === sum
}

/** Whether these first bytes start a tar. Old ones have no mark, so the sum in the header decides. */
export function isPlainTar(head: Uint8Array): boolean {
  return head.length >= BLOCK && head[0] !== 0 && checksumMatches(head.subarray(0, BLOCK))
}

/** Reads the "length key=value" records of a pax header. Lengths count bytes, not characters. */
function readPax(data: Uint8Array): Map<string, string> {
  const out = new Map<string, string>()
  let at = 0
  while (at < data.length) {
    let space = at
    while (space < data.length && data[space] !== 0x20) space += 1
    const length = Number.parseInt(new TextDecoder().decode(data.subarray(at, space)), 10)
    if (!Number.isFinite(length) || length <= 0) break
    const record = new TextDecoder().decode(data.subarray(space + 1, at + length - 1))
    const equals = record.indexOf('=')
    if (equals > 0) out.set(record.slice(0, equals), record.slice(equals + 1))
    at += length
  }
  return out
}

/** macOS tar adds a "._name" twin holding Finder details. It is not one of the visitor's files. */
function isAppleDouble(name: string, data: Uint8Array): boolean {
  const base = name.split('/').pop() ?? ''
  return base.startsWith('._') && data[0] === 0 && data[1] === 5 && data[2] === 0x16 && data[3] === 7
}

export type TarEntry = { name: string; size: number; data: Uint8Array }

/** Something in the archive that is not a file of its own and could not be turned into one. */
export type TarSkipped = { name: string; kind: 'link' | 'device'; target?: string }

export function tarExtract(bytes: Uint8Array): TarEntry[] {
  return readTar(bytes).files
}

/**
 * Reads ustar, pax and GNU archives. Folders and macOS metadata twins are left
 * out. A hard link is a second name for a file that came before it, so it
 * becomes a copy of that file. Other links only point somewhere and are listed.
 */
export function readTar(bytes: Uint8Array): { files: TarEntry[]; skipped: TarSkipped[] } {
  if (bytes.length < BLOCK) throw new Error('That file does not hold a tar archive.')
  const out: TarEntry[] = []
  const skipped: TarSkipped[] = []
  let offset = 0
  // A long name arrives in its own block just before the file it belongs to.
  let longName: string | null = null
  let longTarget: string | null = null
  let longSize: number | null = null
  let ended = false
  while (offset + BLOCK <= bytes.length) {
    const block = bytes.subarray(offset, offset + BLOCK)
    offset += BLOCK
    if (block.every((byte) => byte === 0)) {
      ended = true
      break
    }
    if (!checksumMatches(block)) {
      throw new Error(
        offset === BLOCK ? 'That file does not hold a tar archive.' : 'That tar header failed its checksum.',
      )
    }
    const type = block[156] ? String.fromCharCode(block[156]) : '0'
    // Links and devices hold no data, whatever size they give.
    const size = /[1-6]/.test(type) ? 0 : (longSize ?? readNumber(block, 124, 12))
    const data = bytes.subarray(offset, offset + size)
    if (data.length < size) throw new Error('That archive is cut short. Download or copy it again.')
    offset += size + ((BLOCK - (size % BLOCK)) % BLOCK)

    if (type === 'L') {
      longName = readString(data, 0, data.length)
      continue
    }
    if (type === 'x' || type === 'X') {
      const pax = readPax(data)
      longName = pax.get('path') ?? longName
      longTarget = pax.get('linkpath') ?? longTarget
      const paxSize = Number(pax.get('size'))
      longSize = pax.has('size') && Number.isFinite(paxSize) ? paxSize : null
      continue
    }
    if (type === 'K') {
      longTarget = readString(data, 0, data.length)
      continue
    }
    if (type === 'g') continue

    const ustar = readString(block, 257, 5) === 'ustar' && block[262] === 0
    const prefix = ustar ? readString(block, 345, 155) : ''
    const short = readString(block, 0, 100)
    const name = longName ?? (prefix ? `${prefix}/${short}` : short)
    const target = longTarget ?? readString(block, 157, 100)
    longName = null
    longSize = null
    longTarget = null
    if (type === '1') {
      const first = out.findLast((file) => file.name === target)
      if (first) out.push({ ...first, name })
      else skipped.push({ name, kind: 'link', target })
    } else if (type === '2') skipped.push({ name, kind: 'link', target })
    else if (/[346]/.test(type)) skipped.push({ name, kind: 'device' })
    if ((type === '0' || type === '7') && !name.endsWith('/') && !isAppleDouble(name, data)) {
      out.push({ name, size, data })
    }
  }
  // Half a header at the end, or a name without its file, means that the rest is missing.
  if (longName !== null || (!ended && bytes.subarray(offset).some((byte) => byte !== 0))) {
    throw new Error('That archive is cut short. Download or copy it again.')
  }
  if (!out.length) throw new Error('That archive has no files.')
  return { files: out, skipped }
}
