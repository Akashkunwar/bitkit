// @vitest-environment node
import { createCipheriv, createHmac } from 'node:crypto'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { gzipSync } from 'node:zlib'
import { describe, expect, it, vi } from 'vitest'
import { ArchiveError } from '../lib/archiveError'
import { openArchive } from '../lib/archiveOpen'
import { crc32, zipStore } from '../lib/zip'
import { buildArchive, type PackOptions } from '../lib/zipBuild'
import { AesCounter, HmacSha1 } from '../lib/zipCrypt'
import { unzip, zipIndex } from '../lib/zipRead'

// Made by bsdtar 3.5.3 (AES) and by Info-ZIP 3.0 (the old lock) from a/readme.txt, b/readme.txt and b/long.txt.
const AES_256 =
  'UEsDBBQAAAAAAPVIn10AAAAAAAAAAAAAAAACACAAYS91eAsAAQT1AQAABAAAAABVVA0ABwfONWsHzjVrB841a1BLAwQUAAkAYwD1SJ9dAAAAAAAA' +
  'AAAAAAAADAArAGEvcmVhZG1lLnR4dHV4CwABBPUBAAAEAAAAAAGZBwACAEFFAwgAVVQNAAcHzjVrB841awfONWs+leYQGvl6TDtbNVQ7OZUGbbYU' +
  '2MM2RfNpZ388/MwiSgjZgZRQSwcIAAAAACQAAAAGAAAAUEsDBBQAAAAAAPVIn10AAAAAAAAAAAAAAAACACAAYi91eAsAAQT1AQAABAAAAABVVA0A' +
  'BwfONWsHzjVrB841a1BLAwQUAAkAYwD1SJ9dAAAAAAAAAAAAAAAACgArAGIvbG9uZy50eHR1eAsAAQT1AQAABAAAAAABmQcAAQBBRQMIAFVUDQAH' +
  'B841awfONWsHzjVrSVYO5fOAT/yN+g8/0qWAa4NbOmV1kKNz2uI9j/Nh8S2mO4pPjTWd27b9X+DfiIDXyEh1M66O1u0Eo5MPfGLowgUKqRik/3o7' +
  'UEsHCEsA/oxIAAAAUBQAAFBLAwQUAAkAYwD1SJ9dAAAAAAAAAAAAAAAADAArAGIvcmVhZG1lLnR4dHV4CwABBPUBAAAEAAAAAAGZBwABAEFFAwgA' +
  'VVQNAAcHzjVrB841awfONWvVNcdbhyDFuX7gUDTayC/RfbZ2TgTZuBr7Ei6BEcf0YxHeUkS64CX0zfbGT8fBz2wvQintZwBQSwcI6ArS+DYAAAAX' +
  'AAAAUEsBAhQDFAAAAAAA9UifXQAAAAAAAAAAAAAAAAIAGAAAAAAAAAAAAO1BAAAAAGEvdXgLAAEE9QEAAAQAAAAAVVQFAAEHzjVrUEsBAhQDFAAJ' +
  'AGMA9UifXQAAAAAkAAAABgAAAAwAIwAAAAAAAAAAAKSBQAAAAGEvcmVhZG1lLnR4dHV4CwABBPUBAAAEAAAAAAGZBwACAEFFAwgAVVQFAAEHzjVr' +
  'UEsBAhQDFAAAAAAA9UifXQAAAAAAAAAAAAAAAAIAGAAAAAAAAAAAAO1ByQAAAGIvdXgLAAEE9QEAAAQAAAAAVVQFAAEHzjVrUEsBAhQDFAAJAGMA' +
  '9UifXUsA/oxIAAAAUBQAAAoAIwAAAAAAAAAAAKSBCQEAAGIvbG9uZy50eHR1eAsAAQT1AQAABAAAAAABmQcAAQBBRQMIAFVUBQABB841a1BLAQIU' +
  'AxQACQBjAPVIn13oCtL4NgAAABcAAAAMACMAAAAAAAAAAACkgbQBAABiL3JlYWRtZS50eHR1eAsAAQT1AQAABAAAAAABmQcAAQBBRQMIAFVUBQAB' +
  'B841a1BLBQYAAAAABQAFAKUBAABPAgAAAAA='
