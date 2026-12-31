import { join, latin1, viewOf } from './exifTiff'

/**
 * Metadata inside box-based pictures: HEIC and AVIF (ISO/IEC 23008-12) keep it
 * as numbered items listed in the `meta` box; JPEG XL uses plain boxes.
 */

/** `at` is where the box begins, `start` where its content does. */
export type Box = { type: string; at: number; start: number; end: number }

export function listBoxes(bytes: Uint8Array, from: number, to: number): Box[] {
  const dv = viewOf(bytes)
  const out: Box[] = []
  let i = from
  while (i + 8 <= to) {
    let size = dv.getUint32(i)
    let head = 8
    if (size === 1) {
      if (i + 16 > to) break
      size = Number(dv.getBigUint64(i + 8))
      head = 16
    } else if (size === 0) size = to - i
    if (size < head) break
    out.push({ type: latin1(bytes, i + 4, 4), at: i, start: i + head, end: Math.min(i + size, to) })
    i += size
  }
  return out
}

export type BoxedMetadata = {
  /** Blocks that hold a TIFF header. */
  exif: Uint8Array[]
  xmp: Uint8Array[]
  /** Content Credentials, which can name a place too. */
  credentials: Uint8Array[]
  /** Anything that is no part of the picture, such as a motion clip or a second photo glued on. */
  extra: Uint8Array | null
  /** Something is present that this reader cannot open. */
  unreadable: boolean
}

const nothingYet = (): BoxedMetadata => ({ exif: [], xmp: [], credentials: [], extra: null, unreadable: false })

const isBlank = (bytes: Uint8Array, box: Box) =>
  /^(free|skip)$/.test(box.type) && bytes.subarray(box.start, box.end).every((b) => b === 0)

/** Boxes outside the known set, plus any bytes after the last box. */
function leftovers(bytes: Uint8Array, boxes: Box[], known: (box: Box) => boolean): Uint8Array | null {
  const parts = boxes.filter((b) => !known(b) && !isBlank(bytes, b)).map((b) => bytes.subarray(b.at, b.end))
  const listed = boxes.at(-1)?.end ?? 0
  if (listed < bytes.length) parts.push(bytes.subarray(listed))
  return parts.length ? join(parts) : null
}

const HEIF_BOXES = new Set(['ftyp', 'meta', 'mdat', 'moov', 'wide'])
const XMP_ID = 'be7acfcb97a942e89c71999491e3afac'
export const CREDENTIALS_ID = 'd8fec3d61b0e483c92975828877ec481'

