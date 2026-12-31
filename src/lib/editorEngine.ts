/**
 * The audio editor's working memory. It lives in a worker and holds the opened sound and the edited one; the page only
 * ever asks for a drawing of them, or for the few seconds it is about to play or save.
 */

import { frameCount, statsSteps, type AudioData, type AudioStats } from './audioDsp'
import { paced, runStep, type EditStep } from './audioSteps'
import type { Breathe } from './denoise'
import type { TimeMap } from './timeMap'

/** Lowest and highest sample of each run of `size` frames, over all channels. */
export type PeakIndex = { size: number; min: Float32Array; max: Float32Array }

export type Sound = { sampleRate: number; channels: number; frames: number; index: PeakIndex }

export type Which = 'source' | 'result'

export const INDEX_SIZE = 256

export function indexPeaks(channels: Float32Array[], size = INDEX_SIZE): PeakIndex {
  const n = channels[0]?.length ?? 0
  const count = Math.ceil(n / size)
  const min = new Float32Array(count)
  const max = new Float32Array(count)
  for (const channel of channels) {
    for (let b = 0; b < count; b += 1) {
      const end = Math.min(n, (b + 1) * size)
      let low = min[b]
      let high = max[b]
      for (let i = b * size; i < end; i += 1) {
        const v = channel[i]
        if (v < low) low = v
        if (v > high) high = v
      }
      min[b] = low
      max[b] = high
    }
  }
  return { size, min, max }
}

const describe = (audio: AudioData): Sound => ({
  sampleRate: audio.sampleRate,
  channels: audio.channels.length,
  frames: frameCount(audio),
  index: indexPeaks(audio.channels),
})

const bytesOf = (audio: AudioData) => frameCount(audio) * audio.channels.length * 4

/** Finished steps kept so that changing a later one does not run the slow ones again. */
const KEEP_BYTES = 400 * 1024 * 1024
const SLOW = new Set<EditStep['kind']>(['denoise', 'tempo', 'pitch', 'loudness', 'compress', 'silence'])

type Kept = { key: string; audio: AudioData; maps: TimeMap[] }

export class StepError extends Error {
  constructor(
    /** Which step failed, counted from 0. */
    readonly step: number,
    readonly empty: boolean,
    message: string,
  ) {
    super(message)
    this.name = 'StepError'
  }
}

export type RunResult = { sound: Sound; maps: TimeMap[] }

export class EditorEngine {
  private source: AudioData = { sampleRate: 48000, channels: [] }
  private result: AudioData = this.source
  private last: Kept | null = null
  private kept: Kept[] = []

  open(audio: AudioData): Sound {
    this.source = audio
    this.result = audio
    this.last = null
    this.kept = []
    return describe(audio)
  }

  async run(steps: EditStep[], breathe: Breathe = () => undefined): Promise<RunResult> {
    const key = (count: number) => JSON.stringify(steps.slice(0, count))
    let done = 0
    let audio = this.source
    let maps: TimeMap[] = []
    for (const known of [...this.kept, ...(this.last ? [this.last] : [])]) {
      const count = known.maps.length
      if (count > done && count <= steps.length && known.key === key(count)) {
        done = count
        audio = known.audio
        maps = [...known.maps]
      }
    }
    for (let i = done; i < steps.length; i += 1) {
      const step = steps[i]
      await breathe(i / steps.length)
      let changed: Awaited<ReturnType<typeof runStep>>
      try {
        changed = await runStep(audio, step, (fraction) => breathe((i + fraction) / steps.length))
      } catch (error) {
        if (error instanceof Error && error.name === 'AbortError') throw error
        throw new StepError(i, false, error instanceof Error ? error.message : String(error))
      }
      if (!frameCount(changed.audio)) throw new StepError(i, true, 'Nothing is left after this step.')
      audio = changed.audio
      maps = [...maps, changed.map]
      if (SLOW.has(step.kind) && i < steps.length - 1) this.keep({ key: key(i + 1), audio, maps })
    }
    this.result = audio
    this.last = { key: key(steps.length), audio, maps }
    return { sound: describe(audio), maps }
  }

