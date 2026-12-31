/**
 * Long-running audio work: the edit chain, joining, the STFT and the pitch
 * track. `handleAudioJob` is plain async code that yields between steps; the
 * audio worker runs it off the main thread, and `runAudioJob` falls back to
 * running it here (still in chunks) if module workers are unavailable.
 */

import {
  DEFAULT_PITCH,
  applyOp,
  audioStats,
  conformAudio,
  dominantFrequency,
  frameSpectrum,
  hannWindow,
  normalizePeak,
  resampleChannel,
  yinPitch,
  OP_LABELS,
  type AudioData,
  type AudioOp,
  type AudioStats,
  type JoinOptions,
} from './audioDsp'
import { joinLevelled } from './audioJoin'

export type SpectrogramJob = {
  type: 'spectrogram'
  channel: Float32Array
  sampleRate: number
  fftSize: number
  hop: number
  /** Pixel columns of the image; frames are folded into these. */
  columns: number
}

export type SpectrogramResult = {
  /** columns × bins, dBFS, column-major. */
  data: Float32Array
  columns: number
  bins: number
  /** The hop actually used (it grows on long files). */
  hop: number
  frames: number
}

export type PitchJob = {
  type: 'pitch'
  channel: Float32Array
  sampleRate: number
  minFreq: number
  maxFreq: number
  /** Seconds between pitch estimates. */
  step: number
}

export type PitchResult = {
  times: Float32Array
  /** Hz, or NaN where no steady pitch was found. */
  freqs: Float32Array
  /** Strongest frequency in the average spectrum. */
  dominant: number
}

export type AudioJob =
  | { type: 'chain'; audio: AudioData; ops: AudioOp[] }
  | { type: 'join'; clips: AudioData[]; options: JoinOptions }
  | { type: 'stats'; audio: AudioData }
  | SpectrogramJob
  | PitchJob

export type AudioJobResult<J extends AudioJob> = J extends { type: 'chain' | 'join' }
  ? AudioData
  : J extends { type: 'stats' }
    ? AudioStats
    : J extends { type: 'spectrogram' }
      ? SpectrogramResult
      : PitchResult

export type JobProgress = { fraction: number; label: string }

const pause = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

/** Frames per pixel column at most; past that the hop grows. */
const MAX_FRAMES_PER_COLUMN = 4

async function spectrogram(job: SpectrogramJob, progress: (p: JobProgress) => void): Promise<SpectrogramResult> {
  const { channel, fftSize } = job
  const columns = Math.max(1, Math.floor(job.columns))
  const n = channel.length
  const bins = fftSize / 2 + 1
  const span = Math.max(1, n - fftSize)
  const hop = Math.max(job.hop, Math.ceil(span / (columns * MAX_FRAMES_PER_COLUMN)))
  const frames = Math.max(1, Math.floor(span / hop) + 1)
  const data = new Float32Array(columns * bins).fill(-200)
  const window = hannWindow(fftSize)
  const scratch = { re: new Float64Array(fftSize), im: new Float64Array(fftSize) }
  // Columns with no frame of their own copy the nearest frame instead.
  const filled = new Uint8Array(columns)
  let lastPause = performance.now()
  for (let f = 0; f < frames; f += 1) {
    const start = f * hop
    const mags = frameSpectrum(channel, start, window, scratch)
    const centre = start + fftSize / 2
    const col = Math.min(columns - 1, Math.floor((centre / Math.max(1, n)) * columns))
    const base = col * bins
    for (let k = 0; k < bins; k += 1) {
      const db = 20 * Math.log10(mags[k] + 1e-10)
      if (db > data[base + k]) data[base + k] = db
    }
    filled[col] = 1
    if (performance.now() - lastPause > 30) {
      progress({ fraction: f / frames, label: 'Spectrogram' })
      await pause()
      lastPause = performance.now()
    }
  }
  let previous = -1
  for (let x = 0; x < columns; x += 1) {
    if (filled[x]) previous = x
    else if (previous >= 0) data.copyWithin(x * bins, previous * bins, previous * bins + bins)
  }
  const first = filled.indexOf(1)
  for (let x = 0; x < first; x += 1) data.copyWithin(x * bins, first * bins, first * bins + bins)
  return { data, columns, bins, hop, frames }
}

async function pitch(job: PitchJob, progress: (p: JobProgress) => void): Promise<PitchResult> {
  const { sampleRate, minFreq, maxFreq } = job
  // Pitch needs nothing above a few kHz, so work on a ~11 kHz copy.
  const factor = Math.max(1, Math.floor(sampleRate / Math.max(11025, maxFreq * 4)))
  const rate = sampleRate / factor
  const signal = factor > 1 ? resampleChannel(job.channel, 1 / factor) : job.channel
  progress({ fraction: 0.05, label: 'Pitch' })
  await pause()
  const frameLength = Math.ceil((rate / minFreq) * 2) + Math.round(rate * 0.01)
  const step = Math.max(Math.round(job.step * rate), 1)
  const count = Math.max(0, Math.floor((signal.length - frameLength) / step) + 1)
  const times = new Float32Array(count)
  const freqs = new Float32Array(count)
  const options = { ...DEFAULT_PITCH, minFreq, maxFreq }
  let lastPause = performance.now()
  for (let i = 0; i < count; i += 1) {
    const start = i * step
    const estimate = yinPitch(signal.subarray(start, start + frameLength), rate, options)
    times[i] = (start + frameLength / 2) / rate
    freqs[i] = estimate ? estimate.freq : Number.NaN
    if (performance.now() - lastPause > 30) {
      progress({ fraction: 0.05 + 0.75 * (i / count), label: 'Pitch' })
      await pause()
      lastPause = performance.now()
    }
  }
  // The dominant frequency comes from an averaged 8192-point spectrum of the original.
  const size = 8192
  const window = hannWindow(size)
  const scratch = { re: new Float64Array(size), im: new Float64Array(size) }
  const avg = new Float32Array(size / 2 + 1)
  const span = Math.max(1, job.channel.length - size)
  const frames = Math.min(400, Math.max(1, Math.floor(span / (size / 2)) + 1))
  const hop = frames > 1 ? span / (frames - 1) : 0
  for (let f = 0; f < frames; f += 1) {
    const mags = frameSpectrum(job.channel, Math.round(f * hop), window, scratch)
    for (let k = 0; k < avg.length; k += 1) avg[k] += mags[k] / frames
    if (performance.now() - lastPause > 30) {
      progress({ fraction: 0.8 + 0.2 * (f / frames), label: 'Spectrum' })
      await pause()
      lastPause = performance.now()
    }
  }
  return { times, freqs, dominant: dominantFrequency(avg, sampleRate, size) }
}

