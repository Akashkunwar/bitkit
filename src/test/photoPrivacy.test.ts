// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { readMetadata, stripJpeg, stripMetadata, stripPng, stripWebp } from '../lib/exif'
import { stripLossless } from '../lib/exifStrip'

/**
 * Photos built byte by byte, so each test names exactly where a location hides.
 * 12° 58' 17" N, 77° 35' 40" E.
 */

const text = (s: string) => [...s].map((c) => c.charCodeAt(0))
const cat = (...parts: ArrayLike<number>[]) => Uint8Array.from(parts.flatMap((p) => Array.from(p)))
const u16 = (n: number, le = false) => (le ? [n & 255, n >> 8] : [n >> 8, n & 255])
const u32 = (n: number, le = false) => {
  const be = [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]
  return le ? be.reverse() : be
}
const has = (bytes: Uint8Array, needle: string) => new TextDecoder('latin1').decode(bytes).includes(needle)
const fileOf = (bytes: Uint8Array, name: string, type: string) =>
  new File([bytes.slice().buffer as ArrayBuffer], name, { type })

type TiffOptions = { le?: boolean; orientation?: number; gps?: 'fix' | 'blank' | 'broken' }

function tiff({ le = false, orientation, gps = 'fix' }: TiffOptions = {}): Uint8Array {
  const entry = (tag: number, type: number, count: number, value: number[]) => [
    ...u16(tag, le),
    ...u16(type, le),
    ...u32(count, le),
    ...value,
  ]
  const entries = [entry(0x0110, 2, 4, [...text('Cam'), 0])]
  if (orientation) entries.push(entry(0x0112, 3, 1, [...u16(orientation, le), 0, 0]))
  const gpsAt = 8 + 2 + (entries.length + 1) * 12 + 4
  entries.push(entry(0x8825, 4, 1, u32(gps === 'broken' ? 99999 : gpsAt, le)))
  const data = gpsAt + 2 + 4 * 12 + 4
  const den = gps === 'blank' ? 0 : 1
  const dms = (d: number, m: number, s: number) => [d, m, s].flatMap((n) => [...u32(den ? n : 0, le), ...u32(den, le)])
  return cat(
    le ? text('II') : text('MM'),
    u16(42, le),
    u32(8, le),
    u16(entries.length, le),
    entries.flat(),
    u32(0, le),
    u16(4, le),
    entry(1, 2, 2, [...text('N'), 0, 0, 0]),
    entry(2, 5, 3, u32(data, le)),
    entry(3, 2, 2, [...text('E'), 0, 0, 0]),
    entry(4, 5, 3, u32(data + 24, le)),
    u32(0, le),
    dms(12, 58, 17),
    dms(77, 35, 40),
  )
}

const segment = (marker: number, payload: ArrayLike<number>) => cat([0xff, marker], u16(payload.length + 2), payload)
const exifSegment = (block: Uint8Array) => segment(0xe1, cat(text('Exif'), [0, 0], block))
const SCAN = cat(segment(0xda, [1, 1, 0, 0, 63, 0]), [0x12, 0xff, 0x00, 0x34, 0xff, 0xd0, 0x56])
const jpeg = (...segments: Uint8Array[]) =>
  cat([0xff, 0xd8], ...segments, segment(0xdb, new Array(65).fill(1)), SCAN, [0xff, 0xd9])

const box = (type: string, ...parts: ArrayLike<number>[]) => {
  const body = cat(...parts)
  return cat(u32(body.length + 8), text(type), body)
}

