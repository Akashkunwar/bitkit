/**
 * Reads the parts of a font file a person wants to see: names, glyph count,
 * metrics, variable axes, and the characters it covers. TTF and OTF are read
 * directly; WOFF 1.0 tables are zlib streams and are inflated first. WOFF2
 * uses Brotli plus a table transform, which would need a decoder dependency,
 * so its metadata is not read.
 */

export type FontFormat = 'ttf' | 'otf' | 'woff' | 'woff2' | 'collection' | 'unknown'

export type FontAxis = { tag: string; name: string; min: number; default: number; max: number }

export type FontNames = {
  family?: string
  subfamily?: string
  fullName?: string
  version?: string
  postscriptName?: string
  designer?: string
  manufacturer?: string
  license?: string
  licenseUrl?: string
  copyright?: string
  typographicFamily?: string
  typographicSubfamily?: string
}

export type FontMeta = {
  format: FontFormat
  names: FontNames
  glyphCount: number | null
  unitsPerEm: number | null
  weightClass: number | null
  widthClass: number | null
  italic: boolean
  axes: FontAxis[]
  codePoints: number[]
  tables: string[]
}

export type Inflate = (data: Uint8Array) => Promise<Uint8Array>

export function detectFontFormat(bytes: Uint8Array): FontFormat {
  if (bytes.length < 4) return 'unknown'
  const tag = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3])
  if (tag === 'wOFF') return 'woff'
  if (tag === 'wOF2') return 'woff2'
  if (tag === 'OTTO') return 'otf'
  if (tag === 'ttcf') return 'collection'
  if ((bytes[0] === 0 && bytes[1] === 1 && bytes[2] === 0 && bytes[3] === 0) || tag === 'true') return 'ttf'
  return 'unknown'
}

const tagAt = (view: DataView, offset: number) =>
  String.fromCharCode(
    view.getUint8(offset),
    view.getUint8(offset + 1),
    view.getUint8(offset + 2),
    view.getUint8(offset + 3),
  )

export type TableMap = Map<string, DataView>

/** The table directory of a plain sfnt (TTF/OTF). */
export function readSfntTables(buffer: ArrayBuffer): TableMap {
  const view = new DataView(buffer)
  if (buffer.byteLength < 12) throw new Error('This file is too short to be a font.')
  const numTables = view.getUint16(4)
  const tables: TableMap = new Map()
  for (let i = 0; i < numTables; i += 1) {
    const rec = 12 + i * 16
    if (rec + 16 > buffer.byteLength) break
    const tag = tagAt(view, rec)
    const offset = view.getUint32(rec + 8)
    const length = view.getUint32(rec + 12)
    if (offset + length > buffer.byteLength) continue
    tables.set(tag, new DataView(buffer, offset, length))
  }
  return tables
}

