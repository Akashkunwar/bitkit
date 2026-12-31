import { join, latin1, viewOf } from '../exifTiff'
import { sniffPicture, walkJpeg, walkPng } from '../exifStrip'
import { pngChunk } from './pngChunk'

/**
 * Small changes to a finished picture file that leave the picture itself alone:
 * the print size it carries, and filler for forms that refuse files under a
 * certain size.
 */

const JFIF = [0x4a, 0x46, 0x49, 0x46, 0]
const PER_METRE = 1 / 0.0254

/**
 * Writes how many dots per inch the picture is meant to be printed at. Null for
 * a format that has no place for it, such as WebP.
 */
export function withDpi(bytes: Uint8Array, dpi: number): Uint8Array | null {
  const kind = sniffPicture(bytes)
  const value = Math.min(65_535, Math.max(1, Math.round(dpi)))
  if (kind === 'image/jpeg') {
    const header = [0xff, 0xe0, 0, 16, ...JFIF, 1, 2, 1, value >> 8, value & 255, value >> 8, value & 255, 0, 0]
    const old = walkJpeg(bytes).segments.find((s) => s.marker === 0xe0 && latin1(bytes, s.payload, 4) === 'JFIF')
    if (!old) return join([bytes.subarray(0, 2), Uint8Array.from(header), bytes.subarray(2)])
    return join([bytes.subarray(0, old.start), Uint8Array.from(header), bytes.subarray(old.end)])
  }
  if (kind === 'image/png') {
    const { chunks, end } = walkPng(bytes)
    const data = new Uint8Array(9)
    const dots = Math.round(value * PER_METRE)
    viewOf(data).setUint32(0, dots)
    viewOf(data).setUint32(4, dots)
    data[8] = 1
    const parts = [bytes.subarray(0, 8)]
    for (const chunk of chunks) {
      if (chunk.type !== 'pHYs') parts.push(bytes.subarray(chunk.start, chunk.end))
      if (chunk.type === 'IHDR') parts.push(pngChunk('pHYs', data))
    }
    parts.push(bytes.subarray(end))
    return join(parts)
  }
  return null
}

/** The dots per inch written in a JPEG or PNG, or null when it says nothing. */
export function dpiOf(bytes: Uint8Array): number | null {
  const kind = sniffPicture(bytes)
  if (kind === 'image/jpeg') {
    const head = walkJpeg(bytes).segments.find((s) => s.marker === 0xe0 && latin1(bytes, s.payload, 4) === 'JFIF')
    if (!head) return null
    const [unit, value] = [bytes[head.payload + 7], (bytes[head.payload + 8] << 8) | bytes[head.payload + 9]]
    if (unit === 1) return value
    return unit === 2 ? Math.round(value * 2.54) : null
  }
  if (kind === 'image/png') {
    const chunk = walkPng(bytes).chunks.find((c) => c.type === 'pHYs')
    return chunk && chunk.data[8] === 1 ? Math.round(viewOf(chunk.data).getUint32(0) / PER_METRE) : null
  }
  return null
}

const FILLER = 'Blank space, added to reach the smallest file size a form accepts.'
const LARGEST_NOTE = 65_533

function blank(length: number): Uint8Array {
  const out = new Uint8Array(length).fill(0x20)
  out.set(new TextEncoder().encode(FILLER).subarray(0, length))
  return out
}

/**
 * Makes a JPEG or PNG file exactly `size` bytes, or a few more, with an empty
 * comment. No program shows it and the picture does not change. Null for a
 * format that has no place for one.
 */
export function withFiller(bytes: Uint8Array, size: number): Uint8Array | null {
  const missing = size - bytes.length
  if (missing <= 0) return bytes
  const kind = sniffPicture(bytes)
  if (kind === 'image/jpeg') {
    const first = walkJpeg(bytes).segments.find((s) => s.marker !== 0xe0)
    const at = first?.start ?? 2
    const notes: Uint8Array[] = []
    for (let left = missing; left > 0;) {
      const text = Math.min(LARGEST_NOTE, Math.max(1, left - 4))
      notes.push(Uint8Array.from([0xff, 0xfe, (text + 2) >> 8, (text + 2) & 255]), blank(text))
      left -= text + 4
    }
    return join([bytes.subarray(0, at), ...notes, bytes.subarray(at)])
  }
  if (kind === 'image/png') {
    const last = walkPng(bytes).chunks.find((c) => c.type === 'IEND')
    if (!last) return null
    const label = new TextEncoder().encode('Comment\0')
    const note = pngChunk('tEXt', join([label, blank(Math.max(1, missing - 12 - label.length))]))
    return join([bytes.subarray(0, last.start), note, bytes.subarray(last.start)])
  }
  return null
}