function heic(block: Uint8Array | null, { method = 0, brand = 'heic' } = {}): Uint8Array {
  const payload = block ? cat(u32(6), text('Exif'), [0, 0], block) : new Uint8Array()
  const ftyp = box('ftyp', text(brand), u32(0), text('mif1'), text(brand))
  const infe = (id: number, type: string) => box('infe', [2, 0, 0, 0], u16(id), u16(0), text(type), [0])
  const items = block ? [infe(1, 'hvc1'), infe(2, 'Exif')] : [infe(1, 'hvc1')]
  const build = (offset: number) =>
    box(
      'meta',
      [0, 0, 0, 0],
      box('iinf', [0, 0, 0, 0], u16(items.length), ...items),
      box(
        'iloc',
        [1, 0, 0, 0],
        [0x44, 0x00],
        u16(block ? 1 : 0),
        block ? cat(u16(2), u16(method), u16(0), u16(1), u32(offset), u32(payload.length)) : [],
      ),
      method === 1 ? box('idat', payload) : [],
    )
  const at = method === 1 ? 0 : ftyp.length + build(0).length + 8
  return cat(ftyp, build(at), box('mdat', method === 1 ? [] : payload))
}

describe('reading where a photo was taken', () => {
  it('finds the location in HEIC and AVIF, however the item is stored', async () => {
    for (const bytes of [heic(tiff()), heic(tiff(), { method: 1 }), heic(tiff({ le: true }), { brand: 'avif' })]) {
      const meta = await readMetadata(fileOf(bytes, 'IMG_1.HEIC', ''))
      expect(meta.gpsState).toBe('found')
      expect(meta.gps?.lat).toBeCloseTo(12.97139, 4)
      expect(meta.gps?.lon).toBeCloseTo(77.59444, 4)
    }
    expect((await readMetadata(fileOf(heic(tiff()), 'a.heic', 'image/heic'))).format).toBe('HEIC')
    expect((await readMetadata(fileOf(heic(tiff(), { brand: 'avif' }), 'a.avif', ''))).format).toBe('AVIF')
  })

  it('only says "none" for a HEIC it could read in full', async () => {
    expect((await readMetadata(fileOf(heic(null), 'a.heic', 'image/heic'))).gpsState).toBe('none')
    const cut = heic(tiff()).slice(0, -40)
    expect((await readMetadata(fileOf(cut, 'a.heic', 'image/heic'))).gpsState).toBe('unknown')
    const external = heic(tiff(), { method: 2 })
    expect((await readMetadata(fileOf(external, 'a.heic', 'image/heic'))).gpsState).toBe('unknown')
  })

  it('reads TIFF, and admits when it has no reader for a format', async () => {
    expect((await readMetadata(fileOf(tiff({ le: true }), 'a.tif', 'image/tiff'))).gpsState).toBe('found')
    const gif = await readMetadata(fileOf(cat(text('GIF89a'), new Array(20).fill(0)), 'a.gif', 'image/gif'))
    expect(gif).toMatchObject({ format: 'GIF', readable: false, gpsState: 'unknown', gps: null })
  })

  it('reads short values in big-endian files, as iPhones write them', async () => {
    const meta = await readMetadata(new Blob([jpeg(exifSegment(tiff({ orientation: 6 }))).buffer as ArrayBuffer]))
    expect(meta.tags.find((t) => t.label === 'Orientation')?.value).toBe('6')
  })

  it('tells an empty GPS block from a damaged one', async () => {
    const state = async (gps: 'blank' | 'broken') =>
      (await readMetadata(new Blob([jpeg(exifSegment(tiff({ gps }))).buffer as ArrayBuffer]))).gpsState
    expect(await state('blank')).toBe('none')
    expect(await state('broken')).toBe('unknown')
  })

  it('finds a location ImageMagick packed into PNG text, and unpacks compressed text', async () => {
    const { deflateSync } = await import('node:zlib')
    const chunk = (type: string, data: ArrayLike<number>) => cat(u32(data.length), text(type), data, [0, 0, 0, 0])
    const wrap = (inner: Uint8Array) => cat([137, 80, 78, 71, 13, 10, 26, 10], inner, chunk('IEND', []))
    const hex = Buffer.from(tiff()).toString('hex')
    const profile = `\nexif\n${String(hex.length / 2).padStart(8)}\n${hex.replace(/(.{72})/g, '$1\n')}\n`
    const packed = deflateSync(Buffer.from(profile, 'latin1'))
    const raw = wrap(chunk('zTXt', cat(text('Raw profile type exif'), [0, 0], packed)))
    expect((await readMetadata(new Blob([raw.buffer as ArrayBuffer]))).gps?.lat).toBeCloseTo(12.97139, 4)
    const broken = wrap(chunk('zTXt', cat(text('Raw profile type exif'), [0, 0], [1, 2, 3])))
    expect((await readMetadata(new Blob([broken.buffer as ArrayBuffer]))).gpsState).toBe('unknown')
  })

  it('finds a location kept only in XMP', async () => {
    const xmp = '<rdf:Description exif:GPSLatitude="12,58.2833N" exif:GPSLongitude="77,35.6667W"/>'
    const photo = jpeg(segment(0xe1, text(`http://ns.adobe.com/xap/1.0/\0${xmp}`)))
    const meta = await readMetadata(new Blob([photo.buffer as ArrayBuffer]))
    expect(meta.gps?.lat).toBeCloseTo(12.97139, 4)
    expect(meta.gps?.lon).toBeCloseTo(-77.59444, 4)
  })

  it('reports data after the picture, and the location inside it', async () => {
    const second = await readMetadata(new Blob([cat(jpeg(), jpeg(exifSegment(tiff()))).buffer as ArrayBuffer]))
    expect(second.gpsState).toBe('found')
    expect(second.extraBytes).toBeGreaterThan(100)
    const clip = cat(
      jpeg(),
      text('....ftypmp42....'),
      [0xa9],
      text('xyz'),
      [0, 17, 0x15, 0xc7],
      text('+12.9714+077.5944/'),
    )
    expect((await readMetadata(new Blob([clip.buffer as ArrayBuffer]))).gps).toEqual({ lat: 12.9714, lon: 77.5944 })
    const opaque = cat(jpeg(), text('something else'))
    expect((await readMetadata(new Blob([opaque.buffer as ArrayBuffer]))).gpsState).toBe('unknown')
    const padded = cat(jpeg(), new Array(16).fill(0))
    expect(await readMetadata(new Blob([padded.buffer as ArrayBuffer]))).toMatchObject({
      gpsState: 'none',
      extraBytes: 0,
    })
  })
})

