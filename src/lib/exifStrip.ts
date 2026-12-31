import { findTiff, join, latin1, notesTiff, parseTiff, viewOf } from './exifTiff'
import { pngChunk } from './image/pngChunk'
import type { Kept } from './photoNotes'

/**
 * Removes metadata without touching the compressed picture. Only the parts
 * needed to draw the image are copied (an allow-list), so a tag type nobody
 * thought of cannot slip through, and anything after the end marker is left out.
 */

const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10]

export type PictureMime = 'image/jpeg' | 'image/png' | 'image/webp'

/** What the bytes really are, whatever the file name or type says. */
export function sniffPicture(bytes: Uint8Array): PictureMime | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return 'image/jpeg'
  if (PNG_SIGNATURE.every((b, i) => bytes[i] === b)) return 'image/png'
  if (bytes.length > 12 && latin1(bytes, 0, 4) === 'RIFF' && latin1(bytes, 8, 4) === 'WEBP') return 'image/webp'
  return null
}

export type JpegSegment = { marker: number; start: number; payload: number; end: number }
export type JpegLayout = { segments: JpegSegment[]; end: number; complete: boolean }

/** Walks a JPEG to its real end marker, including through each scan's data. */
export function walkJpeg(bytes: Uint8Array): JpegLayout {
  const segments: JpegSegment[] = []
  const n = bytes.length
  let i = 2
  while (i < n) {
    i = bytes.indexOf(0xff, i)
    if (i === -1) break
    while (bytes[i + 1] === 0xff) i += 1
    const marker = bytes[i + 1]
    if (marker === undefined) break
    if (marker === 0xd9) return { segments, end: i + 2, complete: true }
    // A second picture glued onto one that was cut short.
    if (marker === 0xd8 && segments.some((s) => s.marker === 0xda)) return { segments, end: i, complete: false }
    // Not a segment: stray bytes, restart markers, or a repeated start marker.
    if (marker < 0xc0 || (marker >= 0xd0 && marker <= 0xd8)) {
      i += 2
      continue
    }
    if (i + 4 > n) break
    const length = (bytes[i + 2] << 8) | bytes[i + 3]
    if (length < 2) {
      i += 2
      continue
    }
    let end = Math.min(i + 2 + length, n)
    if (marker === 0xda) {
      for (;;) {
        end = bytes.indexOf(0xff, end)
        if (end === -1 || end + 1 >= n) {
          end = n
          break
        }
        const next = bytes[end + 1]
        if (next >= 0xc0 && next !== 0xff && !(next >= 0xd0 && next <= 0xd7)) break
        end += next === 0xff ? 1 : 2
      }
    }
    segments.push({ marker, start: i, payload: i + 4, end })
    i = end
  }
  return { segments, end: n, complete: false }
}

export function isExifSegment(bytes: Uint8Array, seg: JpegSegment): boolean {
  return seg.marker === 0xe1 && latin1(bytes, seg.payload, 4) === 'Exif'
}

function readOrientation(block: Uint8Array): number | null {
  return parseTiff(block, findTiff(block))?.orientation ?? null
}

function jpegKeeps(bytes: Uint8Array, seg: JpegSegment): boolean {
  const { marker } = seg
  if (marker < 0xe0) return true
  // Colour profile, and the Adobe marker that says how colours are stored.
  if (marker === 0xe2) return latin1(bytes, seg.payload, 11) === 'ICC_PROFILE'
  if (marker === 0xee) return latin1(bytes, seg.payload, 5) === 'Adobe'
  return false
}

export const XMP_HEADER = 'http://ns.adobe.com/xap/1.0/\0'

/** The tags of a clean copy: the rotation when the picture needs it, and who owns it when that was asked for. */
function keptTiff(orientation: number, kept: Kept | undefined): Uint8Array | null {
  if (orientation === 1 && !kept?.creator && !kept?.rights) return null
  return notesTiff({
    orientation: orientation === 1 ? undefined : orientation,
    artist: kept?.creator,
    copyright: kept?.rights,
  })
}

const appSegment = (marker: number, data: Uint8Array) =>
  join([Uint8Array.from([0xff, marker, (data.length + 2) >> 8, (data.length + 2) & 255]), data])
const LARGEST_SEGMENT = 65_533

