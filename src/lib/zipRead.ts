/**
 * Reading side of the ZIP container.
 *
 * The writing side lives in `zip.ts` and `zipBuild.ts`. This module is the
 * reader, shared by every format that is really a ZIP underneath: .xlsx,
 * .docx, .pptx, and plain archives the user drops on the archive tool. Locked
 * files and large archives are read by `zipOpen.ts`.
 */

import { pumpBytes } from './byteStream'
import type { AesStrength } from './zipCrypt'

export type ZipFile = { name: string; data: Uint8Array }

export async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('This browser cannot expand compressed archives. Try a current Chrome, Edge, Safari, or Firefox.')
  }
  return pumpBytes(data, new DecompressionStream('deflate-raw'))
}

/** One entry as the directory at the end of the ZIP describes it. */
export type ZipItem = {
  name: string
  size: number
  compressed: number
  /** How it was packed: 0 as it is, 8 deflate. For a file under the strong lock, how it was before that. */
  method: number
  crc: number
  /** Where its own header starts in the file. */
  offset: number
  modified: Date | null
  folder: boolean
  /** Only points to another place, as Mac and Linux links do. */
  link: boolean
  locked: null | { kind: 'old'; check: number } | { kind: 'aes'; strength: AesStrength; version: number }
}

// The upper half of code page 437, which old Windows and DOS programs wrote names in.
const DOS_LETTERS =
  'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■\u00a0'

function nameOf(bytes: Uint8Array, utf8: boolean): string {
  if (utf8) return new TextDecoder().decode(bytes)
  try {
    // Many programs write UTF-8 and forget to say so.
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return Array.from(bytes, (byte) => (byte < 128 ? String.fromCharCode(byte) : DOS_LETTERS[byte - 128])).join('')
  }
}

function dosDate(time: number, date: number): Date | null {
  if (!date) return null
  return new Date((date >> 9) + 1980, ((date >> 5) & 15) - 1, date & 31, time >> 11, (time >> 5) & 63, (time & 31) * 2)
}

const wide = (dv: DataView, at: number) => dv.getUint32(at, true) + dv.getUint32(at + 4, true) * 2 ** 32

/** Reads `count` entries of a directory that starts at `p`. Stops early where the bytes no longer make sense. */
export function readEntries(bytes: Uint8Array, p: number, count: number, shift = 0): ZipItem[] {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const out: ZipItem[] = []
  for (let i = 0; i < count; i += 1) {
    if (p + 46 > bytes.length || dv.getUint32(p, true) !== 0x02014b50) break
    const system = bytes[p + 5]
    const flags = dv.getUint16(p + 8, true)
    let method = dv.getUint16(p + 10, true)
    const time = dv.getUint16(p + 12, true)
    const crc = dv.getUint32(p + 16, true)
    let compressed = dv.getUint32(p + 20, true)
    let size = dv.getUint32(p + 24, true)
    const nameLen = dv.getUint16(p + 28, true)
    const extraLen = dv.getUint16(p + 30, true)
    const commentLen = dv.getUint16(p + 32, true)
    const attributes = dv.getUint32(p + 38, true)
    let offset = dv.getUint32(p + 42, true)
    const nameEnd = p + 46 + nameLen
    let name = nameOf(bytes.subarray(p + 46, nameEnd), !!(flags & 0x800))
    let locked: ZipItem['locked'] = flags & 1 ? { kind: 'old', check: flags & 8 ? time >>> 8 : crc >>> 24 } : null

    const extraEnd = Math.min(nameEnd + extraLen, bytes.length)
    for (let at = nameEnd; at + 4 <= extraEnd;) {
      const id = dv.getUint16(at, true)
      const from = at + 4
      at = from + dv.getUint16(at + 2, true)
      if (at > extraEnd) break
      if (id === 0x0001) {
        // Numbers of 4 GB and more do not fit in their old places and stand here instead.
        let next = from
        const take = () => {
          next += 8
          return next <= at ? wide(dv, next - 8) : 0
        }
        if (size === 0xffffffff) size = take()
        if (compressed === 0xffffffff) compressed = take()
        if (offset === 0xffffffff) offset = take()
      } else if (id === 0x9901 && at - from >= 7) {
        const strength = bytes[from + 4]
        if (strength >= 1 && strength <= 3) {
          locked = { kind: 'aes', strength: strength as AesStrength, version: dv.getUint16(from, true) }
          method = dv.getUint16(from + 5, true)
        }
      } else if (id === 0x7075 && at - from > 5) {
        name = new TextDecoder().decode(bytes.subarray(from + 5, at))
      }
    }
    // Some Windows programs write folders the Windows way.
    if (!name.includes('/')) name = name.replaceAll('\\', '/')
    const unix = system === 3 ? attributes >>> 28 : 0
    out.push({
      name,
      size,
      compressed,
      method,
      crc,
      offset: offset + shift,
      modified: dosDate(time, dv.getUint16(p + 14, true)),
      folder: name.endsWith('/') || unix === 4 || (!size && !!(attributes & 0x10)),
      link: unix === 10,
      locked,
    })
    p = nameEnd + extraLen + commentLen
  }
  return out
}