  private keep(entry: Kept): void {
    const size = bytesOf(entry.audio)
    if (size > KEEP_BYTES) return
    this.kept = [...this.kept.filter((other) => other.key !== entry.key), entry]
    let total = this.kept.reduce((sum, other) => sum + bytesOf(other.audio), 0)
    while (total > KEEP_BYTES) total -= bytesOf(this.kept.shift()!.audio)
  }

  stats(which: Which, breathe: Breathe = () => undefined): Promise<AudioStats> {
    return paced(statsSteps(which === 'source' ? this.source : this.result), breathe)
  }

  /** A copy of a few seconds, cut short at the end of the sound. */
  read(which: Which, from: number, count: number): Float32Array[] {
    const { channels } = which === 'source' ? this.source : this.result
    return channels.map((channel) => channel.slice(Math.max(0, from), Math.max(0, from + count)))
  }
}

/* ----------------------------------------------------------- with the page */

export type EngineRequest =
  | { type: 'open'; id: number; audio: AudioData }
  | { type: 'run'; id: number; steps: EditStep[] }
  | { type: 'stats'; id: number; which: Which }
  | { type: 'read'; id: number; which: Which; from: number; count: number }
  /** Stops the run in progress. */
  | { type: 'stop'; id: number }

export type EngineReply =
  | { type: 'progress'; id: number; fraction: number }
  | { type: 'done'; id: number; value: unknown }
  | { type: 'error'; id: number; message: string; step?: number; empty?: boolean; stopped?: boolean }

const pause = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

/** Answers the page's requests. A new run, or a stop, ends the one before it at its next breath. */
export function serveEngine(send: (reply: EngineReply, transfer: Transferable[]) => void) {
  const engine = new EditorEngine()
  let latest = 0
  let queue: Promise<unknown> = Promise.resolve()

  /** Lets other requests in every few hundredths of a second. */
  const resting = (after: () => void = () => undefined) => {
    let rested = performance.now()
    return async () => {
      if (performance.now() - rested < 40) return
      await pause()
      rested = performance.now()
      after()
    }
  }

  const answer = async (request: EngineRequest): Promise<unknown> => {
    if (request.type === 'open') return engine.open(request.audio)
    if (request.type === 'read') return engine.read(request.which, request.from, request.count)
    if (request.type === 'stop') return null
    const mine = latest
    const stopped = () => {
      if (latest !== mine) throw new DOMException('Stopped.', 'AbortError')
    }
    // The opened sound stays, so it is measured to the end. Numbers for an older edit are of no use.
    if (request.type === 'stats')
      return engine.stats(request.which, resting(request.which === 'result' ? stopped : undefined))
    const rest = resting(stopped)
    let shown = -1
    return engine.run(request.steps, async (fraction) => {
      const step = Math.floor(fraction * request.steps.length + 1e-9)
      const percent = Math.floor(fraction * 100)
      if (step + percent !== shown) {
        shown = step + percent
        send({ type: 'progress', id: request.id, fraction }, [])
      }
      await rest()
    })
  }

  return (request: EngineRequest): void => {
    if (request.type === 'run' || request.type === 'stop') latest = request.id
    const reply = async () => {
      try {
        if (request.type === 'run' && latest !== request.id) throw new DOMException('Stopped.', 'AbortError')
        const value = await answer(request)
        const transfer: Transferable[] = []
        if (request.type === 'read')
          for (const plane of value as Float32Array[]) transfer.push(plane.buffer as ArrayBuffer)
        send({ type: 'done', id: request.id, value }, transfer)
      } catch (error) {
        const stopped = error instanceof Error && error.name === 'AbortError'
        const more = error instanceof StepError ? { step: error.step, empty: error.empty } : {}
        const message = error instanceof Error ? error.message : String(error)
        send({ type: 'error', id: request.id, message, stopped, ...more }, [])
      }
    }
    // Only opening and editing keep their order. The rest must not wait for a long step.
    if (request.type === 'open' || request.type === 'run') queue = queue.then(reply)
    else void reply()
  }
}