const AES_128 =
  'UEsDBBQACQBjAPVIn10AAAAAAAAAAAAAAAAMACsAYS9yZWFkbWUudHh0dXgLAAEE9QEAAAQAAAAAAZkHAAIAQUUBCABVVA0ABwfONWsHzjVrB841' +
  'a89pV3UONNbf0iCOv44hK59jddBHx19PFHsHSMFQSwcIAAAAABwAAAAGAAAAUEsDBBQACQBjAPVIn10AAAAAAAAAAAAAAAAKACsAYi9sb25nLnR4' +
  'dHV4CwABBPUBAAAEAAAAAAGZBwABAEFFAQgAVVQNAAcHzjVrB841awfONWu3yWaOm87osgX32L0h507UMKRF3OGkJnKb3L2HDpbFj4MKYHEoG2yQ' +
  'tZiEMckESE5TrQQ5qT0k9iMn89tDP2JOUEsHCEsA/oxAAAAAUBQAAFBLAQIUAxQACQBjAPVIn10AAAAAHAAAAAYAAAAMACMAAAAAAAAAAACkgQAA' +
  'AABhL3JlYWRtZS50eHR1eAsAAQT1AQAABAAAAAABmQcAAgBBRQEIAFVUBQABB841a1BLAQIUAxQACQBjAPVIn11LAP6MQAAAAFAUAAAKACMAAAAA' +
  'AAAAAACkgYEAAABiL2xvbmcudHh0dXgLAAEE9QEAAAQAAAAAAZkHAAEAQUUBCABVVAUAAQfONWtQSwUGAAAAAAIAAgC4AAAAJAEAAAAA'
const OLD_LOCK =
  'UEsDBAoAAAAAAPZIn10AAAAAAAAAAAAAAAACABwAYS9VVAkAAwfONWsHzjVrdXgLAAEE9QEAAAQAAAAAUEsDBAoACQAAAPZIn10qs0rHEgAAAAYA' +
  'AAAMABwAYS9yZWFkbWUudHh0VVQJAAMHzjVrB841a3V4CwABBPUBAAAEAAAAAGlcxB16vVjoGwbw/SPGWrMtHFBLBwgqs0rHEgAAAAYAAABQSwME' +
  'CgAAAAAA9kifXQAAAAAAAAAAAAAAAAIAHABiL1VUCQADB841awfONWt1eAsAAQT1AQAABAAAAABQSwMEFAAJAAgA9kifXUsA/ow4AAAAUBQAAAoA' +
  'HABiL2xvbmcudHh0VVQJAAMHzjVrB841a3V4CwABBPUBAAAEAAAAABN5NRHU6dGaYZx3JiHU7e4EO8FbMnDOmuwG77QyBBKYTzCtPVwWTJ+l2+Op' +
  '15lBxodTvvAVMDlhUEsHCEsA/ow4AAAAUBQAAFBLAwQKAAkAAAD2SJ9d6ArS+CMAAAAXAAAADAAcAGIvcmVhZG1lLnR4dFVUCQADB841awfONWt1' +
  'eAsAAQT1AQAABAAAAAAzc10UTMSiHQPDije42rawwIwLUl4Y79/L3fLsg7Cq4RRM8FBLBwjoCtL4IwAAABcAAABQSwECHgMKAAAAAAD2SJ9dAAAA' +
  'AAAAAAAAAAAAAgAYAAAAAAAAABAA7UEAAAAAYS9VVAUAAwfONWt1eAsAAQT1AQAABAAAAABQSwECHgMKAAkAAAD2SJ9dKrNKxxIAAAAGAAAADAAY' +
  'AAAAAAABAAAApIE8AAAAYS9yZWFkbWUudHh0VVQFAAMHzjVrdXgLAAEE9QEAAAQAAAAAUEsBAh4DCgAAAAAA9kifXQAAAAAAAAAAAAAAAAIAGAAA' +
  'AAAAAAAQAO1BpAAAAGIvVVQFAAMHzjVrdXgLAAEE9QEAAAQAAAAAUEsBAh4DFAAJAAgA9kifXUsA/ow4AAAAUBQAAAoAGAAAAAAAAQAAAKSB4AAA' +
  'AGIvbG9uZy50eHRVVAUAAwfONWt1eAsAAQT1AQAABAAAAABQSwECHgMKAAkAAAD2SJ9d6ArS+CMAAAAXAAAADAAYAAAAAAABAAAApIFsAQAAYi9y' +
  'ZWFkbWUudHh0VVQFAAMHzjVrdXgLAAEE9QEAAAQAAAAAUEsFBgAAAAAFAAUAhAEAAOUBAAAAAA=='
