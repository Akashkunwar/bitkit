/**
 * Saving sound as MP3, M4A, OGG, FLAC or WAV. Shared by every tool that offers an audio download.
 *
 * Writing the files is done by Mediabunny. AAC and Opus use the browser's own encoder. MP3, FLAC, and AAC where the
 * browser has none, use small encoders that load only when one is needed.
 */

import type * as Mediabunny from 'mediabunny'
import type { AudioCodec, MetadataTags, OutputFormat } from 'mediabunny'
import { surroundToStereo, type AudioData } from './audioDsp'
import { abortError, AudioFileError, calmly, eachPiece, openSound } from './audioStream'

export type AudioFormat = 'mp3' | 'm4a' | 'ogg' | 'flac' | 'wav'

export type WavDepth = 16 | 24 | 32

export type ExportSettings = {
  format: AudioFormat
  /** Thousands of bits a second, for MP3, M4A and OGG. */
  kbps: number
  /** Bits in a sample, for WAV and FLAC. 32 is floating point and WAV only. */
  depth: WavDepth
}

export type ConvertSettings = ExportSettings & {
  /** Null keeps the file's own rate, or the nearest one the format allows. */
  sampleRate: number | null
  /** Null keeps the file's own channels, up to two. */
  channels: 1 | 2 | null
  /** Moves the sound across untouched when it already fits the format. */
  keepOriginal: boolean
  /** Title, artist, cover and the like. */
  keepTags: boolean
}

export const DEFAULT_EXPORT: ExportSettings = { format: 'mp3', kbps: 192, depth: 16 }

type FormatInfo = {
  label: string
  ext: string
  mime: string
  codec: AudioCodec | null
  /** Has a bitrate to choose. */
  lossy: boolean
  rates: number[]
}

export const AUDIO_FORMATS: Record<AudioFormat, FormatInfo> = {
  mp3: {
    label: 'MP3',
    ext: 'mp3',
    mime: 'audio/mpeg',
    codec: 'mp3',
    lossy: true,
    rates: [8000, 11025, 12000, 16000, 22050, 24000, 32000, 44100, 48000],
  },
  m4a: { label: 'M4A (AAC)', ext: 'm4a', mime: 'audio/mp4', codec: 'aac', lossy: true, rates: [44100, 48000] },
  // Opus always works at 48 kHz inside, whatever goes in.
  ogg: { label: 'OGG (Opus)', ext: 'ogg', mime: 'audio/ogg', codec: 'opus', lossy: true, rates: [48000] },
  flac: {
    label: 'FLAC',
    ext: 'flac',
    mime: 'audio/flac',
    codec: 'flac',
    lossy: false,
    rates: [8000, 16000, 22050, 24000, 32000, 44100, 48000, 88200, 96000],
  },
  wav: {
    label: 'WAV',
    ext: 'wav',
    mime: 'audio/wav',
    codec: null,
    lossy: false,
    rates: [8000, 11025, 16000, 22050, 24000, 32000, 44100, 48000, 88200, 96000],
  },
}

export const FORMAT_ORDER: AudioFormat[] = ['mp3', 'm4a', 'ogg', 'flac', 'wav']

export const BITRATES = [320, 256, 192, 160, 128, 96, 64]

/** The rate to write: the wanted one when the format has it, otherwise the next one up. */
export function rateFor(format: AudioFormat, wanted: number): number {
  const { rates } = AUDIO_FORMATS[format]
  // WAV and FLAC can hold any rate, so an unusual one is kept.
  if (format === 'wav' || format === 'flac') return Math.min(192000, Math.max(8000, Math.round(wanted)))
  return rates.find((rate) => rate >= wanted) ?? rates[rates.length - 1]
}

/** MP3 has a lower ceiling at the lower rates. */
export function bitrateFor(format: AudioFormat, kbps: number, sampleRate: number): number {
  if (format !== 'mp3') return kbps
  return Math.min(kbps, sampleRate < 16000 ? 64 : sampleRate < 32000 ? 160 : 320)
}

/** A guess at the finished size in bytes. */
export function exportSize(settings: ExportSettings, seconds: number, sampleRate: number, channels: number): number {
  const rate = rateFor(settings.format, sampleRate)
  if (AUDIO_FORMATS[settings.format].lossy) {
    return (seconds * bitrateFor(settings.format, settings.kbps, rate) * 1000) / 8
  }
  const plain = seconds * rate * channels * (settings.depth / 8)
  // Most music shrinks to a little over half in FLAC.
  return settings.format === 'flac' ? plain * 0.6 : plain + 44
}

type Media = typeof Mediabunny

