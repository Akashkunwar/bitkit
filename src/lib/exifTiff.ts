/**
 * The TIFF block that carries EXIF in every picture format, plus the few
 * other places a photo can hold its location (XMP, a motion clip).
 */

export type ExifTag = { label: string; value: string; group: string }

export type GpsFix = { lat: number; lon: number }

/** `unknown` means something is there that could not be read, never "all clear". */
export type GpsState = 'found' | 'none' | 'unknown'

const IMAGE_TAGS: Record<number, string> = {
  0x010e: 'ImageDescription',
  0x010f: 'Make',
  0x0110: 'Model',
  0x0112: 'Orientation',
  0x0131: 'Software',
  0x0132: 'DateTime',
  0x013b: 'Artist',
  0x02bc: 'XMP',
  0x8298: 'Copyright',
  0x829a: 'ExposureTime',
  0x829d: 'FNumber',
  0x8769: 'ExifIFD',
  0x8825: 'GPSIFD',
  0x8827: 'ISO',
  0x9003: 'DateTimeOriginal',
  0x9004: 'DateTimeDigitized',
  0x920a: 'FocalLength',
  0x9286: 'UserComment',
  0xa002: 'PixelXDimension',
  0xa003: 'PixelYDimension',
  0xa430: 'CameraOwnerName',
  0xa431: 'BodySerialNumber',
  0xa433: 'LensMake',
  0xa434: 'LensModel',
  0xa435: 'LensSerialNumber',
}

const GPS_TAGS: Record<number, string> = {
  0x0001: 'GPSLatitudeRef',
  0x0002: 'GPSLatitude',
  0x0003: 'GPSLongitudeRef',
  0x0004: 'GPSLongitude',
  0x0006: 'GPSAltitude',
  0x0010: 'GPSImgDirectionRef',
  0x0011: 'GPSImgDirection',
  0x001d: 'GPSDateStamp',
}

const TYPE_SIZE: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 13: 4 }

type Value = string | Uint8Array | number[]
type Entry = { tag: number; type: number; count: number; value: Value | null; raw: Uint8Array | null }

export function viewOf(bytes: Uint8Array): DataView {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
}

export function join(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const part of parts) {
    out.set(part, at)
    at += part.length
  }
  return out
}

/** Raw characters, one per byte, with nothing trimmed. */
export function latin1(bytes: Uint8Array, start = 0, len = bytes.length - start): string {
  return new TextDecoder('latin1').decode(bytes.subarray(start, start + len))
}

export function ascii(bytes: Uint8Array, start: number, len: number): string {
  return latin1(bytes, start, len).replaceAll('\0', '').trim()
}

/** Text that is usually UTF-8 but, in older files, Latin-1. */
export function textOf(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return latin1(bytes)
  }
}

/** The bytes of a value as they are in the file, whatever kind it claims to be. */
function rawValue(bytes: Uint8Array, le: boolean, tiff: number, type: number, count: number, at: number) {
  const total = (TYPE_SIZE[type] ?? 0) * count
  const pos = total <= 4 ? at : tiff + viewOf(bytes).getUint32(at, le)
  return total && pos + total <= bytes.length ? bytes.subarray(pos, pos + total) : null
}

function readValue(bytes: Uint8Array, le: boolean, tiff: number, type: number, count: number, at: number) {
  const size = TYPE_SIZE[type]
  if (!size) return null
  const dv = viewOf(bytes)
  const total = size * count
  // Up to four bytes live in the entry itself, so they must be read in place:
  // in a big-endian file a short sits in the first half of the field.
  const pos = total <= 4 ? at : tiff + dv.getUint32(at, le)
  if (pos + total > bytes.length) return null
  if (type === 2)
    return textOf(bytes.subarray(pos, pos + total))
      .replaceAll('\0', '')
      .trim()
  if (size === 1) return bytes.subarray(pos, pos + total)
  const out: number[] = []
  for (let i = 0; i < count; i += 1) {
    const p = pos + i * size
    if (type === 3) out.push(dv.getUint16(p, le))
    else if (type === 8) out.push(dv.getInt16(p, le))
    else if (type === 4 || type === 13) out.push(dv.getUint32(p, le))
    else if (type === 9) out.push(dv.getInt32(p, le))
    else if (type === 5) out.push(dv.getUint32(p, le) / dv.getUint32(p + 4, le))
    else out.push(dv.getInt32(p, le) / dv.getInt32(p + 4, le))
  }
  return out
}

