// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { readMetadata, stripMetadata } from '../lib/exif'
import { readCbor, readCredentials } from '../lib/photoCredentials'
import { aiPart, notesFromIptc, notesFromXmp, photoshopBlock, writeXmp } from '../lib/photoNotes'

const text = (s: string) => [...new TextEncoder().encode(s)]
const u16 = (n: number) => [n >> 8, n & 255]
const u32 = (n: number) => [0, 0, n >> 8, n & 255]
const segment = (marker: number, data: number[]) => [0xff, marker, ...u16(data.length + 2), ...data]
const jpeg = (...segments: number[][]) =>
  Uint8Array.from([
    ...[0xff, 0xd8],
    ...segments.flat(),
    ...segment(0xdb, new Array<number>(65).fill(1)),
    ...segment(0xda, [1, 1, 0, 0, 63, 0]),
    ...[0x12, 0x34, 0xff, 0xd9],
  ])
const fileOf = (bytes: Uint8Array) => new File([bytes.slice().buffer as ArrayBuffer], 'photo.jpg')

const field = (number: number, value: string) => [0x1c, 2, number, ...u16(text(value).length), ...text(value)]
const iptc = (...fields: number[][]) => [0x1c, 1, 90, 0, 3, 0x1b, 0x25, 0x47, ...fields.flat()]
const photoshop = (id: number, data: number[]) => [
  ...text('8BIM'),
  ...u16(id),
  ...[0, 0],
  ...u32(data.length),
  ...data,
  ...(data.length % 2 ? [0] : []),
]
const app13 = (...blocks: number[][]) => segment(0xed, [...text('Photoshop 3.0'), 0, ...blocks.flat()])
const XMP = 'http://ns.adobe.com/xap/1.0/\0'
const xmp = (inside: string) =>
  segment(0xe1, text(`${XMP}<x:xmpmeta><rdf:RDF><rdf:Description>${inside}</rdf:Description></rdf:RDF></x:xmpmeta>`))
const AI = 'http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia'

const PRESS = iptc(
  field(80, 'आशा राव'),
  field(116, '© 2026 Asha Rao'),
  field(120, 'Morning at the lake'),
  field(25, 'lake'),
  field(25, 'mist'),
  field(90, 'Udaipur'),
  field(101, 'India'),
)

describe('reading the words in a photo', () => {
  it('finds the IPTC fields behind other Photoshop blocks', async () => {
    const meta = await readMetadata(fileOf(jpeg(app13(photoshop(0x03ed, [1, 2, 3]), photoshop(0x0404, PRESS)))))
    expect(meta.notes).toEqual({
      creator: 'आशा राव',
      rights: '© 2026 Asha Rao',
      caption: 'Morning at the lake',
      keywords: 'lake, mist',
      place: 'Udaipur, India',
    })
    expect(meta.ai).toBeNull()
  })

  it('stops at a field or a block that runs past the end', () => {
    expect(notesFromIptc(Uint8Array.from([0x1c, 2, 80, 0x84, 0]))).toMatchObject({ creator: '' })
    expect(photoshopBlock(Uint8Array.from([...text('8BIM'), 4, 4, 200, 0, 0, 0, 0, 0]), 0x0404)).toBeNull()
  })

  it('reads XMP as elements, attributes and lists', () => {
    expect(
      notesFromXmp(
        `<rdf:Description photoshop:City='Jaipur' photoshop:Credit="A &amp; B">
         <dc:creator><rdf:Seq><rdf:li>Asha</rdf:li><rdf:li>Ravi</rdf:li></rdf:Seq></dc:creator>
         <dc:title><rdf:Alt><rdf:li xml:lang="hi">महल</rdf:li><rdf:li xml:lang="x-default">Palace &#x26; fort</rdf:li></rdf:Alt></dc:title>
         <dc:rights/></rdf:Description>`,
      ),
    ).toMatchObject({
      creator: 'Asha, Ravi',
      title: 'Palace & fort',
      place: 'Jaipur',
      credit: 'A & B',
      rights: undefined,
    })
  })

  it('says when the file admits to AI', async () => {
    const meta = await readMetadata(
      fileOf(jpeg(xmp(`<Iptc4xmpExt:DigitalSourceType>${AI}</Iptc4xmpExt:DigitalSourceType>`))),
    )
    expect(meta.ai).toBe('all')
    expect(aiPart({ origin: 'compositeWithTrainedAlgorithmicMedia' })).toBe('some')
    expect(aiPart({ origin: 'digitalCapture' })).toBeNull()
  })
})