/** The long id that says what a `uuid` box holds. */
export function uuidOf(bytes: Uint8Array, box: Box): string {
  if (box.type !== 'uuid') return ''
  return [...bytes.subarray(box.start, box.start + 16)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** An animated picture has a `moov` box, where a clip would keep its location. */
const CLIP_PLACE = /\xa9xyz|loci|location\.ISO6709/

const HEIF_BRANDS = /^(hei[cfmsx]|hev[cmsx]|mif[12]|msf1|avi[fs]|miaf|MA1[AB])$/

/** 'HEIC' or 'AVIF' when the bytes are one, whatever the file is called. */
export function heifKind(bytes: Uint8Array): 'HEIC' | 'AVIF' | null {
  if (bytes.length < 16 || latin1(bytes, 4, 4) !== 'ftyp') return null
  const end = Math.min(viewOf(bytes).getUint32(0), bytes.length, 256)
  const brands = [latin1(bytes, 8, 4)]
  for (let i = 16; i + 4 <= end; i += 4) brands.push(latin1(bytes, i, 4))
  if (!brands.some((b) => HEIF_BRANDS.test(b))) return null
  return brands.some((b) => b === 'avif' || b === 'avis') ? 'AVIF' : 'HEIC'
}

type Item = { id: number; kind: 'exif' | 'xmp'; readable: boolean }

function metadataItems(bytes: Uint8Array, iinf: Box): Item[] {
  const dv = viewOf(bytes)
  const first = iinf.start + 4 + (bytes[iinf.start] === 0 ? 2 : 4)
  const out: Item[] = []
  for (const infe of listBoxes(bytes, first, iinf.end)) {
    const version = bytes[infe.start]
    if (infe.type !== 'infe' || version < 2) continue
    const wide = version >= 3
    let p = infe.start + 4
    if (p + (wide ? 10 : 8) > infe.end) continue
    const id = wide ? dv.getUint32(p) : dv.getUint16(p)
    p += wide ? 4 : 2
    const isProtected = dv.getUint16(p) !== 0
    const type = latin1(bytes, p + 2, 4)
    const rest = latin1(bytes, p + 6, infe.end - p - 6).split('\0')
    if (type === 'Exif') out.push({ id, kind: 'exif', readable: !isProtected })
    else if (type === 'mime' && /rdf\+xml|xmp/i.test(rest[1] ?? '')) {
      out.push({ id, kind: 'xmp', readable: !isProtected && !rest[2] })
    }
  }
  return out
}

/** Byte ranges per item id; an item stored in a way we cannot follow maps to null. */
function itemLocations(bytes: Uint8Array, iloc: Box, idat: Box | undefined): Map<number, Uint8Array | null> {
  const dv = viewOf(bytes)
  const out = new Map<number, Uint8Array | null>()
  const version = bytes[iloc.start]
  if (version > 2) return out
  let p = iloc.start + 4
  const need = (n: number) => {
    if (p + n > iloc.end) throw new RangeError('iloc ends early')
  }
  const uint = (size: number): number => {
    need(size)
    let value = 0
    for (let i = 0; i < size; i += 1) value = value * 256 + bytes[p + i]
    p += size
    return value
  }
  try {
    const sizes = uint(2)
    const [offsetSize, lengthSize, baseSize] = [sizes >> 12, (sizes >> 8) & 15, (sizes >> 4) & 15]
    const indexSize = version ? sizes & 15 : 0
    const count = uint(version === 2 ? 4 : 2)
    for (let i = 0; i < count; i += 1) {
      const id = uint(version === 2 ? 4 : 2)
      const method = version ? uint(2) & 15 : 0
      const external = uint(2) !== 0
      const base = uint(baseSize)
      const extents = uint(2)
      const parts: Uint8Array[] = []
      let ok = !external && (method === 0 || (method === 1 && Boolean(idat)))
      for (let e = 0; e < extents; e += 1) {
        uint(indexSize)
        const offset = base + uint(offsetSize)
        const length = uint(lengthSize)
        const start = method === 1 && idat ? idat.start + offset : offset
        const limit = method === 1 && idat ? idat.end : dv.byteLength
        const end = length ? start + length : limit
        if (start >= limit || end > limit) ok = false
        else if (ok) parts.push(bytes.subarray(start, end))
      }
      out.set(id, ok && parts.length ? join(parts) : null)
    }
  } catch (err) {
    if (!(err instanceof RangeError)) throw err
  }
  return out
}

/** The Exif payload starts with a four-byte distance to the TIFF header. */
function exifPayload(data: Uint8Array): Uint8Array {
  const skip = data.length > 4 ? 4 + viewOf(data).getUint32(0) : 0
  return data.subarray(skip < data.length ? skip : 4)
}

export function readHeifMetadata(bytes: Uint8Array): BoxedMetadata {
  const out = nothingYet()
  const top = listBoxes(bytes, 0, bytes.length)
  for (const box of top) {
    const id = uuidOf(bytes, box)
    if (id === XMP_ID) out.xmp.push(bytes.subarray(box.start + 16, box.end))
    if (id === CREDENTIALS_ID) out.credentials.push(bytes.subarray(box.start + 16, box.end))
  }
  out.extra = leftovers(
    bytes,
    top,
    (box) => HEIF_BOXES.has(box.type) || [XMP_ID, CREDENTIALS_ID].includes(uuidOf(bytes, box)),
  )
  const moov = top.find((b) => b.type === 'moov')
  if (moov && CLIP_PLACE.test(latin1(bytes, moov.start, moov.end - moov.start))) out.unreadable = true
  const meta = top.find((b) => b.type === 'meta')
  if (!meta) return { ...out, unreadable: true }
  const inner = listBoxes(bytes, meta.start + 4, meta.end)
  const find = (type: string) => inner.find((b) => b.type === type)
  const iinf = find('iinf')
  const iloc = find('iloc')
  if (!iinf || !iloc) return { ...out, unreadable: true }
  const items = metadataItems(bytes, iinf)
  const places = itemLocations(bytes, iloc, find('idat'))
  for (const item of items) {
    const data = item.readable ? places.get(item.id) : null
    if (!data) out.unreadable = true
    else if (item.kind === 'exif') out.exif.push(exifPayload(data))
    else out.xmp.push(data)
  }
  return out
}

const JXL_BOXES = new Set([
  'JXL ',
  'ftyp',
  'jxll',
  'jxlc',
  'jxlp',
  'jxli',
  'jbrd',
  'jhgm',
  'Exif',
  'xml ',
  'brob',
  'jumb',
])
const JXL_SIGNATURE = [0, 0, 0, 12, 0x4a, 0x58, 0x4c, 0x20, 0x0d, 0x0a, 0x87, 0x0a]

export function readJxlMetadata(bytes: Uint8Array): BoxedMetadata | null {
  const out = nothingYet()
  // A bare codestream has no room for tags.
  if (bytes[0] === 0xff && bytes[1] === 0x0a) return out
  if (!JXL_SIGNATURE.every((b, i) => bytes[i] === b)) return null
  const boxes = listBoxes(bytes, 0, bytes.length)
  out.extra = leftovers(bytes, boxes, (box) => JXL_BOXES.has(box.type))
  for (const box of boxes) {
    const data = bytes.subarray(box.start, box.end)
    if (box.type === 'Exif') out.exif.push(exifPayload(data))
    else if (box.type === 'xml ') out.xmp.push(data)
    else if (box.type === 'jumb') out.credentials.push(data)
    else if (box.type === 'brob' && /^(Exif|xml )$/.test(latin1(data, 0, 4))) out.unreadable = true
  }
  return out
}