describe('places a location can hide outside the usual tags', () => {
  const read = (bytes: Uint8Array) => readMetadata(new Blob([bytes.slice().buffer as ArrayBuffer]))
  const xmp = '<exif:GPSLatitude>22,54.4083S</exif:GPSLatitude><exif:GPSLongitude>43,10.354W</exif:GPSLongitude>'

  it('finds a photo or clip glued onto a HEIC or AVIF', async () => {
    for (const brand of ['heic', 'avif']) {
      const clean = heic(null, { brand })
      expect(await read(clean)).toMatchObject({ gpsState: 'none', extraBytes: 0 })
      const glued = await read(cat(clean, jpeg(exifSegment(tiff()))))
      expect(glued.gps?.lat).toBeCloseTo(12.97139, 4)
      expect(glued.extraBytes).toBeGreaterThan(100)
      expect((await read(cat(clean, box('mpvd', box('ftyp', text('mp42')))))).gpsState).toBe('unknown')
      expect(await read(cat(clean, [1, 2, 3]))).toMatchObject({ gpsState: 'unknown', extraBytes: 3 })
    }
  })

  it('reads XMP kept in a box of its own', async () => {
    const id = [...'be7acfcb97a942e89c71999491e3afac'.matchAll(/../g)].map(([h]) => parseInt(h, 16))
    const meta = await read(cat(heic(null), box('uuid', id, text(xmp))))
    expect(meta.gps?.lat).toBeCloseTo(-22.90681, 4)
    expect(meta.extraBytes).toBe(0)
  })

  it('looks at every page of a TIFF', async () => {
    const page = tiff({ le: true })
    // A first page without tags, whose "next page" is the one with the location.
    const shifted = cat(text('II'), u16(42, true), u32(page.length, true), page.subarray(8), u16(0, true), u32(8, true))
    expect((await read(shifted)).gpsState).toBe('found')
    const loop = cat(text('II'), u16(42, true), u32(8, true), u16(0, true), u32(8, true))
    expect((await read(loop)).gpsState).toBe('none')
  })

  it('finds a location repeated in Content Credentials, even across segments', async () => {
    const json = '{"exif:GPSLatitude": "22,54.4083S", "exif:GPSLongitude": "43,10.354W"}'
    const head = cat(text('JP'), u16(1), u32(1), u32(9), text('jumb'))
    const piece = (part: string) => segment(0xeb, cat(head, text(part)))
    const meta = await read(jpeg(piece(json.slice(0, 25)), piece(json.slice(25))))
    expect(meta.gps?.lon).toBeCloseTo(-43.17257, 4)
    expect(meta.tags.filter((t) => t.label === 'Content Credentials')).toHaveLength(1)
    expect((await read(jpeg(piece('{"title":"Sunset"}')))).gpsState).toBe('none')
  })

  it('does not raise an alarm over padding', async () => {
    const meta = await read(cat(jpeg(), [13, 10, 0, 0, 0xff, 32]))
    expect(meta).toMatchObject({ gpsState: 'none', extraBytes: 0 })
  })
})