function readIfd(bytes: Uint8Array, le: boolean, tiff: number, offset: number): Entry[] | null {
  const dv = viewOf(bytes)
  const start = tiff + offset
  if (start + 2 > bytes.length) return null
  const count = dv.getUint16(start, le)
  const out: Entry[] = []
  for (let i = 0; i < count; i += 1) {
    const p = start + 2 + i * 12
    if (p + 12 > bytes.length) break
    const type = dv.getUint16(p + 2, le)
    const n = dv.getUint32(p + 4, le)
    const place = [bytes, le, tiff, type, n, p + 8] as const
    out.push({ tag: dv.getUint16(p, le), type, count: n, value: readValue(...place), raw: rawValue(...place) })
  }
  return out
}

/** Where the directory after this one starts, or 0 for the last. Each page of a TIFF has its own. */
function nextIfd(bytes: Uint8Array, le: boolean, tiff: number, offset: number): number {
  const dv = viewOf(bytes)
  const start = tiff + offset
  if (start + 2 > bytes.length) return 0
  const at = start + 2 + dv.getUint16(start, le) * 12
  return at + 4 > bytes.length ? 0 : dv.getUint32(at, le)
}

function formatNumber(n: number): string {
  if (!Number.isFinite(n)) return 'not set'
  if (Number.isInteger(n)) return String(n)
  return n.toPrecision(6).replace(/\.?0+$/, '')
}

function formatValue(value: Value): string {
  if (typeof value === 'string') return value
  if (value.length > 32) return `${value.length} values`
  return [...value].map(formatNumber).join(', ')
}

export function dmsToDecimal(dms: number[], ref: string): number | null {
  if (!Number.isFinite(dms[0])) return null
  const part = (n: number | undefined) => (n !== undefined && Number.isFinite(n) ? n : 0)
  const sign = ref === 'S' || ref === 'W' ? -1 : 1
  return sign * (dms[0] + part(dms[1]) / 60 + part(dms[2]) / 3600)
}

/** Where the TIFF header starts, allowing for the "Exif\0\0" some writers put first. */
export function findTiff(bytes: Uint8Array): number {
  const last = Math.min(bytes.length - 8, 64)
  for (let i = 0; i <= last; i += 1) {
    if (bytes[i] === 0x49 && bytes[i + 1] === 0x49 && bytes[i + 2] === 42 && bytes[i + 3] === 0) return i
    if (bytes[i] === 0x4d && bytes[i + 1] === 0x4d && bytes[i + 2] === 0 && bytes[i + 3] === 42) return i
  }
  return -1
}

export type TiffResult = {
  tags: ExifTag[]
  /** Every entry in the block, including ones without a friendly name. */
  count: number
  gps: GpsFix | null
  gpsState: GpsState
  orientation: number | null
  xmp: string | null
  /** The IPTC fields and the Photoshop blocks a TIFF keeps in tags of their own. */
  iptc: Uint8Array | null
  photoshop: Uint8Array | null
  /** Notes written in EXIF itself. */
  artist: string
  copyright: string
  description: string
  comment: string
}

/** A comment starts with eight bytes that name its alphabet. */
function commentText(value: Uint8Array): string {
  const body = value.subarray(8)
  const text =
    latin1(value, 0, 7) === 'UNICODE'
      ? new TextDecoder(body[0] === 0 ? 'utf-16be' : 'utf-16le').decode(body)
      : textOf(body)
  return text.replaceAll('\0', '').trim()
}