export function stripJpeg(bytes: Uint8Array, kept?: Kept): Uint8Array {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new Error('Not a JPEG.')
  const { segments } = walkJpeg(bytes)
  const parts: Uint8Array[] = [bytes.subarray(0, 2)]

  const jfif = segments.find((s) => s.marker === 0xe0 && latin1(bytes, s.payload, 4) === 'JFIF')
  if (jfif && jfif.end - jfif.payload >= 14) {
    // Same header, with its optional thumbnail dropped.
    parts.push(Uint8Array.from([0xff, 0xe0, 0, 16, ...bytes.subarray(jfif.payload, jfif.payload + 12), 0, 0]))
  }

  let orientation = 1
  for (const seg of segments) {
    if (!isExifSegment(bytes, seg)) continue
    orientation = readOrientation(bytes.subarray(seg.payload, seg.end)) ?? 1
    break
  }
  const tiff = keptTiff(orientation, kept)
  if (tiff) parts.push(appSegment(0xe1, join([Uint8Array.from([0x45, 0x78, 0x69, 0x66, 0, 0]), tiff])))
  if (kept?.xmp) {
    const packet = join([new TextEncoder().encode(XMP_HEADER), kept.xmp])
    if (packet.length <= LARGEST_SEGMENT) parts.push(appSegment(0xe1, packet))
  }

  for (const seg of segments) {
    const signed = kept?.credentials && seg.marker === 0xeb && latin1(bytes, seg.payload, 2) === 'JP'
    if (signed || jpegKeeps(bytes, seg)) parts.push(bytes.subarray(seg.start, seg.end))
  }
  parts.push(Uint8Array.from([0xff, 0xd9]))
  return join(parts)
}

export type PngChunk = { type: string; start: number; data: Uint8Array; end: number }

export function walkPng(bytes: Uint8Array): { chunks: PngChunk[]; end: number } {
  const dv = viewOf(bytes)
  const chunks: PngChunk[] = []
  let i = 8
  while (i + 12 <= bytes.length) {
    const end = i + 12 + dv.getUint32(i)
    const type = latin1(bytes, i + 4, 4)
    if (end > bytes.length) {
      // A download cut short: browsers still show the rows that arrived.
      if (type === 'IDAT') chunks.push({ type, start: i, data: bytes.subarray(i + 8), end: bytes.length })
      break
    }
    chunks.push({ type, start: i, data: bytes.subarray(i + 8, end - 4), end })
    i = end
    // Bytes after IEND are not part of the picture. Cropping tools have
    // leaked the uncropped original this way.
    if (type === 'IEND') return { chunks, end: i }
  }
  return { chunks, end: bytes.length }
}

const PNG_DISPLAY_CHUNKS = new Set(
  'tRNS gAMA cHRM sRGB iCCP cICP mDCV cLLI sBIT bKGD hIST pHYs sPLT acTL fcTL fdAT'.split(' '),
)

export function stripPng(bytes: Uint8Array, kept?: Kept): Uint8Array {
  const parts: Uint8Array[] = [bytes.subarray(0, 8)]
  const { chunks } = walkPng(bytes)
  const exif = chunks.find((c) => c.type === 'eXIf')
  const orientation = (exif && readOrientation(exif.data)) || 1
  const tiff = keptTiff(orientation, kept)
  for (const chunk of chunks) {
    // An upper-case first letter marks a chunk the picture cannot do without.
    const signed = kept?.credentials && chunk.type === 'caBX'
    if (signed || /^[A-Z]/.test(chunk.type) || PNG_DISPLAY_CHUNKS.has(chunk.type)) {
      parts.push(bytes.subarray(chunk.start, chunk.end))
    }
    if (chunk.type !== 'IHDR') continue
    if (tiff) parts.push(pngChunk('eXIf', tiff))
    if (kept?.xmp) {
      // The name, then five empty fields: not packed, no language.
      const name = new TextEncoder().encode('XML:com.adobe.xmp\0\0\0\0\0')
      parts.push(pngChunk('iTXt', join([name, kept.xmp])))
    }
  }
  return join(parts)
}

export type RiffChunk = { type: string; start: number; data: Uint8Array; end: number }

export function walkWebp(bytes: Uint8Array): { chunks: RiffChunk[]; end: number; complete: boolean } {
  const dv = viewOf(bytes)
  const limit = Math.min(8 + dv.getUint32(4, true), bytes.length)
  const chunks: RiffChunk[] = []
  let i = 12
  while (i + 8 <= limit) {
    const size = dv.getUint32(i + 4, true)
    const type = latin1(bytes, i, 4)
    if (i + 8 + size > limit) {
      chunks.push({ type, start: i, data: bytes.subarray(i + 8, limit), end: limit })
      return { chunks, end: limit, complete: false }
    }
    const end = Math.min(i + 8 + size + (size % 2), limit)
    chunks.push({ type, start: i, data: bytes.subarray(i + 8, i + 8 + size), end })
    i = end
  }
  return { chunks, end: limit, complete: true }
}