function container(media: Media, format: AudioFormat): OutputFormat {
  if (format === 'mp3') return new media.Mp3OutputFormat()
  if (format === 'm4a') return new media.Mp4OutputFormat({ fastStart: 'in-memory' })
  if (format === 'ogg') return new media.OggOutputFormat()
  if (format === 'flac') return new media.FlacOutputFormat()
  return new media.WavOutputFormat()
}

const wavCodec = (depth: WavDepth): AudioCodec => (depth === 32 ? 'pcm-f32' : depth === 24 ? 'pcm-s24' : 'pcm-s16')

const loaded = new Set<AudioFormat>()

/** Fetches an encoder when the browser has none that takes these settings. */
async function prepareEncoder(media: Media, format: AudioFormat, sampleRate: number, channels: number, kbps: number) {
  if (loaded.has(format) || format === 'wav') return
  const { codec } = AUDIO_FORMATS[format]
  const options = { numberOfChannels: channels, sampleRate, ...(format === 'flac' ? {} : { bitrate: kbps * 1000 }) }
  if (codec && (await media.canEncodeAudio(codec, options).catch(() => false))) return
  if (format === 'mp3') (await import('@mediabunny/mp3-encoder')).registerMp3Encoder()
  else if (format === 'flac') (await import('@mediabunny/flac-encoder')).registerFlacEncoder()
  else if (format === 'm4a') (await import('@mediabunny/aac-encoder')).registerAacEncoder()
  else throw new AudioFileError('codec', 'This browser cannot save OGG. Choose MP3 or M4A instead.', 'opus')
  loaded.add(format)
}

/** Takes sound in pieces and writes one file. */
export async function openAudioWriter(
  settings: ExportSettings,
  sampleRate: number,
  channels: number,
  tags?: MetadataTags,
) {
  const media = await import('mediabunny')
  const { format, depth } = settings
  const kbps = bitrateFor(format, settings.kbps, sampleRate)
  await prepareEncoder(media, format, sampleRate, channels, kbps)
  const target = new media.BufferTarget()
  const output = new media.Output({ format: container(media, format), target })
  const codec = AUDIO_FORMATS[format].codec ?? wavCodec(depth)
  const source = new media.AudioSampleSource(AUDIO_FORMATS[format].lossy ? { codec, bitrate: kbps * 1000 } : { codec })
  output.addAudioTrack(source)
  if (tags) output.setMetadataTags(tags)
  await output.start()
  // FLAC takes its depth from the samples it is given.
  const whole = !AUDIO_FORMATS[format].lossy && depth === 16
  let frames = 0
  return {
    async add(planes: Float32Array[]) {
      const count = planes[0]?.length ?? 0
      if (!count) return
      const data = whole ? new Int16Array(count * channels) : new Float32Array(count * channels)
      for (let c = 0; c < channels; c += 1) {
        const plane = planes[Math.min(c, planes.length - 1)]
        for (let i = 0; i < count; i += 1) {
          const value = plane[i] || 0
          if (depth === 32 && format === 'wav') data[i * channels + c] = value
          else {
            const safe = Math.max(-1, Math.min(1, value))
            data[i * channels + c] = whole ? Math.round(safe * 32767) : safe
          }
        }
      }
      const sample = new media.AudioSample({
        data,
        format: whole ? 's16' : 'f32',
        numberOfChannels: channels,
        sampleRate,
        timestamp: frames / sampleRate,
      })
      frames += count
      try {
        await source.add(sample)
      } finally {
        sample.close()
      }
    },
    /** How much has gone in so far. */
    seconds: () => frames / sampleRate,
    async finish(): Promise<Blob> {
      await output.finalize()
      if (!target.buffer) throw new Error('The file could not be written.')
      return new Blob([target.buffer], { type: AUDIO_FORMATS[format].mime })
    },
    async cancel() {
      await output.cancel().catch(() => undefined)
    },
  }
}

/** Writes sound that is already in memory. */
export async function encodeAudio(
  audio: AudioData,
  settings: ExportSettings,
  onProgress: (fraction: number) => void = () => undefined,
  signal?: AbortSignal,
): Promise<Blob> {
  const { sampleRate, channels } = audio
  const frames = channels[0]?.length ?? 0
  const read = (from: number, count: number) => channels.map((channel) => channel.subarray(from, from + count))
  return encodePieces({ sampleRate, channels: channels.length, frames }, read, settings, onProgress, signal)
}