const SEVEN_Z =
  'N3q8ryccAANuF0MM9wAAAAAAAAAiAAAAAAAAAIimq44AMxpKrAxyGVXg+fSNpT6mbLLONGMSrhq56RM436iwqvhIe83Oj7qQ9E6OkPpefNwAgqFW' +
  '0/PuuOb/0GHEUxjZs6aKJY0T///91iAAAACBMweuD9KN0v1AwJDTQ8Th+eiyAFkpNoxBcOFudgvzGXFeNlFVHV+QZN3h9sX/P+yUFWWs2gEe3d6t' +
  'fk9sKUsyn04hX9E4gc1p9nZUEfat/cZY5nwuhY17r/01OS2hRaCJog8ZGLkT4UUTj2Mtc1sMCb27m/Aak8E8vK31J09bmZlC8/NCb3rmV1HbjwEq' +
  '2OL8Xx3H0YQzHFL7YUbRKuUKtTT9t//8yUgAFwZMAQmAqwAHCwEAASMDAQEFXQAAgAAMgSoKASnM7oEAAA=='

const fromBase64 = (text: string, name: string) => new File([Buffer.from(text, 'base64')], name)
const utf8 = (text: string) => new TextEncoder().encode(text)
const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString('hex')
const LONG = 'line of text\n'.repeat(400)

async function contents(file: File, password = ''): Promise<Record<string, string>> {
  const archive = await openArchive(file)
  const out: Record<string, string> = {}
  await archive.read(
    archive.entries.map(({ index }) => index),
    password,
    async (index, content) => {
      out[archive.entries.find((entry) => entry.index === index)!.name] = await content.text()
    },
  )
  return out
}

const codeOf = (work: Promise<unknown>) =>
  work.then(
    () => 'none',
    (error: unknown) => (error instanceof ArchiveError ? error.code : String(error)),
  )

describe('the parts of a ZIP lock', () => {
  it('gives the pads of the AES standard', () => {
    // SP 800-38A counts from the high end, so only the first block, with a count of 1 at the low end, can be compared.
    const key = Uint8Array.from({ length: 32 }, (_, i) => i)
    for (const size of [16, 24, 32]) {
      const ecb = createCipheriv(`aes-${size * 8}-ecb`, key.slice(0, size), null).setAutoPadding(false)
      const blocks = Buffer.alloc(16 * 300)
      for (let i = 0; i < 300; i += 1) blocks.writeUInt32LE(i + 1, i * 16)
      const pads = new Uint8Array(ecb.update(blocks))
      const cipher = new AesCounter(key.slice(0, size))
      // In uneven pieces, as they come from a file.
      const got = [1, 15, 16, 33, 1000, 3735].flatMap((length) => [...cipher.apply(new Uint8Array(length))])
      expect(hex(Uint8Array.from(got))).toBe(hex(pads))
    }
  })

  it('signs like any other HMAC-SHA1, whatever the pieces', () => {
    const data = Uint8Array.from({ length: 1000 }, (_, i) => (i * 31) & 255)
    for (const length of [0, 55, 56, 64, 119, 1000]) {
      const hmac = new HmacSha1(utf8('key'))
      for (let at = 0; at < length; at += 37) hmac.feed(data.subarray(at, Math.min(length, at + 37)))
      const expected = createHmac('sha1', 'key').update(data.subarray(0, length)).digest('hex')
      expect(hex(hmac.end())).toBe(expected)
    }
  })
})

