/**
 * Builds a ZIP or a .tar.gz from files on disk, also with a password.
 *
 * The files are read bit by bit and the result is a Blob, which the browser
 * may keep on disk, so a large archive does not have to fit in memory twice.
 * Meant for a worker: call `packFiles` from `archiveJobs.ts`. For a handful of
 * small files made by a tool, `zipStore` is still the short way.
 */
import { ArchiveError } from './archiveError'
import { uniqueName } from './folder'
import { tarHeader, tarPadding } from './tar'
import { crc32Feed, crc32Final, crc32Init } from './zip'
import { aesKeys, OldCipher, saltLength } from './zipCrypt'

export type PackItem = {
  /** With its folders, such as `photos/2026/a.jpg`. */
  name: string
  data: Blob
  /** Milliseconds, as `File.lastModified` gives it. */
  modified?: number
}

export type PackOptions = {
  format: 'zip' | 'tar.gz'
  /** Make the files smaller. A file that does not shrink is put in as it is. */
  compress?: boolean
  password?: string
  /** `aes` is strong. `old` is weak, but Windows opens it without another program. */
  lock?: 'aes' | 'old'
}

type Bytes = Uint8Array<ArrayBuffer>
type Progress = (bytes: number) => void

const STRENGTH = 3
const LIMIT = 0xffffffff
const UTF8 = 0x0800

/** Packing these again takes time and saves nothing. */
const PACKED =
  /\.(?:jpe?g|png|webp|avif|hei[cf]|gif|mp[34]|m4[av]|mov|mkv|webm|avi|aac|ogg|opus|flac|zip|7z|rar|gz|tgz|bz2|xz|zst|docx|xlsx|pptx|epub|apk|jar)$/i

class Bin {
  private readonly bytes: number[] = []
  u16(...values: number[]): this {
    for (const value of values) this.bytes.push(value & 0xff, (value >>> 8) & 0xff)
    return this
  }
  u32(...values: number[]): this {
    for (const value of values) this.u16(value & 0xffff, value >>> 16)
    return this
  }
  u64(...values: number[]): this {
    for (const value of values) this.u32(value % 2 ** 32, Math.floor(value / 2 ** 32))
    return this
  }
  add(data: Uint8Array): this {
    for (const byte of data) this.bytes.push(byte)
    return this
  }
  get length(): number {
    return this.bytes.length
  }
  done(): Bytes {
    return new Uint8Array(this.bytes)
  }
}

async function each(stream: ReadableStream<Uint8Array>, take: (data: Uint8Array) => void): Promise<void> {
  const reader = stream.getReader()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return
    take(value)
  }
}

const joined = (parts: BlobPart[]) => new Blob(parts)

function dosTime(ms: number | undefined): [time: number, date: number] {
  const at = new Date(ms ?? Date.now())
  const year = at.getFullYear()
  // The format counts years from 1980, in seven bits.
  if (!(year >= 1980 && year <= 2107)) return [0, 0x21]
  return [
    (at.getHours() << 11) | (at.getMinutes() << 5) | (at.getSeconds() >> 1),
    ((year - 1980) << 9) | ((at.getMonth() + 1) << 5) | at.getDate(),
  ]
}

function deflater(): TransformStream<Uint8Array, Uint8Array> {
  if (typeof CompressionStream === 'undefined') throw new ArchiveError('browser')
  return new CompressionStream('deflate-raw') as unknown as TransformStream<Uint8Array, Uint8Array>
}

type Packed = { body: Blob; method: number; crc: number; size: number }

async function pack({ name, data }: PackItem, compress: boolean, onBytes: Progress): Promise<Packed> {
  let crc = crc32Init()
  let size = 0
  const look = (chunk: Uint8Array) => {
    crc = crc32Feed(crc, chunk)
    size += chunk.length
    onBytes(chunk.length)
  }
  if (!compress || !data.size || PACKED.test(name)) {
    await each(data.stream(), look)
    return { body: data, method: 0, crc: crc32Final(crc), size }
  }
  const parts: BlobPart[] = []
  const watched = new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, out) {
      look(chunk)
      out.enqueue(chunk)
    },
  })
  await each(data.stream().pipeThrough(watched).pipeThrough(deflater()), (chunk) => parts.push(chunk as Bytes))
  const small = joined(parts)
  const shrunk = small.size < data.size
  return { body: shrunk ? small : data, method: shrunk ? 8 : 0, crc: crc32Final(crc), size }
}

