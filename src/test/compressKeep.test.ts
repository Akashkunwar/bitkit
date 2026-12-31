// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyFilenamePattern, mimeToExt } from '../lib/format'
import { compressImage } from '../lib/image/compress'

/** A canvas whose output size is a plain function of pixels and quality, so each rule can be pinned down. */
const JPEG_BYTES = Uint8Array.from([0xff, 0xd8, 0xff, 0xda, 0x00, 0x02, 0x11, 0xff, 0xd9])
const PNG_BYTES = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0, 73, 69, 78, 68, 0, 0, 0, 0])

function photo(kind: 'jpeg' | 'png', size: number, tail?: number[]): File {
  const bytes = new Uint8Array(size)
  if (kind === 'jpeg') {
    bytes.set(JPEG_BYTES.subarray(0, 6))
    bytes.set(tail ?? [0xff, 0xd9], size - (tail?.length ?? 2))
  } else {
    bytes.set(PNG_BYTES.subarray(0, 8))
    new DataView(bytes.buffer).setUint32(8, size - 32)
    bytes.set([73, 68, 65, 84], 12)
    bytes.set(PNG_BYTES.subarray(8), size - 12)
  }
  return new File([bytes], `a.${kind}`, { type: `image/${kind}` })
}

/** Bytes per pixel at quality 1. */
let density = 1

beforeEach(() => {
  density = 1
  vi.stubGlobal('createImageBitmap', async () => ({ width: 100, height: 100, close: () => undefined }))
  vi.stubGlobal(
    'OffscreenCanvas',
    class {
      constructor(
        public width: number,
        public height: number,
      ) {}
      getContext() {
        return { fillRect: () => undefined, drawImage: () => undefined }
      }
      async convertToBlob({ type, quality }: { type: string; quality: number }) {
        const q = type === 'image/png' ? 1 : quality
        return new Blob([new Uint8Array(Math.round(this.width * this.height * density * q))], { type })
      }
    },
  )
})
afterEach(() => vi.unstubAllGlobals())

describe('never returning a bigger file', () => {
  const cap = 450 * 1024

  it('keeps a JPEG that encoding again would only inflate', async () => {
    const file = photo('jpeg', 5000)
    const result = await compressImage(file, { mime: 'image/jpeg', maxBytes: cap, neverGrow: true })
    expect(result.keptOver).toBe(9500)
    expect(new Uint8Array(await result.blob.arrayBuffer())).toEqual(new Uint8Array(await file.arrayBuffer()))
    expect(result).toMatchObject({ width: 100, height: 100, withinLimit: true })
    const uncapped = await compressImage(file, { mime: 'image/jpeg', neverGrow: true })
    expect(uncapped.blob.size).toBe(5000)
  })

  it('keeps the original format when the one asked for would be bigger', async () => {
    const result = await compressImage(photo('png', 3000), { mime: 'image/jpeg', maxBytes: cap, neverGrow: true })
    expect(result.blob.type).toBe('image/png')
    expect(result.blob.size).toBe(3000)
    expect(result.keptOver).toBe(9500)
  })

  it('does not shrink the pixels of a PNG that was already under the limit', async () => {
    density = 4
    const result = await compressImage(photo('png', 9000), { mime: 'image/png', maxBytes: 10_000, neverGrow: true })
    expect(result).toMatchObject({ width: 100, height: 100 })
    expect(result.blob.size).toBe(9000)
  })

  it('still compresses when that helps', async () => {
    const result = await compressImage(photo('jpeg', 20_000), { mime: 'image/jpeg', maxBytes: cap, neverGrow: true })
    expect(result.blob.size).toBe(9500)
    expect(result.keptOver).toBeUndefined()
  })

  it('still meets a limit the original is over', async () => {
    const result = await compressImage(photo('jpeg', 5000), { mime: 'image/jpeg', maxBytes: 4000, neverGrow: true })
    expect(result.keptOver).toBeUndefined()
    expect(result.blob.size).toBeLessThanOrEqual(4000)
    expect(result.withinLimit).toBe(true)
  })

  it('stays under the original size when shrinking the picture too', async () => {
    const result = await compressImage(photo('jpeg', 5000), {
      mime: 'image/jpeg',
      width: 90,
      height: 90,
      maxBytes: cap,
      neverGrow: true,
    })
    expect(result).toMatchObject({ width: 90, height: 90 })
    expect(result.blob.size).toBeLessThan(5000)
  })

  it('never hands back the hidden data of a kept original', async () => {
    const file = photo('jpeg', 5000, [0xff, 0xd9, ...new TextEncoder().encode('second photo with GPS')])
    const result = await compressImage(file, { mime: 'image/jpeg', maxBytes: cap, neverGrow: true })
    expect(await result.blob.text()).not.toContain('GPS')
  })

  it('does not call the stump of a broken WebP a kept original', async () => {
    const bytes = new Uint8Array(9000)
    bytes.set(new TextEncoder().encode('RIFF'))
    new DataView(bytes.buffer).setUint32(4, 20_000, true)
    bytes.set(new TextEncoder().encode('WEBPVP8 '), 8)
    new DataView(bytes.buffer).setUint32(16, 19_000, true)
    const file = new File([bytes], 'cut.webp', { type: 'image/webp' })
    const result = await compressImage(file, { mime: 'image/webp', maxBytes: cap, neverGrow: true })
    expect(result.keptOver).toBeUndefined()
    expect(result.blob.size).toBeGreaterThan(1000)
  })

  it('keeps a small AVIF only when it holds no tags', async () => {
    const box = (type: string, body: number[]) => [0, 0, 0, body.length + 8, ...new TextEncoder().encode(type), ...body]
    const ftyp = box('ftyp', [...new TextEncoder().encode('avif'), 0, 0, 0, 0, ...new TextEncoder().encode('avif')])
    const meta = box('meta', [
      ...[0, 0, 0, 0],
      ...box('iinf', [0, 0, 0, 0, 0, 0]),
      ...box('iloc', [1, 0, 0, 0, 0x44, 0, 0, 0]),
    ])
    const avif = (extra: number[]) =>
      new File([Uint8Array.from([...ftyp, ...meta, ...box('mdat', new Array(200).fill(7)), ...extra])], 'a.avif', {
        type: 'image/avif',
      })
    const options = { mime: 'image/jpeg', maxBytes: cap, neverGrow: true } as const
    const kept = await compressImage(avif([]), options)
    expect(kept.blob.type).toBe('image/avif')
    expect(kept.keptOver).toBe(9500)
    expect((await compressImage(avif([1, 2, 3]), options)).blob.type).toBe('image/jpeg')
  })

  it('keeps shrinking until a tight limit is met', async () => {
    const result = await compressImage(photo('png', 5000), { mime: 'image/png', maxBytes: 200, neverGrow: true })
    expect(result.withinLimit).toBe(true)
    expect(result.blob.size).toBeLessThanOrEqual(200)
  })

  it('names files in any script, and by what was really made', () => {
    expect(applyFilenamePattern('{original}', { original: 'मेरी फ़ोटो.jpg', ext: mimeToExt('image/avif') })).toBe(
      'मेरी-फ़ोटो.avif',
    )
    expect(applyFilenamePattern('{original}-stripped', { original: 'カメラ/写真?.png', ext: 'png' })).toBe(
      'カメラ-写真-stripped.png',
    )
  })

  it('re-encodes as before unless asked not to grow', async () => {
    const result = await compressImage(photo('jpeg', 5000), { mime: 'image/jpeg', maxBytes: cap })
    expect(result.blob.size).toBe(9500)
  })
})
