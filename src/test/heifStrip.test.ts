// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { readMetadata, stripMetadata } from '../lib/exif'
import { listBoxes } from '../lib/exifBoxes'
import { stripHeif, stripJxl } from '../lib/heifStrip'

/** One 16 × 16 colour, with a camera name, a copyright and a location in both EXIF and XMP. */
const HEIC =
  'AAAAJGZ0eXBoZWljAAAAAG1pZjFNaVBybWlhZk1pSEJoZWljAAACCG1ldGEAAAAAAAAAIWhkbHIAAAAAAAAAAHBpY3QAAAAAAAAAAAAAAAAAAA' +
  'AAJGRpbmYAAAAcZHJlZgAAAAAAAAABAAAADHVybCAAAAABAAAADnBpdG0AAAAAAAEAAABhaWluZgAAAAAAAwAAABVpbmZlAgAAAAABAABodmMx' +
  'AAAAABVpbmZlAgAAAQACAABFeGlmAAAAAClpbmZlAgAAAQADAABtaW1lAGFwcGxpY2F0aW9uL3JkZit4bWwAAAAAKGlyZWYAAAAAAAAADmNkc2' +
  'MAAgABAAEAAAAOY2RzYwADAAEAAQAAAOZpcHJwAAAAxWlwY28AAAATY29scm5jbHgAAgACAAaAAAAADGNsbGkAywBAAAAAFGlzcGUAAAAAAAAA' +
  'EAAAABAAAAAJaXJvdAAAAAAQcGl4aQAAAAADCAgIAAAAcWh2Y0MBA3AAAACwAAAAAAAe8AD8/fj4AAALA6AAAQAXQAEMAf//A3AAAAMAsAAAAw' +
  'AAAwAecCShAAEAI0IBAQNwAAADALAAAAMAAAMAHqAUIEHAkwziHuRZVNwICBgCogABAAlEAcBhcshEU2QAAAAZaXBtYQAAAAAAAAABAAEGgQID' +
  'BYaEAAAAOmlsb2MAAAAARAAAAwABAAAAAQAABJIAAAA9AAIAAAABAAACPAAAAKwAAwAAAAEAAALoAAABqgAAAAFtZGF0AAAAAAAAAqMAAAAGRX' +
  'hpZgAATU0AKgAAAAgAAwEQAAIAAAAEQ2FtAIKYAAIAAAAJAAAAMoglAAQAAAABAAAAPAAAAAAoYykgQXNoYQAAAAQAAQACAAAAAk4AAAAAAgAF' +
  'AAAAAwAAAHIAAwACAAAAAkUAAAAABAAFAAAAAwAAAIoAAAAAAAAADAAAAAEAAAA6AAAAAQAABqQAAABkAAAATQAAAAEAAAAjAAAAAQAAD6AAAA' +
  'BkPHg6eG1wbWV0YSB4bWxuczp4PSJhZG9iZTpuczptZXRhLyIgeDp4bXB0az0iWE1QIENvcmUgNi4wLjAiPgogICA8cmRmOlJERiB4bWxuczpy' +
  'ZGY9Imh0dHA6Ly93d3cudzMub3JnLzE5OTkvMDIvMjItcmRmLXN5bnRheC1ucyMiPgogICAgICA8cmRmOkRlc2NyaXB0aW9uIHJkZjphYm91dD' +
  '0iIgogICAgICAgICAgICB4bWxuczpkYz0iaHR0cDovL3B1cmwub3JnL2RjL2VsZW1lbnRzLzEuMS8iPgogICAgICAgICA8ZGM6cmlnaHRzPgog' +
  'ICAgICAgICAgICA8cmRmOkFsdD4KICAgICAgICAgICAgICAgPHJkZjpsaSB4bWw6bGFuZz0ieC1kZWZhdWx0Ij4oYykgQXNoYTwvcmRmOmxpPg' +
  'ogICAgICAgICAgICA8L3JkZjpBbHQ+CiAgICAgICAgIDwvZGM6cmlnaHRzPgogICAgICA8L3JkZjpEZXNjcmlwdGlvbj4KICAgPC9yZGY6UkRG' +
  'Pgo8L3g6eG1wbWV0YT4KAAAAOSgBr6L2RoF8//ljH//Z3+y+eTfVf/Fh8j5cBL/SVPdMsmf6IPnCOZd8w5UKv7V4IvYV+CtwhJsiuA=='
