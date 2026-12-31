import { deflateRawSync, gzipSync, inflateRawSync } from 'node:zlib'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { gunzip, readTar, tarExtract, tarPack } from '../lib/tar'
import { crc32, zipDeflate, zipStore } from '../lib/zip'
import { zipIndex } from '../lib/zipRead'

const bytesOf = (text: string) => new TextEncoder().encode(text)
const textOf = (bytes: Uint8Array) => new TextDecoder().decode(bytes)
const join = (...parts: Uint8Array[]) => new Uint8Array(Buffer.concat(parts))

/** Browsers refuse anything after the first part of a gzip file. Node reads on, which would hide the bug. */
class StrictGunzip {
  readable: ReadableStream<Uint8Array>
  writable: WritableStream<Uint8Array>
  constructor() {
    const got: Uint8Array[] = []
    const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>({
      transform: (chunk) => void got.push(chunk),
      flush: (out) => {
        const all = Buffer.concat(got)
        const body = all.subarray(10)
        const { buffer, engine } = inflateRawSync(body, { info: true } as object) as unknown as {
          buffer: Buffer
          engine: { bytesWritten: number }
        }
        if (body.length - engine.bytesWritten !== 8) throw new TypeError('Junk found after end of compressed data.')
        if (body.readUInt32LE(body.length - 4) !== buffer.length) throw new TypeError('Wrong size.')
        if (body.readUInt32LE(body.length - 8) !== crc32(buffer)) throw new TypeError('Wrong checksum.')
        out.enqueue(new Uint8Array(buffer))
      },
    })
    this.readable = readable
    this.writable = writable
  }
}

describe('gzip files in several parts', () => {
  beforeEach(() => vi.stubGlobal('DecompressionStream', StrictGunzip))
  afterEach(() => vi.unstubAllGlobals())
  const gz = (text: string) => new Uint8Array(gzipSync(text))

  it('are joined, with or without zeros at the end', async () => {
    expect(textOf(await gunzip(gz('one')))).toBe('one')
    expect(textOf(await gunzip(join(gz('one, '), gz('two, '), gz('three'))))).toBe('one, two, three')
    for (const zeros of [1, 3, 512, 10_240]) {
      expect(textOf(await gunzip(join(gz('one, '), gz('two'), new Uint8Array(zeros))))).toBe('one, two')
      // The size at the end of a part is mostly zeros itself, and an empty part ends with eight of them.
      expect(textOf(await gunzip(join(gz('padded'), gz(''), new Uint8Array(zeros))))).toBe('padded')
    }
  })

  it('are not cut where the content only looks like a new part', async () => {
    const inner = Buffer.from([0x1f, 0x8b, 8, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18])
    const stored = deflateRawSync(inner, { level: 0 })
    const plain = gzipSync(inner)
    const part = join(plain.subarray(0, 10), stored, plain.subarray(-8))
    expect(await gunzip(join(part, gz('end')))).toEqual(join(inner, bytesOf('end')))
  })

  it('are still called damaged when a part is broken', async () => {
    const broken = gz('two two two two')
    broken[14] ^= 0xff
    await expect(gunzip(join(gz('one'), broken))).rejects.toThrow(/damaged/)
    await expect(gunzip(gz('cut short').slice(0, -4))).rejects.toThrow(/damaged/)
    await expect(gunzip(join(gz('one'), bytesOf('junk')))).rejects.toThrow(/damaged/)
  })
})

/** A header for something other than a file, made from the header of an empty file. */
function special(name: string, type: string, target = ''): Uint8Array {
  const block = tarPack([{ name, data: new Uint8Array() }], 0).slice(0, 512)
  block[156] = type.charCodeAt(0)
  block.set(bytesOf(target), 157)
  block.fill(0x20, 148, 156)
  const sum = block.reduce((all, byte) => all + byte, 0)
  block.set(bytesOf(sum.toString(8).padStart(6, '0') + '\0 '), 148)
  return block
}

describe('links inside a tar', () => {
  const file = tarPack([{ name: 'a/photo.txt', data: bytesOf('hello') }], 0).slice(0, 1024)
  const end = new Uint8Array(1024)

  it('gives a hard link the content of its file, and lists the rest', () => {
    const { files, skipped } = readTar(
      join(
        file,
        special('b/same.txt', '1', 'a/photo.txt'),
        special('shortcut', '2', '../x'),
        special('lost', '1', 'nowhere'),
        special('tty', '3'),
        end,
      ),
    )
    expect(files.map(({ name, data }) => [name, textOf(data)])).toEqual([
      ['a/photo.txt', 'hello'],
      ['b/same.txt', 'hello'],
    ])
    expect(skipped).toEqual([
      { name: 'shortcut', kind: 'link', target: '../x' },
      { name: 'lost', kind: 'link', target: 'nowhere' },
      { name: 'tty', kind: 'device' },
    ])
  })
})

describe('names inside an archive', () => {
  const same = ['a.jpg', 'a.jpg', 'a-2.jpg', 'A.JPG', 'x/a.jpg', 'a (2).jpg'].map((name, i) => ({
    name,
    data: bytesOf(String(i)),
  }))
  const apart = (names: string[]) => new Set(names.map((name) => name.toLowerCase())).size === names.length

  it('are never used twice, in any kind of archive', async () => {
    for (const bytes of [zipStore(same), await zipDeflate(same)]) {
      const names = zipIndex(bytes).map((entry) => entry.name)
      expect(names).toHaveLength(same.length)
      expect(apart(names), names.join()).toBe(true)
    }
    const packed = tarExtract(tarPack(same))
    expect(apart(packed.map((entry) => entry.name))).toBe(true)
    expect(packed.map((entry) => textOf(entry.data))).toEqual(['0', '1', '2', '3', '4', '5'])
  })
})