describe('removing metadata without touching the picture', () => {
  it('never hands back a file that lost its picture', () => {
    const chunk = (type: string, size: number, data: number[]) => cat(text(type), u32(size, true), data)
    const cut = cat(text('RIFF'), u32(5000, true), text('WEBP'), chunk('VP8 ', 4000, [1, 2, 3, 4]))
    expect(stripLossless(cut)).toBeNull()
    expect(stripLossless(jpeg(exifSegment(tiff())).slice(0, 60))).toBeNull()
    expect(stripLossless(Uint8Array.from([0xff, 0xd8]))).toBeNull()
    expect(stripLossless(jpeg())?.bytes).toEqual(jpeg())
  })

  it('drops reserved segments that no picture needs', () => {
    expect(stripJpeg(jpeg(segment(0xf0, text('secret')), segment(0xfd, text('secret'))))).toEqual(jpeg())
  })

  it('ends the JPEG at its end marker, dropping glued-on photos and clips', async () => {
    const clean = jpeg()
    expect(stripJpeg(cat(clean, jpeg(exifSegment(tiff()))))).toEqual(clean)
    expect(stripJpeg(cat(clean, text('MotionPhoto_Data ftypmp42')))).toEqual(clean)
  })

  it('keeps scan data intact and drops every segment the picture does not need', () => {
    const icc = segment(0xe2, cat(text('ICC_PROFILE'), [0, 1, 1, 9, 9]))
    const adobe = segment(0xee, cat(text('Adobe'), [0, 100, 0, 0, 0, 0, 1]))
    const out = stripJpeg(
      jpeg(
        segment(0xe2, cat(text('MPF'), [0, 1, 2, 3])),
        icc,
        segment(0xeb, text('JP c2pa')),
        segment(0xe5, text('SamsungNote')),
        segment(0xfe, text('hello')),
        adobe,
      ),
    )
    expect(out).toEqual(jpeg(icc, adobe))
  })

  it('drops tags placed between the scans of a progressive JPEG', () => {
    const photo = cat([0xff, 0xd8], SCAN, exifSegment(tiff()), SCAN, [0xff, 0xd9])
    expect(stripJpeg(photo)).toEqual(cat([0xff, 0xd8], SCAN, SCAN, [0xff, 0xd9]))
  })

  it('does not copy the rest of the file when stray bytes sit between segments', () => {
    const photo = cat([0xff, 0xd8, 0x00, 0x11], exifSegment(tiff()), SCAN, [0xff, 0xd9])
    expect(has(stripJpeg(photo), 'Exif')).toBe(false)
  })

  it('keeps a rotated photo upright with a tag that holds nothing else', async () => {
    const photo = fileOf(jpeg(exifSegment(tiff({ orientation: 6 }))), 'p.jpg', 'image/jpeg')
    const { blob, method, keptRotation } = await stripMetadata(photo)
    expect({ method, keptRotation }).toEqual({ method: 'lossless', keptRotation: true })
    const meta = await readMetadata(blob)
    expect(meta.gpsState).toBe('none')
    expect(meta.tags.filter((t) => t.group !== 'File')).toEqual([{ label: 'Orientation', value: '6', group: 'Image' }])
    const upright = await stripMetadata(fileOf(jpeg(exifSegment(tiff({ orientation: 1 }))), 'p.jpg', 'image/jpeg'))
    expect(upright.keptRotation).toBe(false)
    expect(has(new Uint8Array(await upright.blob.arrayBuffer()), 'Exif')).toBe(false)
  })

  it('stops a PNG at IEND, keeps its rotation and drops private chunks', async () => {
    const chunk = (type: string, data: ArrayLike<number>) => cat(u32(data.length), text(type), data, [0, 0, 0, 0])
    const head = cat([137, 80, 78, 71, 13, 10, 26, 10], chunk('IHDR', new Array(13).fill(1)))
    const body = cat(chunk('gAMA', [0, 0, 1, 1]), chunk('IDAT', [1, 2, 3]))
    const end = chunk('IEND', [])
    const photo = cat(head, chunk('prVW', text('old crop')), body, chunk('eXIf', tiff()), end, text('uncropped rows'))
    expect(stripPng(photo)).toEqual(cat(head, body, end))
    const turned = stripPng(cat(head, chunk('eXIf', tiff({ orientation: 8 })), body, end))
    const meta = await readMetadata(new Blob([turned.slice().buffer as ArrayBuffer]))
    expect(meta.tags.find((t) => t.label === 'Orientation')?.value).toBe('8')
    expect(meta.gpsState).toBe('none')
  })

  it('strips WebP in place, fixing its flags and length', async () => {
    const chunk = (type: string, data: ArrayLike<number>) =>
      cat(text(type), u32(data.length, true), data, data.length % 2 ? [0] : [])
    const riff = (...parts: Uint8Array[]) => {
      const body = cat(text('WEBP'), ...parts)
      return cat(text('RIFF'), u32(body.length, true), body)
    }
    const vp8x = (flags: number) => chunk('VP8X', [flags, 0, 0, 0, 9, 0, 0, 9, 0, 0])
    const picture = chunk('VP8 ', [1, 2, 3])
    const photo = cat(riff(vp8x(0x1c), picture, chunk('EXIF', tiff()), chunk('XMP ', text('<x/>'))), text('tail'))
    expect(stripWebp(photo)).toEqual(riff(vp8x(0x10), picture))
    const turned = stripWebp(riff(vp8x(0x08), picture, chunk('EXIF', tiff({ orientation: 3 }))))
    const meta = await readMetadata(new Blob([turned.slice().buffer as ArrayBuffer]))
    expect(meta.gpsState).toBe('none')
    expect(meta.tags.find((t) => t.label === 'Orientation')?.value).toBe('3')
  })

  it('survives files cut off at any point', async () => {
    for (const whole of [jpeg(exifSegment(tiff({ orientation: 6 }))), heic(tiff())]) {
      for (let n = 0; n < whole.length; n += 1) {
        const part = new Blob([whole.slice(0, n).buffer as ArrayBuffer])
        const meta = await readMetadata(part)
        expect(meta.gps === null || meta.gpsState === 'found').toBe(true)
        if (whole[0] === 0xff && n > 2) stripJpeg(whole.slice(0, n))
      }
    }
  })
})
