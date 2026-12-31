/**
 * Opens a ZIP without reading all of it: the list first, then one file at a
 * time, also from under a password. Every file is checked against its checksum,
 * so a damaged one or a wrong password never comes out as if it were fine.
 */
import { ArchiveError } from './archiveError'
import { crc32Feed, crc32Final, crc32Init } from './zip'
import { aesExtra, aesKeys, OLD_HEADER, OldCipher, saltLength, sameBytes } from './zipCrypt'
import { findDirectory, readEntries, wideDirectory, type ZipItem } from './zipRead'

const bytesOf = async (part: Blob) => new Uint8Array(await part.arrayBuffer())

export async function listZip(file: Blob): Promise<ZipItem[]> {
  const from = Math.max(0, file.size - 22 - 65_536 - 20)
  const tail = await bytesOf(file.slice(from))
  const found = findDirectory(tail)
  if (!found) {
    const head = await bytesOf(file.slice(0, 4))
    throw new ArchiveError(head[0] === 0x50 && head[1] === 0x4b ? 'cut' : 'unknown')
  }
  if (found.parts) throw new ArchiveError('parts')
  let { count, start, length } = found
  let end = from + found.end
  if (found.wideAt !== null) {
    let at = found.wideAt
    let wide = wideDirectory(await bytesOf(file.slice(at, at + 56)))
    if (!wide) {
      // Something stands in front of the ZIP, so its own numbers are off. The record is just before the other two.
      at = end - 20 - 56
      wide = wideDirectory(await bytesOf(file.slice(at, at + 56)))
    }
    if (wide) {
      ;({ count, start, length } = wide)
      end = at
    }
  }
  // A program that opens itself has its own code in front, and every place in the ZIP is counted from after it.
  const shift = Math.max(0, end - length - start)
  const items = readEntries(await bytesOf(file.slice(start + shift, start + shift + length)), 0, count, shift)
  if (items.length < Math.min(count, 0xffff) && count !== 0xffff) throw new ArchiveError('damaged')
  return items
}

const step = (work: (data: Uint8Array) => Uint8Array) =>
  new TransformStream<Uint8Array, Uint8Array>({ transform: (data, out) => out.enqueue(work(data)) })

async function drain(stream: ReadableStream<Uint8Array>, take: (data: Uint8Array) => void): Promise<void> {
  const reader = stream.getReader()
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return
      take(value)
    }
  } catch (error) {
    void reader.cancel().catch(() => undefined)
    throw error
  }
}

type Pipe = ReadableWritablePair<Uint8Array, Uint8Array>

/** The content of one entry. `onBytes` hears how much has been unpacked so far. */
export async function readZipItem(
  file: Blob,
  item: ZipItem,
  password = '',
  onBytes: (size: number) => void = () => undefined,
): Promise<Blob> {
  const { method, locked, size, offset } = item
  if (method !== 0 && method !== 8) throw new ArchiveError('method')
  const header = await bytesOf(file.slice(offset, offset + 30))
  const view = new DataView(header.buffer)
  if (header.length < 30 || view.getUint32(0, true) !== 0x04034b50) throw new ArchiveError('damaged')
  let start = offset + 30 + view.getUint16(26, true) + view.getUint16(28, true)
  let end = start + item.compressed
  if (end > file.size) throw new ArchiveError('cut')

  let decrypt: ((data: Uint8Array) => Uint8Array) | null = null
  let sealed: (() => Promise<boolean>) | null = null
  if (locked) {
    if (!password) throw new ArchiveError('locked')
    if (locked.kind === 'aes') {
      if (item.compressed < aesExtra(locked.strength)) throw new ArchiveError('damaged')
      const salt = saltLength(locked.strength)
      const front = await bytesOf(file.slice(start, start + salt + 2))
      const { cipher, hmac, check } = await aesKeys(password, front.slice(0, salt), locked.strength)
      if (!sameBytes(front.subarray(salt), check)) throw new ArchiveError('password')
      start += salt + 2
      end -= 10
      const seal = file.slice(end, end + 10)
      decrypt = (data) => {
        hmac.feed(data)
        return cipher.apply(data)
      }
      sealed = async () => sameBytes(hmac.end().subarray(0, 10), await bytesOf(seal))
    } else {
      const cipher = new OldCipher(password)
      const front = cipher.open(await bytesOf(file.slice(start, start + OLD_HEADER)))
      if (front[OLD_HEADER - 1] !== locked.check) throw new ArchiveError('password')
      start += OLD_HEADER
      decrypt = (data) => cipher.open(data)
    }
  }
  // One wrong password in 256 gets past the old lock, and shows only when what comes out makes no sense.
  const spoiled = () => new ArchiveError(locked?.kind === 'old' ? 'password' : 'damaged')

  const parts: Uint8Array[] = []
  let crc = crc32Init()
  let total = 0
  let stream: ReadableStream<Uint8Array> = file.slice(start, end).stream()
  if (decrypt) stream = stream.pipeThrough(step(decrypt))
  if (method === 8) {
    if (typeof DecompressionStream === 'undefined') throw new ArchiveError('browser')
    stream = stream.pipeThrough(new DecompressionStream('deflate-raw') as Pipe)
  }
  try {
    await drain(stream, (data) => {
      total += data.length
      // A file can claim to be small and unpack without end.
      if (total > size) throw spoiled()
      crc = crc32Feed(crc, data)
      parts.push(data)
      onBytes(total)
    })
  } catch (error) {
    // Asking for the file again after it was moved or changed on disk is not damage in the archive.
    if (error instanceof ArchiveError || (error instanceof DOMException && error.name === 'NotReadableError'))
      throw error
    throw spoiled()
  }
  if (sealed && !(await sealed())) throw new ArchiveError('damaged')
  // The newer kind of AES leaves the checksum out, since it says something about what is inside.
  const checked = !(locked?.kind === 'aes' && locked.version === 2)
  if (total !== size || (checked && crc32Final(crc) !== item.crc)) throw spoiled()
  return new Blob(parts as BlobPart[])
}