export type ZipDirectory = {
  count: number
  /** Where the directory should start, as the ZIP itself says, and how long it is. */
  start: number
  length: number
  /** Where the record that ends the directory was found. */
  end: number
  /** Where the wide numbers of a very large ZIP stand, when this record sends the reader there. */
  wideAt: number | null
  /** One of several files that only open together. */
  parts: boolean
}

/** Finds the end of the directory in the last bytes of a ZIP, or null when this is not one. */
export function findDirectory(tail: Uint8Array): ZipDirectory | null {
  const dv = new DataView(tail.buffer, tail.byteOffset, tail.byteLength)
  for (let i = tail.length - 22; i >= 0 && i > tail.length - 22 - 65_536; i -= 1) {
    if (dv.getUint32(i, true) !== 0x06054b50) continue
    const count = dv.getUint16(i + 10, true)
    const length = dv.getUint32(i + 12, true)
    const start = dv.getUint32(i + 16, true)
    const disk = dv.getUint16(i + 4, true)
    const large = i >= 20 && dv.getUint32(i - 20, true) === 0x07064b50
    return {
      count,
      start,
      length,
      end: i,
      wideAt: large ? wide(dv, i - 12) : null,
      parts: disk > 0 && disk !== 0xffff,
    }
  }
  return null
}

/** The numbers of a very large ZIP, from the 56 bytes at `wideAt`. */
export function wideDirectory(record: Uint8Array): Pick<ZipDirectory, 'count' | 'start' | 'length'> | null {
  if (record.length < 56) return null
  const dv = new DataView(record.buffer, record.byteOffset, record.byteLength)
  if (dv.getUint32(0, true) !== 0x06064b50) return null
  return { count: wide(dv, 32), length: wide(dv, 40), start: wide(dv, 48) }
}

function entriesOf(bytes: Uint8Array): ZipItem[] {
  const found = findDirectory(bytes)
  if (!found) throw new Error('That file is not a ZIP container (no ZIP directory found).')
  const large = found.wideAt === null ? null : wideDirectory(bytes.subarray(found.wideAt, found.wideAt + 56))
  const { count, start } = large ?? found
  return readEntries(bytes, start, count)
}

/** Reads a ZIP and returns every entry, or only the `wanted` ones, inflating as needed. */
export async function unzip(bytes: Uint8Array, wanted?: (name: string) => boolean): Promise<ZipFile[]> {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const out: ZipFile[] = []
  for (const { name, method, compressed, offset, locked } of entriesOf(bytes)) {
    if (wanted && !wanted(name)) continue
    // Without this the locked bytes would be handed over as if they were the file.
    if (locked) throw new Error('This ZIP is locked with a password.')
    // The local header repeats name/extra lengths, and they may differ.
    const start = offset + 30 + dv.getUint16(offset + 26, true) + dv.getUint16(offset + 28, true)
    const raw = bytes.subarray(start, start + compressed)
    out.push({ name, data: method === 0 ? raw : await inflateRaw(raw) })
  }
  return out
}

/** Entry names and sizes without expanding anything. Cheap enough for a listing. */
export function zipIndex(bytes: Uint8Array): { name: string; size: number; compressed: number }[] {
  return entriesOf(bytes).map(({ name, size, compressed }) => ({ name, size, compressed }))
}
