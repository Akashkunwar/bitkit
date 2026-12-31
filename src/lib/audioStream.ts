/**
 * Reading sound from a file piece by piece.
 *
 * Decoding a whole hour at once needs well over a gigabyte. Here the file is decoded in small pieces by the browser's
 * own codecs, and each piece can be mixed to one channel and lowered to another rate before the next one is read, so
 * only the result is ever held.
 */

import type * as Mediabunny from 'mediabunny'
import type { InputAudioTrack } from 'mediabunny'
import { decodeAudioFile } from './audioDecode'
import { conformAudio, mixToMono, resampleAudio, surroundToStereo, trimAudio, type AudioData } from './audioDsp'

export { surroundToStereo }
import { StreamResampler } from './resampleStream'

export type AudioFacts = {
  /** Seconds. */
  duration: number
  sampleRate: number
  channels: number
  codec: string
  /** False when the browser can only decode this file whole, if at all. */
  inPieces: boolean
}

/** `code` lets a screen word the message in the visitor's language. */
export class AudioFileError extends Error {
  constructor(
    readonly code: 'unreadable' | 'no-sound' | 'codec',
    message: string,
    readonly codec?: string,
  ) {
    super(message)
    this.name = 'AudioFileError'
  }
}

/** Passes progress on at most ten times a second: a screen redrawn for every packet takes longer than the work. */
export function calmly(onProgress: (fraction: number) => void): (fraction: number) => void {
  let last = 0
  return (fraction) => {
    const now = performance.now()
    if (fraction < 1 && now - last < 100) return
    last = now
    onProgress(fraction)
  }
}

export const abortError = () => new DOMException('Cancelled.', 'AbortError')

const formatList = (m: typeof Mediabunny) => [
  m.MP4,
  m.QTFF,
  m.MATROSKA,
  m.WEBM,
  m.WAVE,
  m.OGG,
  m.MP3,
  m.FLAC,
  m.ADTS,
  m.MPEG_TS,
]

/** Opens a file and finds its main sound track. Close the input when finished. */
export async function openSound(file: Blob) {
  const media = await import('mediabunny')
  const input = new media.Input({ source: new media.BlobSource(file), formats: formatList(media) })
  try {
    if (!(await input.canRead()))
      throw new AudioFileError('unreadable', 'That file is not a kind of audio or video that can be read here.')
    const track = await input.getPrimaryAudioTrack()
    if (!track) throw new AudioFileError('no-sound', 'That file has no sound in it.')
    return { media, input, track }
  } catch (error) {
    input.dispose()
    throw error
  }
}

async function lengthOf(track: InputAudioTrack): Promise<number> {
  const quick = await track.getDurationFromMetadata().catch(() => null)
  return quick && quick > 0 ? quick : ((await track.computeDurationOrNull()) ?? 0)
}

/** Length, rate and channels without decoding the file. Null when the file has to be decoded to find out. */
export async function audioFacts(file: Blob): Promise<AudioFacts | null> {
  let opened: Awaited<ReturnType<typeof openSound>>
  try {
    opened = await openSound(file)
  } catch (error) {
    if (error instanceof AudioFileError && error.code === 'no-sound') throw error
    return null
  }
  const { input, track } = opened
  try {
    return {
      duration: await lengthOf(track),
      sampleRate: await track.getSampleRate(),
      channels: await track.getNumberOfChannels(),
      codec: (await track.getCodec()) ?? (await track.getCodecParameterString()) ?? '',
      inPieces: await track.canDecode().catch(() => false),
    }
  } catch {
    return null
  } finally {
    input.dispose()
  }
}

export type SoundOptions = {
  /** Leave out to keep the file's own. A function is given the file's own and answers with the one to use. */
  sampleRate?: number | ((own: number) => number)
  /** Leave out to keep the file's own. */
  channels?: 1 | 2 | ((own: number) => number)
  /** Seconds. */
  start?: number
  end?: number
}

export type SoundInfo = { sampleRate: number; channels: number; duration: number }

const pick = <T extends number>(choice: T | ((own: number) => number) | undefined, own: number): number =>
  typeof choice === 'function' ? choice(own) : (choice ?? own)

/**
 * Decodes a file and hands over one piece after another, already at the rate and channel count asked for. Gaps in the
 * track are filled with silence so times stay right.
 */