const WEBP_PICTURE_CHUNKS = new Set(['VP8X', 'VP8 ', 'VP8L', 'ALPH', 'ANIM', 'ANMF', 'ICCP'])
const WEBP_HAS_EXIF = 0x08
const WEBP_HAS_XMP = 0x04

/** The header that lets a WebP carry notes, for a file that has none yet. */
function webpHeader(chunks: RiffChunk[]): Uint8Array | null {
  const picture = chunks.find((c) => c.type === 'VP8 ' || c.type === 'VP8L')
  if (!picture || picture.data.length < 10) return null
  const { data } = picture
  let [width, height, clear] = [0, 0, false]
  if (picture.type === 'VP8 ') {
    width = (data[6] | (data[7] << 8)) & 0x3fff
    height = (data[8] | (data[9] << 8)) & 0x3fff
  } else {
    const bits = viewOf(data).getUint32(1, true)
    width = (bits & 0x3fff) + 1
    height = ((bits >>> 14) & 0x3fff) + 1
    clear = ((bits >>> 28) & 1) === 1
  }
  const side = (n: number) => [(n - 1) & 255, ((n - 1) >> 8) & 255, ((n - 1) >> 16) & 255]
  return riffChunk('VP8X', Uint8Array.from([clear ? 0x10 : 0, 0, 0, 0, ...side(width), ...side(height)]))
}

function riffChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(8 + data.length + (data.length % 2))
  for (let i = 0; i < 4; i += 1) out[i] = type.charCodeAt(i)
  viewOf(out).setUint32(4, data.length, true)
  out.set(data, 8)
  return out
}

export function stripWebp(bytes: Uint8Array, kept?: Kept): Uint8Array {
  const { chunks } = walkWebp(bytes)
  const exif = chunks.find((c) => c.type === 'EXIF')
  const extended = chunks.some((c) => c.type === 'VP8X')
  const orientation = (extended && exif && readOrientation(exif.data)) || 1
  const tiff = keptTiff(orientation, kept)
  const notes = [
    ...(tiff ? [riffChunk('EXIF', tiff)] : []),
    ...(kept?.xmp ? [riffChunk('XMP ', kept.xmp)] : []),
    ...(kept?.credentials ? chunks.filter((c) => c.type === 'C2PA').map((c) => bytes.subarray(c.start, c.end)) : []),
  ]
  const flags = (tiff ? WEBP_HAS_EXIF : 0) | (kept?.xmp ? WEBP_HAS_XMP : 0)
  const made = notes.length && !extended ? webpHeader(chunks) : null
  if (made) made[8] |= flags
  const parts: Uint8Array[] = [bytes.slice(0, 12), ...(made ? [made] : [])]
  for (const chunk of chunks) {
    if (!WEBP_PICTURE_CHUNKS.has(chunk.type)) continue
    const copy = bytes.slice(chunk.start, chunk.end)
    if (chunk.type === 'VP8X') copy[8] = (copy[8] & ~(WEBP_HAS_EXIF | WEBP_HAS_XMP)) | flags
    parts.push(copy)
  }
  if (extended || made) parts.push(...notes)
  const out = join(parts)
  viewOf(out).setUint32(4, out.length - 8, true)
  return out
}

/**
 * Whether the picture itself is in the file. Browsers draw the part that
 * arrived of a JPEG or PNG cut short, but a WebP copied that way will not open.
 */
function hasPicture(bytes: Uint8Array, mime: PictureMime): boolean {
  if (mime === 'image/jpeg') return walkJpeg(bytes).segments.some((s) => s.marker === 0xda)
  if (mime === 'image/png') return walkPng(bytes).chunks.some((c) => c.type === 'IDAT')
  const { chunks, complete } = walkWebp(bytes)
  return complete && chunks.some((c) => c.type === 'VP8 ' || c.type === 'VP8L' || c.type === 'ANMF')
}

/** A copy without metadata and with the same pixels, or null when that needs re-encoding. */
export function stripLossless(bytes: Uint8Array, kept?: Kept): { bytes: Uint8Array; mime: PictureMime } | null {
  const mime = sniffPicture(bytes)
  if (mime && !hasPicture(bytes, mime)) return null
  if (mime === 'image/jpeg') return { bytes: stripJpeg(bytes, kept), mime }
  if (mime === 'image/png') return { bytes: stripPng(bytes, kept), mime }
  if (mime === 'image/webp') return { bytes: stripWebp(bytes, kept), mime }
  return null
}