describe('choosing what stays', () => {
  const place = '<exif:GPSLatitude>22,54.4083S</exif:GPSLatitude><exif:GPSLongitude>43,10.354W</exif:GPSLongitude>'
  const photo = () => fileOf(jpeg(xmp(place), app13(photoshop(0x0404, PRESS))))

  it('keeps nothing unless asked', async () => {
    const { blob, kept } = await stripMetadata(photo())
    expect(kept).toEqual({})
    expect((await readMetadata(blob)).tagCount).toBe(0)
  })

  it('keeps the copyright and not the place, in the coordinates or in words', async () => {
    const { blob, kept } = await stripMetadata(photo(), { credit: true })
    expect(kept).toEqual({ creator: 'आशा राव', rights: '© 2026 Asha Rao' })
    const all = new TextDecoder().decode(await blob.arrayBuffer())
    expect(all).not.toMatch(/Udaipur|GPS|lake/)
  })

  it('keeps the caption by itself', async () => {
    expect((await stripMetadata(photo(), { words: true })).kept).toEqual({
      caption: 'Morning at the lake',
      keywords: 'lake, mist',
    })
  })

  it('writes text that could break the XMP so that it reads back the same', () => {
    const notes = { rights: '<b>"A" & \'B\'</b>', title: ']]> &amp;' }
    expect(notesFromXmp(writeXmp(notes)!)).toMatchObject(notes)
  })
})

describe('Content Credentials', () => {
  type Value = string | number | Value[] | { [key: string]: Value } | Uint8Array
  const head = (kind: number, size: number) => (size < 24 ? [(kind << 5) | size] : [(kind << 5) | 25, ...u16(size)])
  const cbor = (value: Value): number[] => {
    if (typeof value === 'number') return head(0, value)
    if (typeof value === 'string') return [...head(3, text(value).length), ...text(value)]
    if (value instanceof Uint8Array) return [...head(2, value.length), ...value]
    if (Array.isArray(value)) return [...head(4, value.length), ...value.flatMap(cbor)]
    const pairs = Object.entries(value)
    return [...head(5, pairs.length), ...pairs.flatMap(([key, inner]) => [...cbor(key), ...cbor(inner)])]
  }
  const box = (type: string, data: number[]) => [...u32(data.length + 8), ...text(type), ...data]
  const named = (label: string, ...inner: number[][]) =>
    box('jumb', [...box('jumd', [...new Array<number>(16).fill(0), 3, ...text(label), 0]), ...inner.flat()])
  const store = (extra: number[] = []) =>
    named(
      'c2pa',
      named(
        'urn:uuid:1',
        named(
          'c2pa.assertions',
          named('c2pa.actions.v2', box('cbor', cbor({ actions: [{ action: 'c2pa.created', digitalSourceType: AI }] }))),
        ),
        named(
          'c2pa.claim.v2',
          box('cbor', cbor({ claim_generator_info: { name: 'Paint box' }, 'dc:title': 'Sunset' })),
        ),
        extra,
      ),
    )
  const app11 = (data: number[]) => segment(0xeb, [...text('JP'), 0, 1, 0, 0, 0, 1, ...data])

  it('tells which program made the picture and how', async () => {
    const meta = await readMetadata(fileOf(jpeg(app11(store()))))
    expect(meta.credentials).toMatchObject({
      program: 'Paint box',
      title: 'Sunset',
      actions: ['c2pa.created'],
      origins: ['trainedAlgorithmicMedia'],
    })
    expect(meta.ai).toBe('all')
  })

  it('go by default and stay byte for byte when asked', async () => {
    const photo = fileOf(jpeg(app11(store())))
    const without = await stripMetadata(photo)
    expect(without.keptCredentials).toBe(false)
    expect((await readMetadata(without.blob)).tagCount).toBe(0)
    const kept = await stripMetadata(photo, { credentials: true })
    expect(kept.keptCredentials).toBe(true)
    expect(new Uint8Array(await kept.blob.arrayBuffer()).join()).toBe(new Uint8Array(await photo.arrayBuffer()).join())
  })

  it('cannot stay when they name a place', async () => {
    const place = named(
      'stds.exif',
      box('json', text('{"exif:GPSLatitude": "22,54.4083S", "exif:GPSLongitude": "43,10.354W"}')),
    )
    const photo = fileOf(jpeg(app11(store(place))))
    await expect(stripMetadata(photo, { credentials: true })).rejects.toMatchObject({ reason: 'signedPlace' })
  })

  it('survives damage', async () => {
    expect(() => readCbor(Uint8Array.from([0x9b, 0xff]))).toThrow(RangeError)
    expect(() => readCbor(new Uint8Array(100).fill(0x81))).toThrow(RangeError)
    const whole = store()
    for (let size = 0; size < whole.length; size += 9) await readCredentials(Uint8Array.from(whole.slice(0, size)))
  })
})
