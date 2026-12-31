/**
 * Reading audio files into float channels, in the tab.
 *
 * WAV is parsed directly so 24-bit and float files keep their exact samples
 * and rate. Everything else goes through the browser's decoder. Web Audio
 * resamples whatever it decodes to the context's rate, so the file's own rate
 * is sniffed from its header first and an OfflineAudioContext is made at that
 * rate; the samples then come out untouched.
 */

import { decodeAiff, isAiff } from './aiff'
import type { AudioData } from './audioDsp'
import { decodeWav, isWav } from './wav'

export type DecodedAudio = {
  name: string
  size: number
  mime: string
  /** A short format name such as "MP3" or "Ogg Opus". */
  format: string
  audio: AudioData
}

function ascii(bytes: Uint8Array, at: number, length: number): string {
  let out = ''
  for (let i = 0; i < length && at + i < bytes.length; i += 1) out += String.fromCharCode(bytes[at + i])
  return out
}

function indexOfAscii(bytes: Uint8Array, text: string, from = 0, limit = bytes.length): number {
  const first = text.charCodeAt(0)
  const end = Math.min(bytes.length, limit) - text.length
  outer: for (let i = from; i <= end; i += 1) {
    if (bytes[i] !== first) continue
    for (let j = 1; j < text.length; j += 1) if (bytes[i + j] !== text.charCodeAt(j)) continue outer
    return i
  }
  return -1
}

/** Byte offset of the first MP3 frame, after any ID3v2 tag. */
function mp3Start(bytes: Uint8Array): number {
  if (ascii(bytes, 0, 3) !== 'ID3' || bytes.length < 10) return 0
  const size = ((bytes[6] & 0x7f) << 21) | ((bytes[7] & 0x7f) << 14) | ((bytes[8] & 0x7f) << 7) | (bytes[9] & 0x7f)
  return 10 + size + (bytes[5] & 0x10 ? 10 : 0)
}

const MP3_RATES = [44100, 48000, 32000]

function mp3Rate(bytes: Uint8Array): number | null {
  const start = mp3Start(bytes)
  const end = Math.min(bytes.length - 4, start + 65536)
  for (let i = start; i < end; i += 1) {
    if (bytes[i] !== 0xff || (bytes[i + 1] & 0xe0) !== 0xe0) continue
    const version = (bytes[i + 1] >> 3) & 3
    const layer = (bytes[i + 1] >> 1) & 3
    const bitrate = bytes[i + 2] >> 4
    const rateIndex = (bytes[i + 2] >> 2) & 3
    if (version === 1 || layer === 0 || bitrate === 15 || rateIndex === 3) continue
    const base = MP3_RATES[rateIndex]
    return version === 3 ? base : version === 2 ? base / 2 : base / 4
  }
  return null
}

/** A short name for the container or codec, from the first bytes. */
export function sniffFormat(bytes: Uint8Array, fileName = ''): string {
  if (isWav(bytes)) return 'WAV'
  if (ascii(bytes, 0, 4) === 'fLaC') return 'FLAC'
  if (ascii(bytes, 0, 4) === 'OggS') {
    if (indexOfAscii(bytes, 'OpusHead', 0, 512) >= 0) return 'Ogg Opus'
    if (indexOfAscii(bytes, 'vorbis', 0, 512) >= 0) return 'Ogg Vorbis'
    return 'Ogg'
  }
  if (ascii(bytes, 4, 4) === 'ftyp') {
    const brand = ascii(bytes, 8, 4)
    return brand.startsWith('M4A') || brand.startsWith('M4B') ? 'M4A (AAC)' : 'MP4'
  }
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) return 'WebM / Matroska'
  if (ascii(bytes, 0, 4) === 'FORM' && ascii(bytes, 8, 3) === 'AIF') return 'AIFF'
  if (bytes[0] === 0xff && (bytes[1] & 0xf6) === 0xf0) return 'AAC (ADTS)'
  if (ascii(bytes, 0, 3) === 'ID3' || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)) return 'MP3'
  const ext = fileName.split('.').pop()
  return ext && ext !== fileName ? ext.toUpperCase() : 'Unknown'
}

