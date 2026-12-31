import { heifKind, listBoxes, uuidOf, CREDENTIALS_ID, type Box } from './exifBoxes'
import { join, latin1, notesTiff, viewOf } from './exifTiff'
import type { Kept } from './photoNotes'

/**
 * Takes the metadata out of a HEIC or AVIF without decoding it. The list of
 * items in the file is rewritten and blank space fills the gap it leaves, so
 * nothing else moves and every address in the file still fits. What the dropped
 * items held is overwritten with zeros.
 */

/** Items that are, or describe, part of the picture. */
const PICTURE_ITEMS = new Set('hvc1 hev1 lhv1 av01 avc1 vvc1 jpeg j2k1 unci mski grid iden iovl tmap'.split(' '))
const PICTURE_PROPERTIES = new Set(
  'hvcC av1C avcC lhvC vvcC jpgC j2kH uncC cmpd ispe pixi colr pasp clap irot imir auxC clli mdcv cclv amve ndwt a1op a1lx lsel rloc tols oinf free'.split(
    ' ',
  ),
)
const PICTURE_TRACKS = new Set(['pict', 'vide', 'auxv'])

const u16 = (n: number) => [(n >> 8) & 255, n & 255]
const u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]

function makeBox(type: string, ...parts: Uint8Array[]): Uint8Array {
  const body = join(parts)
  const head = Uint8Array.from([...u32(body.length + 8), ...[...type].map((c) => c.charCodeAt(0))])
  return join([head, body])
}

/** Turns a box into blank space of the same length. */
function blank(bytes: Uint8Array, box: Box): void {
  bytes.set([0x66, 0x72, 0x65, 0x65], box.at + 4)
  bytes.fill(0, box.start, box.end)
}

type Item = { id: number; type: string; raw: Uint8Array }
type Place = { method: number; ranges: [number, number][]; raw: Uint8Array }
type Places = { version: number; sizes: number; list: Map<number, Place> }

function readItems(bytes: Uint8Array, box: Box): Item[] {
  const view = viewOf(bytes)
  const first = box.start + 4 + (bytes[box.start] === 0 ? 2 : 4)
  return listBoxes(bytes, first, box.end).map((infe) => {
    const wide = bytes[infe.start] >= 3
    if (infe.type !== 'infe' || bytes[infe.start] < 2) throw new RangeError('An unknown list of items.')
    const at = infe.start + 4
    return {
      id: wide ? view.getUint32(at) : view.getUint16(at),
      type: latin1(bytes, at + (wide ? 6 : 4), 4),
      raw: bytes.subarray(infe.at, infe.end),
    }
  })
}

function readPlaces(bytes: Uint8Array, box: Box, idat: Box | undefined): Places {
  let at = box.start + 4
  const uint = (size: number) => {
    if (at + size > box.end) throw new RangeError('The list of places ends early.')
    let value = 0
    for (let i = 0; i < size; i += 1) value = value * 256 + bytes[at + i]
    at += size
    return value
  }
  const version = bytes[box.start]
  if (version > 2) throw new RangeError('An unknown list of places.')
  const sizes = uint(2)
  const [offset, length, base] = [sizes >> 12, (sizes >> 8) & 15, (sizes >> 4) & 15]
  const index = version ? sizes & 15 : 0
  const list = new Map<number, Place>()
  for (let count = uint(version === 2 ? 4 : 2); count > 0; count -= 1) {
    const begin = at
    const id = uint(version === 2 ? 4 : 2)
    const method = version ? uint(2) & 15 : 0
    if (uint(2) || method > 1 || (method === 1 && !idat)) throw new RangeError('A place outside this file.')
    const from = uint(base)
    const ranges: [number, number][] = []
    for (let left = uint(2); left > 0; left -= 1) {
      uint(index)
      const start = from + uint(offset) + (method === 1 ? idat!.start : 0)
      const size = uint(length)
      const end = size ? start + size : method === 1 ? idat!.end : bytes.length
      if (end > bytes.length) throw new RangeError('Part of the picture is missing.')
      ranges.push([start, end])
    }
    list.set(id, { method, ranges, raw: bytes.subarray(begin, at) })
  }
  return { version, sizes, list }
}