/** Runs one job, reporting progress and yielding between steps. */
export async function handleAudioJob<J extends AudioJob>(
  job: J,
  progress: (p: JobProgress) => void = () => {},
): Promise<AudioJobResult<J>> {
  type R = AudioJobResult<J>
  switch (job.type) {
    case 'chain': {
      let audio = job.audio
      for (let i = 0; i < job.ops.length; i += 1) {
        progress({ fraction: i / job.ops.length, label: OP_LABELS[job.ops[i].kind] })
        await pause()
        audio = applyOp(audio, job.ops[i])
        if (!audio.channels[0]?.length) throw new Error(`Nothing is left after “${OP_LABELS[job.ops[i].kind]}”.`)
      }
      return audio as R
    }
    case 'join': {
      const ready: AudioData[] = []
      for (let i = 0; i < job.clips.length; i += 1) {
        progress({ fraction: i / (job.clips.length + 1), label: `Clip ${i + 1} of ${job.clips.length}` })
        await pause()
        const conformed = conformAudio(job.clips[i], job.options.sampleRate, job.options.channelCount)
        ready.push(job.options.normalizeDb === null ? conformed : normalizePeak(conformed, job.options.normalizeDb))
      }
      progress({ fraction: job.clips.length / (job.clips.length + 1), label: 'Joining' })
      await pause()
      return joinLevelled(ready, job.options) as R
    }
    case 'stats':
      return audioStats(job.audio) as R
    case 'spectrogram':
      return (await spectrogram(job, progress)) as R
    case 'pitch':
      return (await pitch(job, progress)) as R
  }
  throw new Error('Unknown audio job.')
}

/** Buffers in a result that can be handed over without copying. */
export function transferablesOf(result: unknown): ArrayBuffer[] {
  const out: ArrayBuffer[] = []
  const add = (value: unknown) => {
    if (ArrayBuffer.isView(value) && value.buffer instanceof ArrayBuffer && !out.includes(value.buffer)) {
      out.push(value.buffer)
    }
  }
  if (result && typeof result === 'object') {
    for (const value of Object.values(result)) {
      if (Array.isArray(value)) value.forEach(add)
      else add(value)
    }
  }
  return out
}

export type WorkerRequest = { id: number; job: AudioJob }
export type WorkerReply =
  | { id: number; kind: 'progress'; progress: JobProgress }
  | { id: number; kind: 'done'; result: unknown }
  | { id: number; kind: 'error'; message: string }

function makeWorker(): Worker | null {
  if (typeof Worker === 'undefined') return null
  try {
    return new Worker(new URL('../workers/audioWorker.ts', import.meta.url), { type: 'module' })
  } catch {
    return null
  }
}

export class AbortedError extends Error {
  constructor() {
    super('Cancelled.')
    this.name = 'AbortError'
  }
}

let nextId = 1

/**
 * Runs a job in a fresh worker (terminated when it finishes or the signal
 * aborts), or here in chunks if workers are unavailable. Input arrays are
 * copied to the worker, so the caller keeps its own.
 */
export function runAudioJob<J extends AudioJob>(
  job: J,
  onProgress?: (p: JobProgress) => void,
  signal?: AbortSignal,
): Promise<AudioJobResult<J>> {
  if (signal?.aborted) return Promise.reject(new AbortedError())
  const worker = makeWorker()
  if (!worker) {
    return handleAudioJob(job, (p) => {
      if (!signal?.aborted) onProgress?.(p)
    }).then((result) => {
      if (signal?.aborted) throw new AbortedError()
      return result
    })
  }
  const id = nextId++
  return new Promise<AudioJobResult<J>>((resolve, reject) => {
    const finish = () => {
      worker.terminate()
      signal?.removeEventListener('abort', onAbort)
    }
    const onAbort = () => {
      finish()
      reject(new AbortedError())
    }
    signal?.addEventListener('abort', onAbort)
    worker.onmessage = (event: MessageEvent<WorkerReply>) => {
      const reply = event.data
      if (reply.id !== id) return
      if (reply.kind === 'progress') onProgress?.(reply.progress)
      else if (reply.kind === 'done') {
        finish()
        resolve(reply.result as AudioJobResult<J>)
      } else {
        finish()
        reject(new Error(reply.message))
      }
    }
    worker.onerror = (event) => {
      event.preventDefault()
      finish()
      // A worker that failed to start: run here instead.
      handleAudioJob(job, onProgress).then(resolve, reject)
    }
    const request: WorkerRequest = { id, job }
    worker.postMessage(request)
  })
}

export function isAbort(err: unknown): boolean {
  return err instanceof Error && err.name === 'AbortError'
}