/** The file's own sample rate from its header, when the format makes that easy. */
export function sniffSampleRate(bytes: Uint8Array): number | null {
  if (ascii(bytes, 0, 4) === 'fLaC' && bytes.length >= 21) {
    const rate = (bytes[18] << 12) | (bytes[19] << 4) | (bytes[20] >> 4)
    return rate || null
  }
  if (ascii(bytes, 0, 4) === 'OggS') {
    // Opus always decodes at 48 kHz, whatever rate the source had.
    if (indexOfAscii(bytes, 'OpusHead', 0, 512) >= 0) return 48000
    const at = indexOfAscii(bytes, '\u0001vorbis', 0, 512)
    if (at >= 0 && at + 16 <= bytes.length) {
      return (bytes[at + 12] | (bytes[at + 13] << 8) | (bytes[at + 14] << 16) | (bytes[at + 15] << 24)) >>> 0
    }
    return null
  }
  if (ascii(bytes, 4, 4) === 'ftyp') {
    // The AAC sample entry: 'mp4a', then 6 reserved, data ref, 8 reserved,
    // channels, sample size, 4 more, then the rate as 16.16 fixed point.
    const at = indexOfAscii(bytes, 'mp4a')
    if (at >= 0 && at + 30 <= bytes.length) {
      const rate = (bytes[at + 28] << 8) | bytes[at + 29]
      return rate >= 8000 ? rate : null
    }
    return null
  }
  if (bytes[0] === 0xff && (bytes[1] & 0xf6) === 0xf0) {
    const ADTS = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350]
    return ADTS[(bytes[2] >> 2) & 0xf] ?? null
  }
  if (ascii(bytes, 0, 3) === 'ID3' || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)) {
    return mp3Rate(bytes)
  }
  return null
}

type OfflineCtor = new (channels: number, length: number, sampleRate: number) => OfflineAudioContext

function offlineContext(rate: number): OfflineAudioContext | null {
  const scope = globalThis as unknown as { OfflineAudioContext?: OfflineCtor; webkitOfflineAudioContext?: OfflineCtor }
  const Ctor = scope.OfflineAudioContext ?? scope.webkitOfflineAudioContext
  if (!Ctor) return null
  try {
    return new Ctor(1, 1, rate)
  } catch {
    return rate === 48000 ? null : offlineContext(48000)
  }
}

export const DECODE_HELP =
  'This browser could not decode that file. Try WAV, MP3, M4A, Ogg or FLAC. A video needs an audio track the browser can play.'

export async function decodeAudioBytes(bytes: Uint8Array, fileName = ''): Promise<AudioData> {
  if (isWav(bytes)) {
    try {
      return decodeWav(bytes)
    } catch {
      // Fall through to the browser decoder for unusual WAV encodings.
    }
  }
  // Only Safari reads AIFF by itself.
  if (isAiff(bytes)) return decodeAiff(bytes)
  const rate = sniffSampleRate(bytes) ?? 48000
  const ctx = offlineContext(rate)
  if (!ctx) throw new Error('Audio decoding is not available in this browser.')
  const copy = bytes.slice().buffer
  let decoded: AudioBuffer
  try {
    decoded = await ctx.decodeAudioData(copy)
  } catch {
    throw new Error(fileName ? `${fileName}: ${DECODE_HELP}` : DECODE_HELP)
  }
  const channels = Array.from({ length: decoded.numberOfChannels }, (_, i) => decoded.getChannelData(i).slice())
  if (!channels.length || !channels[0].length) throw new Error('That file has no audio in it.')
  return { sampleRate: decoded.sampleRate, channels }
}

export async function decodeAudioFile(file: File): Promise<DecodedAudio> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  const audio = await decodeAudioBytes(bytes, file.name)
  return { name: file.name, size: file.size, mime: file.type, format: sniffFormat(bytes, file.name), audio }
}

/** Accept string for audio pickers: audio, plus video so its soundtrack can be pulled out. */
export const AUDIO_ACCEPT = 'audio/*,video/*,.mp3,.m4a,.aac,.ogg,.oga,.opus,.flac,.wav,.aif,.aiff,.webm,.mp4,.mov,.mkv'

export function looksLikeMedia(file: File): boolean {
  return (
    file.type.startsWith('audio/') ||
    file.type.startsWith('video/') ||
    /\.(mp3|m4a|aac|ogg|oga|opus|flac|wav|wave|webm|mp4|mov|mkv|aif|aiff)$/i.test(file.name)
  )
}