const AVIF =
  'AAAAIGZ0eXBhdmlmAAAAAGF2aWZtaWYxbWlhZk1BMUIAAAF0bWV0YQAAAAAAAAAhaGRscgAAAAAAAAAAcGljdAAAAAAAAAAAAAAAAAAAAAAOcG' +
  'l0bQAAAAAAAQAAADppbG9jAAAAAEQAAAMAAQAAAAEAAALYAAAAJgACAAAAAQAAAZwAAACsAAMAAAABAAACSAAAAJAAAABtaWluZgAAAAAAAwAA' +
  'ABppbmZlAgAAAAABAABhdjAxQ29sb3IAAAAAGWluZmUCAAAAAAIAAEV4aWZFeGlmAAAAACxpbmZlAgAAAAADAABtaW1lWE1QAGFwcGxpY2F0aW' +
  '9uL3JkZit4bWwAAAAAKGlyZWYAAAAAAAAADmNkc2MAAgABAAEAAAAOY2RzYwADAAEAAQAAAGppcHJwAAAAS2lwY28AAAAUaXNwZQAAAAAAAAAQ' +
  'AAAAEAAAABBwaXhpAAAAAAMICAgAAAAMYXYxQ4EADAAAAAATY29scm5jbHgAAQANAAaAAAAAF2lwbWEAAAAAAAAAAQABBAECgwQAAAFqbWRhdA' +
  'AAAAZFeGlmAABNTQAqAAAACAADARAAAgAAAARDYW0AgpgAAgAAAAkAAAAyiCUABAAAAAEAAAA8AAAAAChjKSBBc2hhAAAABAABAAIAAAACTgAA' +
  'AAACAAUAAAADAAAAcgADAAIAAAACRQAAAAAEAAUAAAADAAAAigAAAAAAAAAMAAAAAQAAADoAAAABAAAAEQAAAAEAAABNAAAAAQAAACMAAAABAA' +
  'AAKAAAAAE8eDp4bXBtZXRhIHhtbG5zOng9ImFkb2JlOm5zOm1ldGEvIj48cmRmOlJERj48cmRmOkRlc2NyaXB0aW9uIGV4aWY6R1BTTGF0aXR1' +
  'ZGU9IjEyLDU4LjI4TiIgZXhpZjpHUFNMb25naXR1ZGU9Ijc3LDM1LjY2RSIvPjwvcmRmOlJERj48L3g6eG1wbWV0YT4SAAoJGAz/2iAhoNCAMh' +
  'ccR4eF3dNNNMLAAAB1fVm9u4ULax2BUg=='

const bytesOf = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0))
const fileOf = (bytes: Uint8Array) => new File([bytes.slice().buffer as ArrayBuffer], 'photo')
const has = (bytes: Uint8Array, needle: string) => new TextDecoder('latin1').decode(bytes).includes(needle)

/** The compressed picture itself, found by the numbers its own list gives. */
function pictureOf(bytes: Uint8Array): string {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const meta = listBoxes(bytes, 0, bytes.length).find((box) => box.type === 'meta')!
  const iloc = listBoxes(bytes, meta.start + 4, meta.end).find((box) => box.type === 'iloc')!
  // Both samples use version 0 with four-byte places and sizes, and list the picture first.
  const [start, size] = [view.getUint32(iloc.start + 14), view.getUint32(iloc.start + 18)]
  expect(view.getUint16(iloc.start + 8)).toBe(1)
  return bytes.subarray(start, start + size).join()
}

describe.each([
  ['HEIC', HEIC, 'image/heic'],
  ['AVIF', AVIF, 'image/avif'],
])('cleaning a %s without re-encoding', (format, sample, type) => {
  const original = bytesOf(sample)

  it('takes out every tag and leaves the compressed picture byte for byte', async () => {
    const before = await readMetadata(fileOf(original))
    expect(before).toMatchObject({ format, gpsState: 'found', stripKind: 'lossless' })
    const { blob, method } = await stripMetadata(fileOf(original))
    const clean = new Uint8Array(await blob.arrayBuffer())
    expect([method, blob.type]).toEqual(['lossless', type])
    expect(await readMetadata(blob)).toMatchObject({ format, gpsState: 'none', tagCount: 0, extraBytes: 0 })
    expect(pictureOf(clean)).toBe(pictureOf(original))
    for (const secret of ['Cam', 'Asha', 'GPS', 'xmpmeta']) expect(has(clean, secret)).toBe(false)
  })

  it('can keep the copyright while the location goes', async () => {
    const { blob, kept } = await stripMetadata(fileOf(original), { credit: true })
    const clean = new Uint8Array(await blob.arrayBuffer())
    expect(kept).toEqual({ rights: '(c) Asha' })
    expect((await readMetadata(blob)).gpsState).toBe('none')
    expect(pictureOf(clean)).toBe(pictureOf(original))
    expect(has(clean, 'GPS')).toBe(false)
  })

  it('refuses a file that was cut short or built in a way it does not know', () => {
    for (let size = 0; size < original.length; size += 7) {
      const clean = stripHeif(original.subarray(0, size))
      if (clean) expect(pictureOf(clean)).toBe(pictureOf(original))
    }
  })
})

describe('cleaning a JPEG XL', () => {
  const box = (type: string, data: number[]) => [
    0,
    0,
    0,
    data.length + 8,
    ...[...type].map((c) => c.charCodeAt(0)),
    ...data,
  ]
  const start = [
    ...box('JXL ', [0x0d, 0x0a, 0x87, 0x0a]),
    ...box(
      'ftyp',
      [...'jxl '].map((c) => c.charCodeAt(0)),
    ),
  ]

  it('drops the boxes with tags', () => {
    const picture = box('jxlc', [0xff, 0x0a, 1, 2, 3])
    const file = Uint8Array.from([...start, ...box('Exif', [1, 2, 3]), ...picture, ...box('xml ', [60, 62])])
    expect([...stripJxl(file)!]).toEqual([...start, ...picture])
  })

  it('has nothing to say about a file without a picture', () => {
    expect(stripJxl(Uint8Array.from(start))).toBeNull()
  })
})