type Link = { type: string; from: number; to: number[] }

function readLinks(bytes: Uint8Array, box: Box | undefined): Link[] {
  if (!box) return []
  const view = viewOf(bytes)
  const wide = bytes[box.start] === 1
  const id = (at: number) => (wide ? view.getUint32(at) : view.getUint16(at))
  const size = wide ? 4 : 2
  return listBoxes(bytes, box.start + 4, box.end).map((link) => {
    const count = view.getUint16(link.start + size)
    const to = Array.from({ length: count }, (_, i) => id(link.start + size + 2 + i * size))
    return { type: link.type, from: id(link.start), to }
  })
}

function writeLinks(links: Link[], version: number): Uint8Array {
  const id = version === 1 ? u32 : u16
  const boxes = links.map(({ type, from, to }) =>
    makeBox(type, Uint8Array.from([...id(from), ...u16(to.length), ...to.flatMap(id)])),
  )
  return makeBox('iref', Uint8Array.from([version, 0, 0, 0]), ...boxes)
}

/** The properties of the picture, with any others blanked so that the numbers of the rest stay right. */
function writeProperties(bytes: Uint8Array, box: Box, kept: Set<number>): Uint8Array {
  const parts = listBoxes(bytes, box.start, box.end).map((inner) => {
    if (inner.type === 'ipco') {
      const copy = bytes.slice(inner.at, inner.end)
      const shift = inner.start - inner.at
      for (const property of listBoxes(copy, shift, copy.length)) {
        if (!PICTURE_PROPERTIES.has(property.type)) blank(copy, property)
      }
      return copy
    }
    if (inner.type !== 'ipma') throw new RangeError('Unknown properties.')
    const view = viewOf(bytes)
    const wideId = bytes[inner.start] > 0
    const wideIndex = (bytes[inner.start + 3] & 1) === 1
    let at = inner.start + 8
    const entries: Uint8Array[] = []
    for (let left = view.getUint32(inner.start + 4); left > 0; left -= 1) {
      const begin = at
      const id = wideId ? view.getUint32(at) : view.getUint16(at)
      at += wideId ? 4 : 2
      at += 1 + bytes[at] * (wideIndex ? 2 : 1)
      if (at > inner.end) throw new RangeError('The properties end early.')
      if (kept.has(id)) entries.push(bytes.subarray(begin, at))
    }
    return makeBox(
      'ipma',
      bytes.subarray(inner.start, inner.start + 4),
      Uint8Array.from(u32(entries.length)),
      ...entries,
    )
  })
  return makeBox('iprp', ...parts)
}

function writeGroups(bytes: Uint8Array, box: Box, dropped: Set<number>): Uint8Array {
  const view = viewOf(bytes)
  const parts = listBoxes(bytes, box.start, box.end).flatMap((group) => {
    const count = view.getUint32(group.start + 8)
    const ids = Array.from({ length: count }, (_, i) => view.getUint32(group.start + 12 + i * 4))
    const left = ids.filter((id) => !dropped.has(id))
    if (!left.length) return []
    return makeBox(
      group.type,
      bytes.subarray(group.start, group.start + 8),
      Uint8Array.from([...u32(left.length), ...left.flatMap(u32)]),
      bytes.subarray(group.start + 12 + count * 4, group.end),
    )
  })
  return makeBox('grpl', ...parts)
}

/** An animation keeps its frames in tracks. Its dates and its own notes are blanked in place. */
function cleanMovie(bytes: Uint8Array, box: Box): void {
  for (const inner of listBoxes(bytes, box.start, box.end)) {
    if (/^(trak|mdia|minf|stbl)$/.test(inner.type)) cleanMovie(bytes, inner)
    else if (/^(mvhd|tkhd|mdhd)$/.test(inner.type)) {
      bytes.fill(0, inner.start + 4, inner.start + (bytes[inner.start] === 1 ? 20 : 12))
    } else if (/^(udta|meta|uuid)$/.test(inner.type)) blank(bytes, inner)
    else if (inner.type === 'hdlr' && box.type === 'mdia' && !PICTURE_TRACKS.has(latin1(bytes, inner.start + 8, 4))) {
      throw new RangeError('A track that is not a picture.')
    }
  }
}

