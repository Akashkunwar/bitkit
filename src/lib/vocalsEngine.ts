/** Runs the vocal remover in a worker and fetches its model. The arithmetic is in vocals.ts. */

import type { VocalsReply, VocalsRequest } from '../workers/vocalsWorker'
import { abortError } from './audioStream'
import { VOCALS_CACHE, VOCALS_FILES } from './engineFiles'
import { getPinned, keptFiles } from './pinnedFile'
import type { Stereo, VocalWay } from './vocals'

const FILES = Object.values(VOCALS_FILES)

/** What a first use downloads from the other site, in bytes. */
export const VOCALS_BYTES = FILES.reduce((sum, file) => sum + file.bytes, 0)

export const vocalsModelIsHere = async () => (await keptFiles(FILES, VOCALS_CACHE)).every(Boolean)

export type VocalsStep =
  { step: 'download'; loaded: number; total: number } | { step: 'engine' } | { step: 'working'; fraction: number }

export type SplitSong = { voice: Stereo; music: Stereo }

let worker: Worker | null = null
let ready = false

/** Ends the worker and any work in it. The model stays in the browser's storage. */
export function closeVocals(): void {
  worker?.terminate()
  worker = null
  ready = false
}

function ask(
  message: VocalsRequest,
  handOver: Transferable[],
  onProgress: (fraction: number) => void,
  signal: AbortSignal,
): Promise<SplitSong | null> {
  worker ??= new Worker(new URL('../workers/vocalsWorker.ts', import.meta.url), { type: 'module' })
  const running = worker
  return new Promise((resolve, reject) => {
    const end = (act: () => void) => {
      signal.removeEventListener('abort', stop)
      act()
    }
    // The model never pauses to look at messages, so stopping means ending the worker.
    const stop = () => {
      closeVocals()
      end(() => reject(abortError()))
    }
    const fail = (text: string) => {
      closeVocals()
      end(() => reject(new Error(text)))
    }
    signal.addEventListener('abort', stop, { once: true })
    running.onerror = (event) => fail(event.message || 'The engine stopped.')
    running.onmessage = ({ data }: MessageEvent<VocalsReply>) => {
      if (data.type === 'progress') onProgress(data.fraction)
      else if (data.type === 'done') end(() => resolve(data.result))
      else fail(data.message)
    }
    running.postMessage(message, handOver)
  })
}

/** Splits a song, 44.1 kHz stereo, which is handed over and cannot be used again. Ask before the 'model' way. */
export async function splitSong(
  mix: Stereo,
  way: VocalWay,
  onStep: (step: VocalsStep) => void,
  signal: AbortSignal,
): Promise<SplitSong> {
  if (way === 'model' && !(worker && ready)) {
    let before = 0
    const parts: ArrayBuffer[] = []
    for (const file of FILES) {
      const onBytes = (count: number) => onStep({ step: 'download', loaded: before + count, total: VOCALS_BYTES })
      parts.push(await getPinned(file, VOCALS_CACHE, onBytes, signal))
      before += file.bytes
    }
    if (signal.aborted) throw abortError()
    onStep({ step: 'engine' })
    const [voice, music] = parts
    await ask({ type: 'open', voice, music }, parts, () => undefined, signal)
    ready = true
  }
  onStep({ step: 'working', fraction: 0 })
  const sides = [...new Set(mix.map((side) => side.buffer as ArrayBuffer))]
  const result = await ask(
    { type: 'split', mix, way },
    sides,
    (fraction) => onStep({ step: 'working', fraction }),
    signal,
  )
  return result!
}
