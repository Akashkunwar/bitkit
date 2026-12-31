/** The page's side of the audio editor: talks to the worker that holds the sound. */

import type { AudioData, AudioStats } from './audioDsp'
import type { EditStep } from './audioSteps'
import { StepError, type EngineReply, type EngineRequest, type RunResult, type Sound, type Which } from './editorEngine'
import { abortError } from './audioStream'

type Waiting = {
  resolve: (value: never) => void
  reject: (reason: Error) => void
  onProgress?: (fraction: number) => void
}

type Ask = EngineRequest extends infer R ? (R extends EngineRequest ? Omit<R, 'id'> : never) : never

export class SoundEditor {
  private readonly worker = new Worker(new URL('../workers/editorWorker.ts', import.meta.url), { type: 'module' })
  private readonly waiting = new Map<number, Waiting>()
  private nextId = 1

  constructor() {
    this.worker.onmessage = ({ data }: MessageEvent<EngineReply>) => {
      const job = this.waiting.get(data.id)
      if (!job) return
      if (data.type === 'progress') {
        job.onProgress?.(data.fraction)
        return
      }
      this.waiting.delete(data.id)
      if (data.type === 'done') job.resolve(data.value as never)
      else if (data.stopped) job.reject(abortError())
      else if (data.step !== undefined) job.reject(new StepError(data.step, Boolean(data.empty), data.message))
      else job.reject(new Error(data.message))
    }
    this.worker.onerror = (event) => {
      event.preventDefault()
      this.fail(new Error(event.message || 'The audio engine stopped.'))
    }
  }

  private fail(error: Error): void {
    const jobs = [...this.waiting.values()]
    this.waiting.clear()
    for (const { reject } of jobs) reject(error)
  }

  private ask<T>(request: Ask, transfer: Transferable[] = [], onProgress?: (fraction: number) => void): Promise<T> {
    const id = this.nextId++
    return new Promise<T>((resolve, reject) => {
      this.waiting.set(id, { resolve: resolve as (value: never) => void, reject, onProgress })
      this.worker.postMessage({ ...request, id } as EngineRequest, transfer)
    })
  }

  /** Hands the sound over. The arrays are empty on the page afterwards. */
  open(audio: AudioData): Promise<Sound> {
    const buffers = new Set(audio.channels.map((channel) => channel.buffer as ArrayBuffer))
    return this.ask<Sound>({ type: 'open', audio }, [...buffers])
  }

  /** Runs all the steps from the opened sound. A newer run stops an older one, which then ends with an AbortError. */
  run(steps: EditStep[], onProgress?: (fraction: number) => void): Promise<RunResult> {
    return this.ask<RunResult>({ type: 'run', steps }, [], onProgress)
  }

  stop(): void {
    void this.ask({ type: 'stop' })
  }

  stats(which: Which): Promise<AudioStats> {
    return this.ask<AudioStats>({ type: 'stats', which })
  }

  read(which: Which, from: number, count: number): Promise<Float32Array[]> {
    return this.ask<Float32Array[]>({ type: 'read', which, from, count })
  }

  close(): void {
    this.worker.terminate()
    this.fail(abortError())
  }
}