export function parseTiff(bytes: Uint8Array, tiff: number): TiffResult | null {
  if (tiff < 0 || tiff + 8 > bytes.length) return null
  const le = bytes[tiff] === 0x49
  const mainAt = viewOf(bytes).getUint32(tiff + 4, le)
  const main = readIfd(bytes, le, tiff, mainAt)
  if (!main) return null

  const words = (tag: number) => {
    const value = main.find((e) => e.tag === tag)?.value
    return typeof value === 'string' ? value : ''
  }
  const result: TiffResult = {
    tags: [],
    count: 0,
    gps: null,
    gpsState: 'none',
    orientation: null,
    xmp: null,
    iptc: main.find((e) => e.tag === 0x83bb)?.raw ?? null,
    photoshop: main.find((e) => e.tag === 0x8649)?.raw ?? null,
    artist: words(0x013b),
    copyright: words(0x8298),
    description: words(0x010e),
    comment: '',
  }
  const push = (group: string, entries: Entry[], names: Record<number, string>) => {
    for (const { tag, value } of entries) {
      const label = names[tag]
      if (label === 'ExifIFD' || label === 'GPSIFD') continue
      result.count += 1
      if (!label || value == null) continue
      if (label === 'XMP') {
        if (typeof value !== 'string') result.xmp = (result.xmp ?? '') + textOf(Uint8Array.from(value))
        result.tags.push({ label, value: 'Present', group: 'Document' })
      } else if (label === 'UserComment') {
        const text = value instanceof Uint8Array ? commentText(value) : ''
        if (!text) continue
        result.comment = text
        result.tags.push({ label, value: text.slice(0, 400), group })
      } else result.tags.push({ label, value: formatValue(value), group })
    }
  }
  const pointer = (ifd: Entry[], tag: number): number | null | undefined => {
    const entry = ifd.find((e) => e.tag === tag)
    if (!entry) return undefined
    return Array.isArray(entry.value) ? (entry.value[0] ?? null) : null
  }

  push('Image', main, IMAGE_TAGS)
  const orientation = main.find((e) => e.tag === 0x0112)?.value
  if (Array.isArray(orientation) && orientation[0] >= 1 && orientation[0] <= 8) result.orientation = orientation[0]

  const exifAt = pointer(main, 0x8769)
  if (exifAt != null) push('Camera', readIfd(bytes, le, tiff, exifAt) ?? [], IMAGE_TAGS)

  // A location can sit on any page of a TIFF, so every directory is checked.
  const seen = new Set<number>()
  let page: Entry[] | null = main
  let pageAt = mainAt
  while (page && !seen.has(pageAt)) {
    seen.add(pageAt)
    if (page !== main) {
      const xmp = page.filter((e) => e.tag === 0x02bc)
      push('Document', xmp, IMAGE_TAGS)
    }
    const gpsAt = pointer(page, 0x8825)
    if (gpsAt !== undefined) {
      const gpsIfd = gpsAt == null ? null : readIfd(bytes, le, tiff, gpsAt)
      if (gpsIfd) push('GPS', gpsIfd, GPS_TAGS)
      const place = gpsIfd ? placeFrom(gpsIfd) : { gps: null, gpsState: 'unknown' as const }
      if (place.gps) return { ...result, ...place }
      if (place.gpsState === 'unknown') result.gpsState = 'unknown'
    }
    pageAt = nextIfd(bytes, le, tiff, pageAt)
    page = pageAt ? readIfd(bytes, le, tiff, pageAt) : null
  }
  return result
}

function placeFrom(gpsIfd: Entry[]): { gps: GpsFix | null; gpsState: GpsState } {
  const entry = (tag: number) => gpsIfd.find((e) => e.tag === tag)
  const ref = (tag: number, fallback: string) => {
    const value = entry(tag)?.value
    return typeof value === 'string' && value ? value[0].toUpperCase() : fallback
  }
  const latEntry = entry(2)
  const lonEntry = entry(4)
  if (!latEntry && !lonEntry) return { gps: null, gpsState: 'none' }
  const lat = latEntry && Array.isArray(latEntry.value) ? latEntry.value : null
  const lon = lonEntry && Array.isArray(lonEntry.value) ? lonEntry.value : null
  if (!lat || !lon) return { gps: null, gpsState: 'unknown' }
  const la = dmsToDecimal(lat, ref(1, 'N'))
  const lo = dmsToDecimal(lon, ref(3, 'E'))
  if (la != null && lo != null) return { gps: { lat: la, lon: lo }, gpsState: 'found' }
  // Cameras without a fix write 0/0 for every part. Anything else is damage.
  const blank = [...lat, ...lon].every((n) => Number.isNaN(n))
  return { gps: null, gpsState: blank ? 'none' : 'unknown' }
}