/** Overwrites everything in an area that is not in one of the kept ranges. */
function clearAround(bytes: Uint8Array, area: Box, kept: [number, number][]): void {
  let at = area.start
  for (const [start, end] of kept.filter(([s, e]) => s < area.end && e > area.start).sort((a, b) => a[0] - b[0])) {
    if (start > at) bytes.fill(0, at, start)
    at = Math.max(at, end)
  }
  if (at < area.end) bytes.fill(0, at, area.end)
}

function strip(source: Uint8Array, kept: Kept | undefined): Uint8Array | null {
  const top = listBoxes(source, 0, source.length)
  const meta = top.find((box) => box.type === 'meta')
  if (top[0]?.type !== 'ftyp' || !meta) return null
  const inner = listBoxes(source, meta.start + 4, meta.end)
  const find = (type: string) => inner.find((box) => box.type === type)
  const [pitm, iinf, iloc, iref, iprp, idat] = ['pitm', 'iinf', 'iloc', 'iref', 'iprp', 'idat'].map(find)
  if (!pitm || !iinf || !iloc || !iprp) return null

  const view = viewOf(source)
  const main = source[pitm.start] ? view.getUint32(pitm.start + 4) : view.getUint16(pitm.start + 4)
  const items = readItems(source, iinf)
  const places = readPlaces(source, iloc, idat)
  const links = readLinks(source, iref)
  // The small preview can still show what was cropped away since.
  const previews = new Set(links.filter((link) => link.type === 'thmb').map((link) => link.from))
  const keptIds = new Set(
    items.filter(({ id, type }) => id === main || (PICTURE_ITEMS.has(type) && !previews.has(id))).map(({ id }) => id),
  )
  if (!PICTURE_ITEMS.has(items.find(({ id }) => id === main)?.type ?? '')) return null

  const areas = top.filter((box) => box.type === 'mdat')
  const inside = ([start, end]: [number, number]) =>
    [...areas, ...(idat ? [idat] : [])].some((area) => start >= area.start && end <= area.end)
  const picture = [...keptIds].flatMap((id) => places.list.get(id)?.ranges ?? [])
  if (!picture.length || !picture.every(inside)) return null

  const out = source.slice()

  // Notes the visitor keeps go where the file already had notes, and their text at the end.
  const slot = kept?.xmp
    ? items.find((item) => item.type === 'mime' && /rdf\+xml/.test(latin1(item.raw)) && places.list.has(item.id))
    : undefined
  const exifSlot =
    !slot && (kept?.creator || kept?.rights)
      ? items.find((item) => item.type === 'Exif' && places.list.has(item.id))
      : undefined
  const reused = slot ?? exifSlot
  const note = slot
    ? kept!.xmp!
    : exifSlot
      ? join([new Uint8Array(4), notesTiff({ artist: kept?.creator, copyright: kept?.rights })])
      : null
  if (reused) keptIds.add(reused.id)
  const dropped = new Set(items.filter(({ id }) => !keptIds.has(id)).map(({ id }) => id))

  for (const box of top) {
    if (box.type === 'free' || box.type === 'skip') out.fill(0, box.start, box.end)
    else if (box.type === 'moov') cleanMovie(out, box)
    else if (!['ftyp', 'meta', 'mdat', 'wide'].includes(box.type)) {
      if (!(kept?.credentials && uuidOf(source, box) === CREDENTIALS_ID)) blank(out, box)
    }
  }
  const animated = top.some((box) => box.type === 'moov')
  if (!animated) for (const area of areas) clearAround(out, area, picture)
  else {
    // Frames of an animation are not in the list of items, so only what was dropped is cleared.
    for (const id of [...dropped, ...(reused ? [reused.id] : [])]) {
      for (const [start, end] of places.list.get(id)?.ranges ?? []) {
        if (!picture.some(([s, e]) => s < end && e > start)) out.fill(0, start, end)
      }
    }
  }
  if (idat) clearAround(out, idat, picture)

  // Trailing blanks go too, along with anything after the last box.
  let end = top.at(-1)!.end
  for (const box of [...top].reverse()) {
    if (box.end !== end || latin1(out, box.at + 4, 4) !== 'free') break
    end = box.at
  }

  const [offsetSize, lengthSize, baseSize] = [places.sizes >> 12, (places.sizes >> 8) & 15, (places.sizes >> 4) & 15]
  const indexSize = places.version ? places.sizes & 15 : 0
  if (note && (offsetSize < 4 || lengthSize < 2)) return null
  const number = (value: number, size: number) =>
    Array.from({ length: size }, (_, i) => Math.floor(value / 256 ** (size - 1 - i)) % 256)
  const idSize = places.version === 2 ? 4 : 2
  const placed = [...places.list]
    .filter(([id]) => keptIds.has(id))
    .map(([id, place]) =>
      note && id === reused?.id
        ? Uint8Array.from([
            ...number(id, idSize),
            ...(places.version ? [0, 0] : []),
            ...[0, 0],
            ...number(0, baseSize),
            ...[0, 1],
            ...number(0, indexSize),
            ...number(end + 8, offsetSize),
            ...number(note.length, lengthSize),
          ])
        : place.raw,
    )
  const keptItems = items.filter(({ id }) => keptIds.has(id))
  const wideCount = source[iinf.start] !== 0
  const parts = inner.flatMap((box) => {
    if (box === iinf) {
      const count = Uint8Array.from(wideCount ? u32(keptItems.length) : u16(keptItems.length))
      return makeBox('iinf', source.subarray(box.start, box.start + 4), count, ...keptItems.map(({ raw }) => raw))
    }
    if (box === iloc) {
      const head = source.subarray(box.start, box.start + 6)
      return makeBox('iloc', head, Uint8Array.from(number(placed.length, idSize)), ...placed)
    }
    if (box === iref) {
      const left = links
        .filter((link) => keptIds.has(link.from))
        .map((link) => ({ ...link, to: link.to.filter((id) => keptIds.has(id)) }))
        .filter((link) => link.to.length)
      return left.length ? writeLinks(left, source[box.start]) : []
    }
    if (box === iprp) return writeProperties(source, box, keptIds)
    if (box.type === 'grpl') return writeGroups(source, box, dropped)
    if (box === idat) return makeBox('idat', out.subarray(box.start, box.end))
    return ['hdlr', 'pitm', 'dinf'].includes(box.type) ? source.subarray(box.at, box.end) : []
  })
  const list = makeBox('meta', source.subarray(meta.start, meta.start + 4), ...parts)
  const gap = meta.end - meta.at - list.length
  if (gap < 0 || (gap > 0 && gap < 8)) return null
  out.set(list, meta.at)
  if (gap) out.set(makeBox('free', new Uint8Array(gap - 8)), meta.at + list.length)

  return join([out.subarray(0, end), ...(note ? [makeBox('mdat', note)] : [])])
}