/** zlib inflate in the browser. WOFF 1.0 tables are zlib-wrapped, which is what 'deflate' means here. */
export const browserInflate: Inflate = async (data) => {
  if (typeof DecompressionStream === 'undefined') throw new Error('This browser cannot decompress WOFF tables.')
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

export async function readWoffTables(buffer: ArrayBuffer, inflate: Inflate = browserInflate): Promise<TableMap> {
  const view = new DataView(buffer)
  if (buffer.byteLength < 44) throw new Error('This WOFF file is too short.')
  const numTables = view.getUint16(12)
  const tables: TableMap = new Map()
  for (let i = 0; i < numTables; i += 1) {
    const rec = 44 + i * 20
    if (rec + 20 > buffer.byteLength) break
    const tag = tagAt(view, rec)
    const offset = view.getUint32(rec + 4)
    const compLength = view.getUint32(rec + 8)
    const origLength = view.getUint32(rec + 12)
    if (offset + compLength > buffer.byteLength) continue
    const raw = new Uint8Array(buffer, offset, compLength)
    if (compLength < origLength) {
      const inflated = await inflate(raw)
      const copy = new Uint8Array(inflated.length)
      copy.set(inflated)
      tables.set(tag, new DataView(copy.buffer))
    } else {
      tables.set(tag, new DataView(buffer, offset, compLength))
    }
  }
  return tables
}

const NAME_IDS: [number, keyof FontNames][] = [
  [0, 'copyright'],
  [1, 'family'],
  [2, 'subfamily'],
  [4, 'fullName'],
  [5, 'version'],
  [6, 'postscriptName'],
  [8, 'manufacturer'],
  [9, 'designer'],
  [13, 'license'],
  [14, 'licenseUrl'],
  [16, 'typographicFamily'],
  [17, 'typographicSubfamily'],
]

function utf16be(view: DataView, offset: number, length: number): string {
  let out = ''
  for (let i = 0; i + 1 < length; i += 2) out += String.fromCharCode(view.getUint16(offset + i))
  return out
}

function latin1(view: DataView, offset: number, length: number): string {
  let out = ''
  for (let i = 0; i < length; i += 1) out += String.fromCharCode(view.getUint8(offset + i))
  return out
}

/** All strings in the `name` table by name ID, preferring Windows US English, then any Unicode, then Mac. */
export function parseNameTable(view: DataView): Map<number, string> {
  const count = view.getUint16(2)
  const storage = view.getUint16(4)
  const best = new Map<number, { score: number; text: string }>()
  for (let i = 0; i < count; i += 1) {
    const rec = 6 + i * 12
    if (rec + 12 > view.byteLength) break
    const platform = view.getUint16(rec)
    const encoding = view.getUint16(rec + 2)
    const language = view.getUint16(rec + 4)
    const nameId = view.getUint16(rec + 6)
    const length = view.getUint16(rec + 8)
    const offset = storage + view.getUint16(rec + 10)
    if (offset + length > view.byteLength) continue
    let score = 0
    let text = ''
    if (platform === 3 && (encoding === 1 || encoding === 10)) {
      score = language === 0x409 ? 4 : 3
      text = utf16be(view, offset, length)
    } else if (platform === 0) {
      score = 2
      text = utf16be(view, offset, length)
    } else if (platform === 1 && encoding === 0) {
      score = language === 0 ? 1.5 : 1
      text = latin1(view, offset, length)
    } else continue
    const prev = best.get(nameId)
    if (!prev || score > prev.score) best.set(nameId, { score, text })
  }
  return new Map([...best].map(([id, v]) => [id, v.text.trim()]))
}

const fixed = (view: DataView, offset: number) => view.getInt32(offset) / 65536

export function parseFvar(view: DataView, names: Map<number, string>): FontAxis[] {
  const axesOffset = view.getUint16(4)
  const axisCount = view.getUint16(8)
  const axisSize = view.getUint16(10)
  const axes: FontAxis[] = []
  for (let i = 0; i < axisCount; i += 1) {
    const rec = axesOffset + i * axisSize
    if (rec + 20 > view.byteLength) break
    const tag = tagAt(view, rec)
    const nameId = view.getUint16(rec + 18)
    axes.push({
      tag,
      name: names.get(nameId) || AXIS_NAMES[tag] || tag,
      min: fixed(view, rec + 4),
      default: fixed(view, rec + 8),
      max: fixed(view, rec + 12),
    })
  }
  return axes
}

const AXIS_NAMES: Record<string, string> = {
  wght: 'Weight',
  wdth: 'Width',
  ital: 'Italic',
  slnt: 'Slant',
  opsz: 'Optical size',
}

function cmapFormat4(view: DataView, start: number, out: Set<number>) {
  const segX2 = view.getUint16(start + 6)
  const seg = segX2 / 2
  const endBase = start + 14
  const startBase = endBase + segX2 + 2
  const deltaBase = startBase + segX2
  const rangeBase = deltaBase + segX2
  for (let i = 0; i < seg; i += 1) {
    const end = view.getUint16(endBase + i * 2)
    const first = view.getUint16(startBase + i * 2)
    const delta = view.getInt16(deltaBase + i * 2)
    const rangeOffsetPos = rangeBase + i * 2
    const rangeOffset = view.getUint16(rangeOffsetPos)
    for (let c = first; c <= end && c !== 0xffff; c += 1) {
      let glyph: number
      if (rangeOffset === 0) glyph = (c + delta) & 0xffff
      else {
        const at = rangeOffsetPos + rangeOffset + (c - first) * 2
        if (at + 2 > view.byteLength) continue
        glyph = view.getUint16(at)
        if (glyph !== 0) glyph = (glyph + delta) & 0xffff
      }
      if (glyph !== 0) out.add(c)
    }
  }
}

function cmapFormat12(view: DataView, start: number, out: Set<number>, limit: number) {
  const groups = view.getUint32(start + 12)
  for (let i = 0; i < groups; i += 1) {
    const rec = start + 16 + i * 12
    if (rec + 12 > view.byteLength) break
    const first = view.getUint32(rec)
    const last = Math.min(view.getUint32(rec + 4), 0x10ffff)
    const glyph = view.getUint32(rec + 8)
    for (let c = first; c <= last; c += 1) {
      if (glyph + (c - first) !== 0) out.add(c)
      if (out.size >= limit) return
    }
  }
}

/** Code points the font maps to a real glyph, from a format 12 or format 4 subtable. */
export function parseCmap(view: DataView, limit = 200_000): number[] {
  const count = view.getUint16(2)
  const subtables: { platform: number; encoding: number; offset: number; format: number }[] = []
  for (let i = 0; i < count; i += 1) {
    const rec = 4 + i * 8
    if (rec + 8 > view.byteLength) break
    const offset = view.getUint32(rec + 4)
    if (offset + 2 > view.byteLength) continue
    subtables.push({
      platform: view.getUint16(rec),
      encoding: view.getUint16(rec + 2),
      offset,
      format: view.getUint16(offset),
    })
  }
  const rank = (t: (typeof subtables)[number]) => {
    if (t.format === 12 && (t.platform === 3 || t.platform === 0)) return 3
    if (t.format === 4 && t.platform === 3 && t.encoding === 1) return 2
    if (t.format === 4 && t.platform === 0) return 1
    return 0
  }
  const pick = subtables.filter((t) => rank(t) > 0).sort((a, b) => rank(b) - rank(a))[0]
  if (!pick) return []
  const out = new Set<number>()
  if (pick.format === 12) cmapFormat12(view, pick.offset, out, limit)
  else cmapFormat4(view, pick.offset, out)
  return [...out].sort((a, b) => a - b)
}

export function metaFromTables(tables: TableMap, format: FontFormat): FontMeta {
  const nameView = tables.get('name')
  const nameMap = nameView ? parseNameTable(nameView) : new Map<number, string>()
  const names: FontNames = {}
  for (const [id, key] of NAME_IDS) {
    const value = nameMap.get(id)
    if (value) names[key] = value
  }
  const maxp = tables.get('maxp')
  const head = tables.get('head')
  const os2 = tables.get('OS/2')
  const fvar = tables.get('fvar')
  const cmap = tables.get('cmap')
  const macStyle = head && head.byteLength >= 46 ? head.getUint16(44) : 0
  const fsSelection = os2 && os2.byteLength >= 64 ? os2.getUint16(62) : 0
  return {
    format,
    names,
    glyphCount: maxp && maxp.byteLength >= 6 ? maxp.getUint16(4) : null,
    unitsPerEm: head && head.byteLength >= 20 ? head.getUint16(18) : null,
    weightClass: os2 && os2.byteLength >= 6 ? os2.getUint16(4) : null,
    widthClass: os2 && os2.byteLength >= 8 ? os2.getUint16(6) : null,
    italic: Boolean(fsSelection & 1) || Boolean(macStyle & 2),
    axes: fvar && fvar.byteLength >= 16 ? parseFvar(fvar, nameMap) : [],
    codePoints: cmap && cmap.byteLength >= 4 ? parseCmap(cmap) : [],
    tables: [...tables.keys()].sort(),
  }
}

/** Reads metadata from TTF, OTF, or WOFF bytes. Throws a plain message for WOFF2 and collections. */
export async function readFontMeta(buffer: ArrayBuffer, inflate: Inflate = browserInflate): Promise<FontMeta> {
  const format = detectFontFormat(new Uint8Array(buffer, 0, Math.min(4, buffer.byteLength)))
  if (format === 'woff2') throw new Error('WOFF2 tables are Brotli-compressed, so names and glyphs are not read here.')
  if (format === 'collection') throw new Error('This is a font collection (.ttc). Only the preview works for it.')
  if (format === 'unknown') throw new Error('This does not look like a TTF, OTF, or WOFF file.')
  const tables = format === 'woff' ? await readWoffTables(buffer, inflate) : readSfntTables(buffer)
  return metaFromTables(tables, format)
}

export const WEIGHT_NAMES: Record<number, string> = {
  100: 'Thin',
  200: 'Extra light',
  300: 'Light',
  400: 'Regular',
  500: 'Medium',
  600: 'Semibold',
  700: 'Bold',
  800: 'Extra bold',
  900: 'Black',
}

export const WIDTH_NAMES: Record<number, string> = {
  1: 'Ultra condensed',
  2: 'Extra condensed',
  3: 'Condensed',
  4: 'Semi condensed',
  5: 'Normal',
  6: 'Semi expanded',
  7: 'Expanded',
  8: 'Extra expanded',
  9: 'Ultra expanded',
}
