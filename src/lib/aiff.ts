import type { AudioData } from './audioDsp'

const tag = (bytes: Uint8Array, at: number) =>
  String.fromCharCode(bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3])

export function isAiff(bytes: Uint8Array): boolean {
  return bytes.length > 12 && tag(bytes, 0) === 'FORM' && (tag(bytes, 8) === 'AIFF' || tag(bytes, 8) === 'AIFC')
}

/** The 80-bit float AIFF stores its sample rate in. */
function extended(view: DataView, at: number): number {
  const exponent = (view.getUint16(at) & 0x7fff) - 16383
  return (view.getUint32(at + 2) + view.getUint32(at + 6) / 2 ** 32) * 2 ** (exponent - 31)
}

/** Reads uncompressed AIFF and AIFF-C, which most browsers cannot. */
export function decodeAiff(bytes: Uint8Array): AudioData {
  if (!isAiff(bytes)) throw new Error('That is not an AIFF file.')
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let count = 0
  let bits = 0
  let sampleRate = 0
  let kind = 'NONE'
  let from = -1
  let size = 0
  for (let at = 12; at + 8 <= bytes.length;) {
    const id = tag(bytes, at)
    const length = view.getUint32(at + 4)
    const body = at + 8
    if (id === 'COMM' && body + 18 <= bytes.length) {
      count = view.getUint16(body)
      bits = view.getUint16(body + 6)
      sampleRate = Math.round(extended(view, body + 8))
      if (tag(bytes, 8) === 'AIFC' && body + 22 <= bytes.length) kind = tag(bytes, body + 18)
    } else if (id === 'SSND' && body + 8 <= bytes.length) {
      from = body + 8 + view.getUint32(body)
      size = Math.min(length - 8, bytes.length - from)
    }
    at = body + length + (length % 2)
  }
  if (!count || !sampleRate || from < 0) throw new Error('That AIFF file is missing its format or its sound.')
  const width = Math.ceil(bits / 8)
  const little = kind === 'sowt'
  let read: (at: number) => number
  if (kind === 'fl32' || kind === 'FL32') read = (at) => view.getFloat32(at)
  else if (kind === 'fl64' || kind === 'FL64') read = (at) => view.getFloat64(at)
  else if (!['NONE', 'twos', 'sowt'].includes(kind)) {
    throw new Error('This AIFF file is compressed in a way that cannot be read here.')
  } else if (width === 1) read = (at) => view.getInt8(at) / 128
  else if (width === 2) read = (at) => view.getInt16(at, little) / 32768
  else if (width === 3) read = (at) => ((view.getInt16(at) << 8) | view.getUint8(at + 2)) / 8388608
  else if (width === 4) read = (at) => view.getInt32(at) / 2147483648
  else throw new Error(`This AIFF file uses ${bits}-bit sound, which cannot be read here.`)
  const step = kind.toLowerCase() === 'fl32' ? 4 : kind.toLowerCase() === 'fl64' ? 8 : width
  const frames = Math.floor(size / (step * count))
  if (!frames) throw new Error('That file has no audio in it.')
  const channels = Array.from({ length: count }, () => new Float32Array(frames))
  for (let i = 0; i < frames; i += 1) {
    for (let c = 0; c < count; c += 1) channels[c][i] = read(from + (i * count + c) * step)
  }
  return { sampleRate, channels }
}