export async function eachPiece(
  file: File,
  options: SoundOptions,
  onStart: (info: SoundInfo) => void | Promise<void>,
  onPiece: (channels: Float32Array[]) => void | Promise<void>,
  onProgress: (fraction: number) => void = () => undefined,
  signal?: AbortSignal,
): Promise<void> {
  const report = calmly(onProgress)
  const stop = () => {
    if (signal?.aborted) throw abortError()
  }
  let opened: Awaited<ReturnType<typeof openSound>> | null = null
  try {
    opened = await openSound(file)
    if (!(await opened.track.canDecode())) {
      opened.input.dispose()
      opened = null
    }
  } catch (error) {
    if (error instanceof AudioFileError && error.code === 'no-sound') throw error
  }
  stop()
  if (!opened) {
    // An older browser, or a format only its built-in decoder knows. The file is then decoded whole.
    const whole = await wholeFile(file, options)
    stop()
    const total = whole.channels[0].length
    await onStart({ sampleRate: whole.sampleRate, channels: whole.channels.length, duration: total / whole.sampleRate })
    const size = Math.max(4096, Math.round(whole.sampleRate / 2))
    for (let at = 0; at < total; at += size) {
      stop()
      await onPiece(whole.channels.map((channel) => channel.subarray(at, at + size)))
      report(Math.min(1, (at + size) / total))
      await breathe()
    }
    return
  }
  const { media, input, track } = opened
  try {
    const length = await lengthOf(track)
    const start = Math.max(0, options.start ?? 0)
    const end = Math.min(options.end ?? Infinity, length || Infinity)
    const sink = new media.AudioSampleSink(track)
    let resampler: StreamResampler | null = null
    let rate = 0
    let count = 0
    /** Input frames handed on so far, counted from `start`. */
    let position = 0
    for await (const sample of sink.samples(start, Number.isFinite(end) ? end : undefined)) {
      try {
        stop()
        if (!resampler) {
          rate = sample.sampleRate
          count = pick(options.channels, sample.numberOfChannels)
          const outRate = pick(options.sampleRate, rate)
          resampler = new StreamResampler(rate, outRate, count)
          const seconds = Number.isFinite(end) ? Math.max(0, end - start) : 0
          await onStart({ sampleRate: outRate, channels: count, duration: seconds })
        }
        let planes: Float32Array[] = Array.from({ length: sample.numberOfChannels }, (_, planeIndex) => {
          const plane = new Float32Array(sample.numberOfFrames)
          sample.copyTo(plane, { planeIndex, format: 'f32-planar' })
          return plane
        })
        if (count === 1 && planes.length > 1) planes = [mixToMono(planes)]
        else if (count === 2 && planes.length === 1) planes = [planes[0], planes[0]]
        else if (count === 2 && planes.length > 2) {
          planes = surroundToStereo(planes)
        }
        // Where this piece belongs, in frames from the start.
        const target = Math.round((sample.timestamp - start) * rate)
        const gap = target - position
        if (gap > rate * 0.02 && gap < rate * 3600) {
          await onPiece(resampler.push(planes.map(() => new Float32Array(gap))))
          position += gap
        } else if (target < 0) {
          const skip = Math.min(-target, planes[0].length)
          planes = planes.map((plane) => plane.subarray(skip))
        }
        const room = Number.isFinite(end) ? Math.round((end - start) * rate) - position : Infinity
        if (planes[0].length > room) planes = planes.map((plane) => plane.subarray(0, Math.max(0, room)))
        if (planes[0].length) {
          await onPiece(resampler.push(planes))
          position += planes[0].length
        }
        if (Number.isFinite(end) && end > start) report(Math.min(1, position / rate / (end - start)))
      } finally {
        sample.close()
      }
      await breathe()
    }
    if (!resampler) throw new AudioFileError('no-sound', 'That file has no sound in it.')
    const tail = resampler.finish()
    if (tail[0]?.length) await onPiece(tail)
    report(1)
  } finally {
    input.dispose()
  }
}

async function wholeFile(file: File, options: SoundOptions): Promise<AudioData> {
  let audio: AudioData
  try {
    audio = (await decodeAudioFile(file)).audio
  } catch (error) {
    throw new AudioFileError('unreadable', error instanceof Error ? error.message : String(error))
  }
  if (options.start || options.end !== undefined) {
    audio = trimAudio(audio, options.start ?? 0, options.end ?? audio.channels[0].length / audio.sampleRate)
  }
  const rate = pick(options.sampleRate, audio.sampleRate)
  const count = pick(options.channels, audio.channels.length)
  if (rate === audio.sampleRate && count === audio.channels.length) return audio
  if (count > 2) return resampleAudio(audio, rate)
  return conformAudio(audio, rate, count === 1 ? 1 : 2)
}

let rested = 0

/** Lets the page draw and answer taps now and then during long work. */
async function breathe(): Promise<void> {
  const now = performance.now()
  if (now - rested < 40) return
  await new Promise((resolve) => setTimeout(resolve, 0))
  rested = performance.now()
}

/** Decodes a file, or part of it, straight to the rate and channels asked for. */
export async function readSound(
  file: File,
  options: SoundOptions = {},
  onProgress?: (fraction: number) => void,
  signal?: AbortSignal,
): Promise<AudioData> {
  let sampleRate = 0
  let channels: Float32Array[] = []
  let used = 0
  await eachPiece(
    file,
    options,
    (info) => {
      sampleRate = info.sampleRate
      const room = Math.ceil(info.duration * info.sampleRate) + info.sampleRate
      channels = Array.from({ length: info.channels }, () => new Float32Array(room))
    },
    (piece) => {
      const next = used + piece[0].length
      if (next > channels[0].length) {
        // The file was longer than it said.
        channels = channels.map((old) => {
          const bigger = new Float32Array(Math.ceil(next * 1.5))
          bigger.set(old)
          return bigger
        })
      }
      piece.forEach((data, c) => channels[c].set(data, used))
      used = next
    },
    onProgress,
    signal,
  )
  if (!used) throw new AudioFileError('no-sound', 'That file has no sound in it.')
  // A view keeps the spare second alive, which is nothing next to the copy that `slice` would make.
  return { sampleRate, channels: channels.map((channel) => channel.subarray(0, used)) }
}
