/**
 * WAV (RIFF/WAVE) encoding and decoding, all in memory.
 *
 * The encoder writes interleaved 16-bit PCM or 32-bit IEEE float. The decoder
 * reads 8/16/24/32-bit PCM and 32/64-bit float, including the
 * WAVE_FORMAT_EXTENSIBLE header that multichannel and 24-bit files use.
 */

export type WavFormat = 'pcm16' | 'float32'

export type WavData = {
  sampleRate: number
  channels: Float32Array[]
}

function writeAscii(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i))
}

/** Interleaved WAV bytes for one or more equal-length channels. */
export function encodeWav(channels: Float32Array[], sampleRate: number, format: WavFormat = 'pcm16'): Uint8Array {
  if (!channels.length) throw new Error('There is no audio to encode.')
  const count = channels.length
  const frames = channels[0].length
  const float = format === 'float32'
  const bytesPerSample = float ? 4 : 2
  const blockAlign = count * bytesPerSample
  const dataBytes = frames * blockAlign
  // Non-PCM formats carry a cbSize field and a fact chunk, per the RIFF spec.
  const fmtSize = float ? 18 : 16
  const factBytes = float ? 12 : 0
  const headerBytes = 12 + 8 + fmtSize + factBytes + 8
  const buffer = new ArrayBuffer(headerBytes + dataBytes)
  const view = new DataView(buffer)
  writeAscii(view, 0, 'RIFF')
  view.setUint32(4, buffer.byteLength - 8, true)
  writeAscii(view, 8, 'WAVE')
  writeAscii(view, 12, 'fmt ')
  view.setUint32(16, fmtSize, true)
  view.setUint16(20, float ? 3 : 1, true)
  view.setUint16(22, count, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * blockAlign, true)
  view.setUint16(32, blockAlign, true)
  view.setUint16(34, bytesPerSample * 8, true)
  let offset = 36
  if (float) {
    view.setUint16(offset, 0, true)
    offset += 2
    writeAscii(view, offset, 'fact')
    view.setUint32(offset + 4, 4, true)
    view.setUint32(offset + 8, frames, true)
    offset += 12
  }
  writeAscii(view, offset, 'data')
  view.setUint32(offset + 4, dataBytes, true)
  offset += 8

  if (float) {
    for (let i = 0; i < frames; i += 1) {
      for (let c = 0; c < count; c += 1) {
        view.setFloat32(offset, channels[c][i], true)
        offset += 4
      }
    }
  } else {
    for (let i = 0; i < frames; i += 1) {
      for (let c = 0; c < count; c += 1) {
        const s = Math.max(-1, Math.min(1, channels[c][i] || 0))
        view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true)
        offset += 2
      }
    }
  }
  return new Uint8Array(buffer)
}

export function wavBlob(channels: Float32Array[], sampleRate: number, format: WavFormat = 'pcm16'): Blob {
  const bytes = encodeWav(channels, sampleRate, format)
  return new Blob([bytes.buffer as ArrayBuffer], { type: 'audio/wav' })
}

export function isWav(bytes: Uint8Array): boolean {
  if (bytes.length < 12) return false
  const tag = (at: number) => String.fromCharCode(bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3])
  return (tag(0) === 'RIFF' || tag(0) === 'RF64') && tag(8) === 'WAVE'
}

/** Reads a WAV file into float channels. Throws a plain message when the file is not one it can read. */
export function decodeWav(input: Uint8Array | ArrayBuffer): WavData {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input)
  if (!isWav(bytes)) throw new Error('That is not a WAV file.')
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const tag = (at: number) => String.fromCharCode(bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3])
  let format = 0
  let count = 0
  let sampleRate = 0
  let bits = 0
  let dataStart = -1
  let dataLength = 0
  let offset = 12
  while (offset + 8 <= bytes.length) {
    const id = tag(offset)
    let size = view.getUint32(offset + 4, true)
    const body = offset + 8
    if (id === 'fmt ') {
      format = view.getUint16(body, true)
      count = view.getUint16(body + 2, true)
      sampleRate = view.getUint32(body + 4, true)
      bits = view.getUint16(body + 14, true)
      if (format === 0xfffe && size >= 40) format = view.getUint16(body + 24, true)
    } else if (id === 'data') {
      // Streamed files sometimes leave the size at 0 or 0xFFFFFFFF.
      if (size === 0 || size === 0xffffffff || body + size > bytes.length) size = bytes.length - body
      dataStart = body
      dataLength = size
      break
    }
    offset = body + size + (size % 2)
  }
  if (!count || !sampleRate || dataStart < 0) throw new Error('That WAV file is missing its format or data.')
  const pcm = format === 1
  const float = format === 3
  if (!(pcm && [8, 16, 24, 32].includes(bits)) && !(float && (bits === 32 || bits === 64))) {
    throw new Error(`This WAV uses an encoding that is not supported here (format ${format}, ${bits}-bit).`)
  }
  const bytesPerSample = bits / 8
  const frames = Math.floor(dataLength / (bytesPerSample * count))
  const channels = Array.from({ length: count }, () => new Float32Array(frames))
  let at = dataStart
  for (let i = 0; i < frames; i += 1) {
    for (let c = 0; c < count; c += 1) {
      let value: number
      if (float) value = bits === 32 ? view.getFloat32(at, true) : view.getFloat64(at, true)
      else if (bits === 8) value = (view.getUint8(at) - 128) / 128
      else if (bits === 16) value = view.getInt16(at, true) / 32768
      else if (bits === 24) {
        const raw = view.getUint8(at) | (view.getUint8(at + 1) << 8) | (view.getInt8(at + 2) << 16)
        value = raw / 8388608
      } else value = view.getInt32(at, true) / 2147483648
      channels[c][i] = value
      at += bytesPerSample
    }
  }
  return { sampleRate, channels }
}