describe('a ZIP with a password', () => {
  it.each([
    ['AES-256 from bsdtar', AES_256, 'पास1'],
    ['the old lock from Info-ZIP', OLD_LOCK, 'secret'],
  ])('opens: %s', async (_, data, password) => {
    const file = fromBase64(data, 'locked.zip')
    const { entries } = await openArchive(file)
    expect(entries.every((entry) => entry.locked)).toBe(true)
    expect(await contents(file, password)).toEqual({
      'a/readme.txt': 'first\n',
      'b/readme.txt': 'second हिंदी\n',
      'b/long.txt': LONG,
    })
  })

  it('opens AES-128 too', async () => {
    const found = await contents(fromBase64(AES_128, 'x.zip'), 'secret')
    expect(found).toEqual({ 'a/readme.txt': 'first\n', 'b/long.txt': LONG })
  })

  it('never hands over locked bytes', async () => {
    for (const data of [AES_256, OLD_LOCK]) {
      const file = fromBase64(data, 'locked.zip')
      expect(await codeOf(contents(file))).toBe('locked')
      expect(await codeOf(contents(file, 'wrong'))).toBe('password')
      await expect(unzip(new Uint8Array(await file.arrayBuffer()))).rejects.toThrow(/locked/)
    }
  })

  it('finds out about a wrong password that slips past the first check of the old lock', async () => {
    const made = await buildArchive([{ name: 'a.txt', data: new Blob(['some words']) }], {
      format: 'zip',
      password: 'right',
      lock: 'old',
    })
    const file = new File([made], 'a.zip')
    const codes = new Set<string>()
    for (let i = 0; i < 1500; i += 1) codes.add(await codeOf(contents(file, `no${i}`)))
    expect([...codes]).toEqual(['password'])
  })

  it('notices when a locked file was changed', async () => {
    const made = await buildArchive([{ name: 'a.txt', data: new Blob([LONG]) }], { format: 'zip', password: 'k' })
    const bytes = new Uint8Array(await made.arrayBuffer())
    bytes[80] ^= 1
    expect(await codeOf(contents(new File([bytes], 'a.zip'), 'k'))).toBe('damaged')
  })
})

describe('making an archive', () => {
  const items = [
    { name: 'शादी/सूची.txt', data: new Blob([LONG]), modified: Date.UTC(2026, 11, 22, 10, 30, 8) },
    { name: 'empty.txt', data: new Blob([]) },
    { name: 'photo.jpg', data: new Blob([Uint8Array.from({ length: 5000 }, (_, i) => (i * 7919) & 255)]) },
    { name: 'photo.jpg', data: new Blob(['another']) },
  ]
  const kinds: PackOptions[] = [
    { format: 'zip', compress: true },
    { format: 'zip', compress: false },
    { format: 'zip', compress: true, password: 'पास वर्ड', lock: 'aes' },
    { format: 'zip', compress: true, password: 'secret', lock: 'old' },
    { format: 'tar.gz' },
  ]
  it.each(kinds)('comes back whole: %o', async (options) => {
    let told = 0
    const made = await buildArchive(items, options, (bytes) => (told += bytes))
    const file = new File([made], 'made')
    const archive = await openArchive(file)
    expect(archive.entries.map(({ name, size }) => [name, size])).toEqual([
      ['शादी/सूची.txt', LONG.length],
      ['empty.txt', 0],
      ['photo.jpg', 5000],
      ['photo (2).jpg', 7],
    ])
    expect(archive.entries.some((entry) => entry.locked)).toBe(!!options.password)
    const back: string[] = []
    await archive.read([0, 1, 2, 3], options.password ?? '', async (_, content) => {
      back.push(hex(new Uint8Array(await content.arrayBuffer())))
    })
    expect(back).toEqual(
      await Promise.all(items.map(async ({ data }) => hex(new Uint8Array(await data.arrayBuffer())))),
    )
    // A lock is a second pass over every file.
    expect(Math.round(told)).toBe((LONG.length + 5007) * (options.password ? 2 : 1))
  })

  it('shrinks text and dates every file', async () => {
    const made = new Uint8Array(await (await buildArchive(items, { format: 'zip', compress: true })).arrayBuffer())
    expect(zipIndex(made)[0].compressed).toBeLessThan(LONG.length / 10)
    const view = new DataView(made.buffer)
    // 22 December 2026, 10:30:08.
    expect(view.getUint16(12, true)).toBe((46 << 9) | (12 << 5) | 22)
    expect(view.getUint16(10, true)).toBe((10 << 11) | (30 << 5) | 4)
  })
})