/** A HEIC or AVIF without its metadata and with the same pixels, or null when its build is not one we know. */
export function stripHeif(bytes: Uint8Array, kept?: Kept): Uint8Array | null {
  if (!heifKind(bytes)) return null
  try {
    return strip(bytes, kept)
  } catch (err) {
    if (err instanceof RangeError) return null
    throw err
  }
}

const JXL_PICTURE = new Set(['JXL ', 'ftyp', 'jxll', 'jxlc', 'jxlp', 'jxli', 'jhgm'])

/** The same for a JPEG XL file, whose metadata has boxes of its own. */
export function stripJxl(bytes: Uint8Array, kept?: Kept): Uint8Array | null {
  if (bytes[0] === 0xff && bytes[1] === 0x0a) return bytes
  const boxes = listBoxes(bytes, 0, bytes.length)
  if (boxes[0]?.type !== 'JXL ' || !boxes.some((box) => /^jxl[cp]$/.test(box.type))) return null
  const picture = boxes.filter((box) => JXL_PICTURE.has(box.type) || (kept?.credentials && box.type === 'jumb'))
  const parts = picture.map((box) => bytes.subarray(box.at, box.end))
  // A picture that runs to the end of the file does not say how long it is, so nothing can follow it.
  const open = picture.some((box) => viewOf(bytes).getUint32(box.at) === 0)
  if (kept?.xmp && !open) parts.push(makeBox('xml ', kept.xmp))
  return join(parts)
}