/** A small TIFF block with just these tags in it. */
export function notesTiff(notes: { orientation?: number; artist?: string; copyright?: string }): Uint8Array {
  const words = (tag: number, text: string | undefined) =>
    text ? [{ tag, type: 2, data: [...new TextEncoder().encode(text), 0] }] : []
  const tags = [
    ...(notes.orientation ? [{ tag: 0x0112, type: 3, data: [0, notes.orientation, 0, 0] }] : []),
    ...words(0x013b, notes.artist),
    ...words(0x8298, notes.copyright),
  ]
  const u32 = (n: number) => [n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255]
  let at = 8 + 2 + tags.length * 12 + 4
  const entries: number[] = []
  const texts: number[] = []
  for (const { tag, type, data } of tags) {
    entries.push(tag >> 8, tag & 255, 0, type, ...u32(type === 3 ? 1 : data.length))
    if (data.length <= 4) entries.push(...data, ...new Array<number>(4 - data.length).fill(0))
    else {
      entries.push(...u32(at))
      // Values start at an even place.
      const even = data.length % 2 ? [...data, 0] : data
      for (const byte of even) texts.push(byte)
      at += even.length
    }
  }
  return Uint8Array.from([...[0x4d, 0x4d, 0, 42, 0, 0, 0, 8], 0, tags.length, ...entries, 0, 0, 0, 0, ...texts])
}

/** A TIFF block holding only the Orientation tag, so a cleaned photo still opens upright. */
export const orientationTiff = (orientation: number): Uint8Array => notesTiff({ orientation })

function xmpCoordinate(raw: string): number | null {
  const text = raw.trim()
  const match = /^([+-]?\d+(?:\.\d+)?)(?:,(\d+(?:\.\d+)?))?(?:,(\d+(?:\.\d+)?))?\s*([NSEW])?$/i.exec(text)
  if (!match) return null
  const dms = [match[1], match[2] ?? '0', match[3] ?? '0'].map(Number)
  return dmsToDecimal(dms, (match[4] ?? '').toUpperCase())
}

/**
 * Location written in XMP, which photo editors keep even when EXIF is gone.
 * Content Credentials use the same names in JSON, so both spellings are read.
 */
export function gpsFromXmp(xmp: string): { gps: GpsFix | null; gpsState: GpsState } {
  const read = (name: string) => new RegExp(`:${name}(?:\\s*=\\s*["']|\\s*>|"\\s*:\\s*"?)([^"'<]*)`).exec(xmp)?.[1]
  const lat = read('GPSLatitude')
  const lon = read('GPSLongitude')
  if (!lat?.trim() && !lon?.trim()) return { gps: null, gpsState: 'none' }
  const la = xmpCoordinate(lat ?? '')
  const lo = xmpCoordinate(lon ?? '')
  if (la == null || lo == null) return { gps: null, gpsState: 'unknown' }
  return { gps: { lat: la, lon: lo }, gpsState: 'found' }
}

/** Location in the "©xyz" field phones write into MP4 and MOV clips. */
export function gpsFromClip(bytes: Uint8Array): GpsFix | null {
  for (let i = bytes.indexOf(0xa9); i !== -1; i = bytes.indexOf(0xa9, i + 1)) {
    if (bytes[i + 1] !== 0x78 || bytes[i + 2] !== 0x79 || bytes[i + 3] !== 0x7a) continue
    const match = /([+-]\d{1,2}(?:\.\d+)?)([+-]\d{1,3}(?:\.\d+)?)/.exec(latin1(bytes, i + 4, 48))
    if (match) return { lat: Number(match[1]), lon: Number(match[2]) }
  }
  return null
}