describe('archives of other kinds', () => {
  it('reads a ZIP behind other bytes, and old names', async () => {
    const zip = zipStore([{ name: 'caf?.txt', data: utf8('x') }])
    // The name as an old Windows program writes it: no mark for UTF-8, and é as 0x82.
    const at = [30, zip.length - 22 - 8].map((from) => from + 3)
    for (const i of at) zip[i] = 0x82
    zip[7] = 0
    zip[zip.length - 22 - 8 - 46 + 9] = 0
    const file = new File([utf8('#!/bin/sh starts here'), zip as BlobPart], 'setup.exe')
    expect(await contents(file)).toEqual({ 'café.txt': 'x' })
  })

  it('tells a ZIP that was cut short from a damaged one', async () => {
    const zip = zipStore([{ name: 'a.txt', data: utf8('hello') }])
    expect(await codeOf(openArchive(new File([zip.slice(0, 60)], 'a.zip')))).toBe('cut')
    zip[36] ^= 1
    expect(await codeOf(contents(new File([zip as BlobPart], 'a.zip')))).toBe('damaged')
  })

  it('opens a plain .gz under the name it keeps', async () => {
    expect(await contents(new File([gzipSync('one') as BlobPart], 'notes.txt.gz'))).toEqual({ 'notes.txt': 'one' })
    expect(await codeOf(openArchive(new File(['just text'], 'x.zip')))).toBe('unknown')
    expect(await codeOf(openArchive(new File([], 'x.rar')))).toBe('empty')
  })

  it('leaves out what a Mac adds for itself, and says how much', async () => {
    const zip = zipStore([
      { name: 'a.txt', data: utf8('1') },
      { name: '__MACOSX/._a.txt', data: utf8('2') },
      { name: '.DS_Store', data: utf8('3') },
    ])
    const { entries, system } = await openArchive(new File([zip as BlobPart], 'a.zip'))
    expect([entries.map(({ name }) => name), system]).toEqual([['a.txt'], 2])
  })
})

vi.mock('libarchive.js/dist/libarchive.wasm?url', () => ({
  default: pathToFileURL(`${process.cwd()}/node_modules/libarchive.js/dist/libarchive.wasm`).href,
}))

/** A RAR in the newer format, with one file that is stored as it is. */
function rar5(name: string, data: Uint8Array, lock: number[] = []): Uint8Array {
  const vint = (value: number): number[] => (value < 128 ? [value] : [(value & 127) | 128, ...vint(value >>> 7)])
  const u32 = (value: number) => [value & 255, (value >>> 8) & 255, (value >>> 16) & 255, value >>> 24]
  const block = (body: number[]) => {
    const sized = [...vint(body.length), ...body]
    return [...u32(crc32(Uint8Array.from(sized))), ...sized]
  }
  const label = [...utf8(name)]
  const head = [
    2,
    lock.length ? 3 : 2,
    ...(lock.length ? [lock.length] : []),
    ...vint(data.length),
    4,
    ...vint(data.length),
    0,
    ...u32(crc32(data)),
    0,
    1,
    label.length,
  ]
  return Uint8Array.from([
    ...[0x52, 0x61, 0x72, 0x21, 0x1a, 7, 1, 0],
    ...block([1, 0, 0]),
    ...block([...head, ...label, ...lock]),
    ...data,
    ...block([5, 0, 0]),
  ])
}

describe('RAR and 7z', () => {
  // The program inside looks for these when it runs in Node.
  Object.assign(globalThis, { require: createRequire(import.meta.url), __dirname: '.' })

  it('opens a 7z with folders and names in Hindi', async () => {
    expect(await contents(fromBase64(SEVEN_Z, 'x.7z'))).toEqual({
      'a/readme.txt': 'first\n',
      'b/readme.txt': 'second हिंदी\n',
      'b/long.txt': LONG,
    })
  })

  it('opens a RAR, and says so when the end is missing', async () => {
    const rar = rar5('दस्तावेज़/नोट.txt', utf8('hello'))
    expect(await contents(new File([rar as BlobPart], 'x.rar'))).toEqual({ 'दस्तावेज़/नोट.txt': 'hello' })
    rar[rar.length - 9] ^= 1
    expect(await codeOf(contents(new File([rar as BlobPart], 'x.rar')))).toBe('damaged')
    const seven = Buffer.from(SEVEN_Z, 'base64')
    expect(await codeOf(openArchive(new File([seven.subarray(0, 120)], 'x.7z')))).toBe('cut')
  })

  it('says that a RAR is locked, and never hands over its locked bytes', async () => {
    const lock = [48, 1, 0, 1, 15, ...new Array<number>(44).fill(7)]
    lock[0] = lock.length - 1
    expect(await codeOf(openArchive(new File([rar5('a.txt', utf8('0123'), lock) as BlobPart], 'x.rar')))).toBe('sealed')
  })
})
