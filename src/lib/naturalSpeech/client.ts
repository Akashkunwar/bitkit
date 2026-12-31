/**
 * The natural voice, spoken in a worker so that the page never stands still. Pieces that were made once are kept, so
 * that listening and saving share the work. Ask for the download first.
 */

import type { VoiceReply, VoiceRequest } from '../../workers/voiceWorker'
import { abortError } from '../audioStream'
import type { VoiceStep } from './engine'

export const VOICE_RATE = 24_000

/** About half an hour of sound. */
const ROOM = VOICE_RATE * 60 * 30

const made = new Map<string, Int16Array>()
let held = 0

function keep(key: string, sound: Int16Array): void {
  made.set(key, sound)
  held += sound.length
  for (const [oldest, old] of made) {
    if (held <= ROOM || oldest === key) break
    made.delete(oldest)
    held -= old.length
  }
}

let worker: Worker | null = null
let lastId = 0
/** The worker takes one piece at a time; the rest wait here, where they can still be called off. */
let turn: Promise<unknown> = Promise.resolve()
let giveUp: (() => void) | null = null

/** Ends the worker, for a page that is closing. The voice stays in the browser's storage. */
export function closeVoice(): void {
  worker?.terminate()
  worker = null
  giveUp?.()
  made.clear()
  held = 0
}

function ask(request: Omit<VoiceRequest, 'id'>, onStep?: (step: VoiceStep) => void): Promise<Int16Array> {
  worker ??= new Worker(new URL('../../workers/voiceWorker.ts', import.meta.url), { type: 'module' })
  const running = worker
  lastId += 1
  const id = lastId
  return new Promise((resolve, reject) => {
    giveUp = () => reject(abortError())
    const fail = (code: string, message: string) => reject(Object.assign(new Error(message), { code }))
    running.onerror = (event) => {
      if (worker === running) worker = null
      running.terminate()
      fail('engine', event.message || 'The voice stopped.')
    }
    running.onmessage = ({ data }: MessageEvent<VoiceReply>) => {
      if (data.id !== id) return
      if (data.type === 'step') onStep?.(data.step)
      else if (data.type === 'done') resolve(data.sound)
      else fail(data.code, data.message)
    }
    running.postMessage({ ...request, id })
  })
}

/** One piece of text as 24 kHz mono sound. Empty when the voice has nothing to say for it. */
export async function speakPiece(
  text: string,
  voice: string,
  speed: number,
  signal?: AbortSignal,
  onStep?: (step: VoiceStep) => void,
): Promise<Int16Array> {
  const key = `${voice} ${speed} ${text}`
  const work = turn.then(async () => {
    if (signal?.aborted) throw abortError()
    const known = made.get(key)
    if (known) return known
    const sound = await ask({ text, voice, speed }, onStep)
    if (!made.has(key)) keep(key, sound)
    return sound
  })
  turn = work.catch(() => undefined)
  const sound = await work
  if (signal?.aborted) throw abortError()
  return sound
}
