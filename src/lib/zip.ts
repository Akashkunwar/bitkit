import { pumpBytes } from './byteStream'
import { uniqueName } from './folder'

/** Four tables, so that four bytes are taken at a time: about three times as fast as one by one. */
const CRC_TABLES = (() => {
  const tables = Array.from({ length: 4 }, () => new Uint32Array(256))
  for (let i = 0; i < 256; i += 1) {
    let c = i
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    tables[0][i] = c
  }
  for (let n = 1; n < 4; n += 1) {
    for (let i = 0; i < 256; i += 1) tables[n][i] = tables[0][tables[n - 1][i] & 0xff] ^ (tables[n - 1][i] >>> 8)
  }
  return tables
})()

/** What the old ZIP password scheme mixes its keys with (`zipCrypt.ts`). */
export const CRC_TABLE = CRC_TABLES[0]

export function crc32Init(): number {
  return 0xffffffff
}

export function crc32Feed(crc: number, data: Uint8Array): number {
  const [one, two, three, four] = CRC_TABLES
  let next = crc
  let i = 0
  for (const end = data.length - 3; i < end; i += 4) {
    next ^= data[i] | (data[i + 1] << 8) | (data[i + 2] << 16) | (data[i + 3] << 24)
    next = four[next & 0xff] ^ three[(next >>> 8) & 0xff] ^ two[(next >>> 16) & 0xff] ^ one[next >>> 24]
  }
  for (; i < data.length; i += 1) next = one[(next ^ data[i]) & 0xff] ^ (next >>> 8)
  return next
}

export function crc32Final(crc: number): number {
  return (crc ^ 0xffffffff) >>> 0
}

export function crc32(data: Uint8Array): number {
  return crc32Final(crc32Feed(crc32Init(), data))
}

function u16(n: number): Uint8Array {
  return new Uint8Array([n & 0xff, (n >>> 8) & 0xff])
}

function u32(n: number): Uint8Array {
  return new Uint8Array([n & 0xff, (n >>> 8) & 0xff, (n >>> 16) & 0xff, (n >>> 24) & 0xff])
}

export type ZipEntry = { name: string; data: Uint8Array }

/**
 * Two files with one name leave only the last of them after unpacking. Tools
 * number their own files, and this catches what they miss: "a.jpg", "a.jpg"
 * and "a-2.jpg" never end up as two files called "a-2.jpg".
 */
export function withOwnNames(entries: ZipEntry[]): ZipEntry[] {
  const used = new Set<string>()
  return entries.map((entry) => {
    const name = entry.name.replaceAll('\\', '/')
    return { name: name.endsWith('/') ? name : uniqueName(name, used), data: entry.data }
  })
}

/** General purpose bit 11: filename is UTF-8. Without it, non-ASCII names garble. */
const UTF8_FLAG = 0x0800

/** Uncompressed ZIP (STORE). Fine for a handful of already-encoded images or PDFs. */
export function zipStore(entries: ZipEntry[]): Uint8Array {
  const locals: Uint8Array[] = []
  const centrals: Uint8Array[] = []
  let offset = 0

  for (const entry of withOwnNames(entries)) {
    const name = new TextEncoder().encode(entry.name)
    const crc = crc32(entry.data)
    const size = entry.data.length
    const local = concat(
      u32(0x04034b50),
      u16(20),
      u16(UTF8_FLAG),
      u16(0),
      u16(0),
      u16(0),
      u32(crc),
      u32(size),
      u32(size),
      u16(name.length),
      u16(0),
      name,
      entry.data,
    )
    const central = concat(
      u32(0x02014b50),
      u16(20),
      u16(20),
      u16(UTF8_FLAG),
      u16(0),
      u16(0),
      u16(0),
      u32(crc),
      u32(size),
      u32(size),
      u16(name.length),
      u16(0),
      u16(0),
      u16(0),
      u16(0),
      u32(0),
      u32(offset),
      name,
    )
    locals.push(local)
    centrals.push(central)
    offset += local.length
  }

  const centralDir = concat(...centrals)
  const eocd = concat(
    u32(0x06054b50),
    u16(0),
    u16(0),
    u16(entries.length),
    u16(entries.length),
    u32(centralDir.length),
    u32(offset),
    u16(0),
  )
  return concat(...locals, centralDir, eocd)
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((n, p) => n + p.length, 0)
  const out = new Uint8Array(total)
  let o = 0
  for (const p of parts) {
    out.set(p, o)
    o += p.length
  }
  return out
}

async function deflateRaw(data: Uint8Array): Promise<Uint8Array> {
  if (typeof CompressionStream === 'undefined') {
    throw new Error(
      'This browser cannot compress a ZIP. Choose Stored, or use a current Chrome, Edge, Safari, or Firefox.',
    )
  }
  return pumpBytes(data, new CompressionStream('deflate-raw'))
}

/**
 * Deflated ZIP (method 8). An entry that does not shrink is stored instead,
 * which is the usual case for JPEG, PNG, and PDF.
 */
export async function zipDeflate(entries: ZipEntry[]): Promise<Uint8Array> {
  const locals: Uint8Array[] = []
  const centrals: Uint8Array[] = []
  let offset = 0

  for (const entry of withOwnNames(entries)) {
    const name = new TextEncoder().encode(entry.name)
    const crc = crc32(entry.data)
    const deflated = await deflateRaw(entry.data)
    const store = deflated.length >= entry.data.length
    const payload = store ? entry.data : deflated
    const method = store ? 0 : 8
    const local = concat(
      u32(0x04034b50),
      u16(20),
      u16(UTF8_FLAG),
      u16(method),
      u16(0),
      u16(0),
      u32(crc),
      u32(payload.length),
      u32(entry.data.length),
      u16(name.length),
      u16(0),
      name,
      payload,
    )
    const central = concat(
      u32(0x02014b50),
      u16(20),
      u16(20),
      u16(UTF8_FLAG),
      u16(method),
      u16(0),
      u16(0),
      u32(crc),
      u32(payload.length),
      u32(entry.data.length),
      u16(name.length),
      u16(0),
      u16(0),
      u16(0),
      u16(0),
      u32(0),
      u32(offset),
      name,
    )
    locals.push(local)
    centrals.push(central)
    offset += local.length
  }

  const centralDir = concat(...centrals)
  const eocd = concat(
    u32(0x06054b50),
    u16(0),
    u16(0),
    u16(entries.length),
    u16(entries.length),
    u32(centralDir.length),
    u32(offset),
    u16(0),
  )
  return concat(...locals, centralDir, eocd)
}