/** The same for sound that is kept elsewhere: `read` gives `count` frames starting at `from`. */
export async function encodePieces(
  sound: { sampleRate: number; channels: number; frames: number },
  read: (from: number, count: number) => Float32Array[] | Promise<Float32Array[]>,
  settings: ExportSettings,
  onProgress: (fraction: number) => void = () => undefined,
  signal?: AbortSignal,
): Promise<Blob> {
  const { StreamResampler } = await import('./resampleStream')
  if (!sound.frames) throw new AudioFileError('no-sound', 'There is no sound to save.')
  const rate = rateFor(settings.format, sound.sampleRate)
  // FLAC and WAV keep surround sound; the others are written as stereo.
  const count = AUDIO_FORMATS[settings.format].lossy ? Math.min(2, sound.channels) : sound.channels
  const resampler = new StreamResampler(sound.sampleRate, rate, count)
  const writer = await openAudioWriter(settings, rate, count)
  const size = Math.round(sound.sampleRate / 2)
  const report = calmly(onProgress)
  try {
    for (let at = 0; at < sound.frames; at += size) {
      if (signal?.aborted) throw abortError()
      const planes = await read(at, Math.min(size, sound.frames - at))
      await writer.add(resampler.push(count === 2 ? surroundToStereo(planes) : planes))
      report(Math.min(1, (at + size) / sound.frames))
      if ((at / size) % 20 === 0) await new Promise((resolve) => setTimeout(resolve, 0))
    }
    await writer.add(resampler.finish())
    return await writer.finish()
  } catch (error) {
    await writer.cancel()
    throw error
  }
}

export type Converted = {
  blob: Blob
  /** The sound was moved across without being encoded again. */
  copied: boolean
  /** How much sound was written, when it was encoded. A damaged file can hold less than it says. */
  seconds?: number
}

/** Moves the sound track into a new file as it is. Null when it does not fit the format. */
async function copySound(
  file: File,
  settings: ConvertSettings,
  onProgress: (fraction: number) => void,
  signal?: AbortSignal,
): Promise<Blob | null> {
  const { media, input, track } = await openSound(file)
  try {
    const codec = await track.getCodec()
    const wanted = AUDIO_FORMATS[settings.format].codec ?? wavCodec(settings.depth)
    const fits = codec === wanted
    if (!fits) return null
    const target = new media.BufferTarget()
    const output = new media.Output({ format: container(media, settings.format), target })
    const conversion = await media.Conversion.init({
      input,
      output,
      tracks: 'primary',
      video: { discard: true },
      copy: { mode: 'forced', shiftTolerance: Infinity },
      ...(settings.keepTags ? {} : { tags: {} }),
      showWarnings: false,
    })
    if (!conversion.isValid) return null
    conversion.onProgress = calmly(onProgress)
    const cancel = () => void conversion.cancel()
    signal?.addEventListener('abort', cancel, { once: true })
    try {
      await conversion.execute()
    } finally {
      signal?.removeEventListener('abort', cancel)
    }
    return target.buffer ? new Blob([target.buffer], { type: AUDIO_FORMATS[settings.format].mime }) : null
  } catch (error) {
    if (signal?.aborted) throw abortError()
    if (error instanceof AudioFileError) throw error
    return null
  } finally {
    input.dispose()
  }
}

async function tagsOf(file: File): Promise<MetadataTags | undefined> {
  try {
    const { input } = await openSound(file)
    try {
      // The raw part belongs to the old format.
      const { raw: _raw, ...tags } = await input.getMetadataTags()
      return tags
    } finally {
      input.dispose()
    }
  } catch {
    return undefined
  }
}

/** Turns a file, audio or video, into an audio file. Reads and writes in pieces, so long recordings work too. */
export async function convertAudio(
  file: File,
  settings: ConvertSettings,
  onProgress: (fraction: number) => void = () => undefined,
  signal?: AbortSignal,
): Promise<Converted> {
  if (settings.keepOriginal && !settings.sampleRate && !settings.channels) {
    let blob: Blob | null = null
    try {
      blob = await copySound(file, settings, onProgress, signal)
    } catch (error) {
      if (signal?.aborted || (error instanceof AudioFileError && error.code === 'no-sound')) throw error
    }
    if (blob) return { blob, copied: true }
  }
  const tags = settings.keepTags ? await tagsOf(file) : undefined
  const lossless = !AUDIO_FORMATS[settings.format].lossy
  let writer: Awaited<ReturnType<typeof openAudioWriter>> | null = null
  try {
    await eachPiece(
      file,
      {
        sampleRate: (own) => rateFor(settings.format, settings.sampleRate ?? own),
        channels: settings.channels ?? ((own) => (lossless ? own : Math.min(2, own))),
      },
      async (info) => {
        writer = await openAudioWriter(settings, info.sampleRate, info.channels, tags)
      },
      (piece) => writer!.add(piece),
      onProgress,
      signal,
    )
    return { blob: await writer!.finish(), copied: false, seconds: writer!.seconds() }
  } catch (error) {
    await (writer as Awaited<ReturnType<typeof openAudioWriter>> | null)?.cancel()
    throw error
  }
}