async function lockUp(
  { body, crc, size }: Packed,
  password: string,
  lock: 'aes' | 'old',
  onBytes: Progress,
): Promise<{ body: Blob; crc: number }> {
  const parts: BlobPart[] = []
  // Counted as a second pass over the file, whatever it shrank to.
  const share = body.size ? size / body.size : 0
  if (lock === 'old') {
    const cipher = new OldCipher(password)
    const header = crypto.getRandomValues(new Uint8Array(12))
    // Programs compare this byte to tell a wrong password at once.
    header[11] = crc >>> 24
    parts.push(cipher.lock(header))
    await each(body.stream(), (chunk) => {
      parts.push(cipher.lock(chunk))
      onBytes(chunk.length * share)
    })
    return { body: joined(parts), crc }
  }
  const salt = crypto.getRandomValues(new Uint8Array(saltLength(STRENGTH)))
  const { cipher, hmac, check } = await aesKeys(password, salt, STRENGTH)
  parts.push(salt, check as Bytes)
  await each(body.stream(), (chunk) => {
    const locked = cipher.apply(chunk)
    hmac.feed(locked)
    parts.push(locked)
    onBytes(chunk.length * share)
  })
  parts.push(hmac.end().slice(0, 10))
  // The checksum of the open file would tell others something about it, so this kind of lock leaves it out.
  return { body: joined(parts), crc: 0 }
}

async function buildZip(items: PackItem[], options: PackOptions, onBytes: Progress): Promise<Blob> {
  const { compress = true, password, lock = 'aes' } = options
  const out: BlobPart[] = []
  const directory = new Bin()
  let at = 0
  for (const item of items) {
    const name = new TextEncoder().encode(item.name)
    const [time, date] = dosTime(item.modified)
    const packed = await pack(item, compress, onBytes)
    const { size } = packed
    const strong = !!password && lock === 'aes'
    const { body, crc } = password ? await lockUp(packed, password, lock, onBytes) : packed
    const large = size >= LIMIT || body.size >= LIMIT
    const far = at >= LIMIT
    const flags = UTF8 | (password ? 1 : 0)
    const needs = strong ? 51 : large || far ? 45 : 20
    const method = strong ? 99 : packed.method
    const lockNote = new Bin()
    if (strong)
      lockNote.u16(0x9901, 7, 2).add(new TextEncoder().encode('AE')).add(Uint8Array.of(STRENGTH)).u16(packed.method)

    const numbers = (bin: Bin) =>
      bin.u16(flags, method, time, date).u32(crc, large ? LIMIT : body.size, large ? LIMIT : size)

    const local = new Bin().u32(0x04034b50).u16(needs)
    const localExtra = new Bin()
    if (large) localExtra.u16(1, 16).u64(size, body.size)
    localExtra.add(lockNote.done())
    numbers(local).u16(name.length, localExtra.length).add(name).add(localExtra.done())
    out.push(local.done(), body)

    const centralExtra = new Bin()
    if (large || far) {
      centralExtra.u16(1, (large ? 16 : 0) + (far ? 8 : 0))
      if (large) centralExtra.u64(size, body.size)
      if (far) centralExtra.u64(at)
    }
    centralExtra.add(lockNote.done())
    directory.u32(0x02014b50).u16(needs, needs)
    numbers(directory)
      .u16(name.length, centralExtra.length, 0, 0, 0)
      .u32(0, far ? LIMIT : at)
      .add(name)
      .add(centralExtra.done())
    at += local.length + body.size
  }
  const list = directory.done()
  const end = new Bin()
  const many = items.length >= 0xffff
  if (many || at >= LIMIT || list.length >= LIMIT) {
    end.u32(0x06064b50).u64(44).u16(45, 45).u32(0, 0).u64(items.length, items.length, list.length, at)
    end
      .u32(0x07064b50, 0)
      .u64(at + list.length)
      .u32(1)
  }
  const count = many ? 0xffff : items.length
  end.u32(0x06054b50).u16(0, 0, count, count).u32(list.length, Math.min(at, LIMIT)).u16(0)
  return new Blob([...out, list, end.done()], { type: 'application/zip' })
}

async function buildTar(items: PackItem[], onBytes: Progress): Promise<Blob> {
  if (typeof CompressionStream === 'undefined') throw new ArchiveError('browser')
  async function* pieces(): AsyncGenerator<Uint8Array> {
    for (const { name, data, modified } of items) {
      const header = tarHeader(name, data.size, Math.max(0, Math.floor((modified ?? Date.now()) / 1000)))
      if (!header) continue
      yield header
      const reader = data.stream().getReader()
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        onBytes(value.length)
        yield value
      }
      yield tarPadding(data.size)
    }
    yield new Uint8Array(1024)
  }
  const source = pieces()
  const tar = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const { done, value } = await source.next()
      if (done) controller.close()
      // An empty piece would leave the reader waiting for a pull that never comes.
      else controller.enqueue(value.length ? value : new Uint8Array(0))
    },
  })
  const parts: BlobPart[] = []
  const squeeze = new CompressionStream('gzip') as unknown as TransformStream<Uint8Array, Uint8Array>
  await each(tar.pipeThrough(squeeze), (chunk) => parts.push(chunk as Bytes))
  return new Blob(parts, { type: 'application/gzip' })
}

/** Two entries with one name would leave only the last of them after unpacking, so each gets a name of its own. */
export function buildArchive(
  items: PackItem[],
  options: PackOptions,
  onBytes: Progress = () => undefined,
): Promise<Blob> {
  const used = new Set<string>()
  const named = items.map((item) => ({ ...item, name: uniqueName(item.name.replaceAll('\\', '/'), used) }))
  return options.format === 'zip' ? buildZip(named, options, onBytes) : buildTar(named, onBytes)
}
