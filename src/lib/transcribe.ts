/** Starts Whisper in a worker and feeds it a recording. The engine itself is in whisper.ts and whisperOrt.ts. */

import type { TranscribeReply, TranscribeRequest } from '../workers/transcribeWorker'
import { abortError } from './audioStream'
import { forgetFiles, getPinned, keptFiles, type PinnedFile } from './pinnedFile'
import type { TranscribeOptions, TranscribeUpdate } from './whisper'

export type SpeechModelId = 'quick' | 'better' | 'best'

type SpeechModel = { encoder: PinnedFile; decoder: PinnedFile }

const CACHE = 'bitkit-transcribe'
const HOST = 'https://huggingface.co/onnx-community'

/*
 * OpenAI's Whisper (Apache-2.0) in the ONNX files the onnx-community project publishes. Each address names one commit
 * and every file is checked against its SHA-256, so a changed file is refused.
 */
const TINY = `${HOST}/whisper-tiny/resolve/ff4177021cc41f7db950912b73ea4fdf7d01d8e7`
const BASE = `${HOST}/whisper-base/resolve/27a07b4b52b3a4c5886134bb4320e93e1a4bbc7c`
const SMALL = `${HOST}/whisper-small/resolve/36050c46d777d46dc4b5f43f6d90574fc38f8732`

/** The word list is the same in all three. */
const VOCABULARY: PinnedFile = {
  url: `${TINY}/vocab.json`,
  bytes: 1036584,
  sha256: '50d6a919f0a0601d56a04eb583c780d18553aa388254ba3158eb6a00f13e2c1a',
}

const MODELS: Record<SpeechModelId, SpeechModel> = {
  quick: {
    encoder: {
      url: `${TINY}/onnx/encoder_model_quantized.onnx`,
      bytes: 10124990,
      sha256: '2af4a414ca47aa30f61246017e5fe82b0a8d229281d1255ba666a2a7f6b84d19',
    },
    decoder: {
      url: `${TINY}/onnx/decoder_model_merged_int8.onnx`,
      bytes: 30719241,
      sha256: '25e807a962b6349356d0ea5d0dfe530b7e5bf0e2a484aeca0359d03143faddd3',
    },
  },
  better: {
    encoder: {
      url: `${BASE}/onnx/encoder_model_quantized.onnx`,
      bytes: 23201314,
      sha256: '5862993336bf33acd23736071aae2b32261d3b1b2f37780194460d4ef974dd46',
    },
    decoder: {
      url: `${BASE}/onnx/decoder_model_merged_int8.onnx`,
      bytes: 53693315,
      sha256: 'fa3ef9902734ce5ae6f9ef2bdb2ba9a6c4b5785b09f4f420ce036573dc9d090b',
    },
  },
  best: {
    encoder: {
      url: `${SMALL}/onnx/encoder_model_q4.onnx`,
      bytes: 66182104,
      sha256: '9f088ad0fe15ba2cf094c9fb22ac7fe1111fc9ef317c1e4d1f6a3bca38a931ba',
    },
    decoder: {
      url: `${SMALL}/onnx/decoder_model_merged_int8.onnx`,
      bytes: 156750845,
      sha256: 'ec07c3cbb64172c39791e26ee870a65ac22b458c36722bfe2776b3dbf741e0c9',
    },
  },
}

export const SPEECH_MODELS: SpeechModelId[] = ['quick', 'better', 'best']

const filesOf = (id: SpeechModelId) => [VOCABULARY, MODELS[id].encoder, MODELS[id].decoder]

/** What a first use downloads, in bytes. */
export const modelBytes = (id: SpeechModelId) => filesOf(id).reduce((sum, file) => sum + file.bytes, 0)

export async function modelIsHere(id: SpeechModelId): Promise<boolean> {
  return (await keptFiles(filesOf(id), CACHE)).every(Boolean)
}

/** Keeps a model in this browser without starting it, for later without a connection. */
export async function storeModel(id: SpeechModelId, onBytes: (count: number) => void, signal: AbortSignal) {
  let before = 0
  for (const file of filesOf(id)) {
    await getPinned(file, CACHE, (count) => onBytes(before + count), signal)
    before += file.bytes
  }
}

/** Frees the space a model takes. The small word list stays, since the others use it too. */
export const removeModel = (id: SpeechModelId) => forgetFiles([MODELS[id].encoder, MODELS[id].decoder], CACHE)

/** Devanagari and most other scripts only come out right from the largest of the three. */
export function suggestedModel(language: string | null): SpeechModelId {
  return language === null || language === 'en' ? 'better' : 'best'
}

export type TranscribeStep =
  { step: 'download'; loaded: number; total: number } | { step: 'engine' } | ({ step: 'writing' } & TranscribeUpdate)

let worker: Worker | null = null
let ready: SpeechModelId | null = null

/** Ends the worker, and with it any transcription. The model goes from memory but stays in the browser's storage. */
export function closeTranscriber(): void {
  worker?.terminate()
  worker = null
  ready = null
}

function ask(
  message: TranscribeRequest,
  handOver: Transferable[],
  onUpdate: (update: TranscribeUpdate) => void,
  signal: AbortSignal,
): Promise<TranscribeUpdate | null> {
  worker ??= new Worker(new URL('../workers/transcribeWorker.ts', import.meta.url), { type: 'module' })
  const running = worker
  return new Promise((resolve, reject) => {
    const end = (act: () => void) => {
      signal.removeEventListener('abort', stop)
      act()
    }
    // The engine never pauses to look at messages, so stopping means ending the worker.
    const stop = () => {
      closeTranscriber()
      end(() => reject(abortError()))
    }
    const fail = (text: string) => {
      closeTranscriber()
      end(() => reject(new Error(text)))
    }
    signal.addEventListener('abort', stop, { once: true })
    running.onerror = (event) => fail(event.message || 'The speech engine stopped.')
    running.onmessage = ({ data }: MessageEvent<TranscribeReply>) => {
      if (data.type === 'update') onUpdate(data.update)
      else if (data.type === 'done') end(() => resolve(data.update))
      else fail(data.message)
    }
    running.postMessage(message, handOver)
  })
}

/** Writes down what is said in `samples` (16 kHz, one channel), which are handed over and cannot be used again. */
export async function transcribeSound(
  samples: Float32Array,
  id: SpeechModelId,
  options: TranscribeOptions,
  onStep: (step: TranscribeStep) => void,
  signal: AbortSignal,
): Promise<TranscribeUpdate> {
  if (!worker || ready !== id) {
    closeTranscriber()
    const total = modelBytes(id)
    let before = 0
    const parts: ArrayBuffer[] = []
    for (const file of filesOf(id)) {
      parts.push(
        await getPinned(file, CACHE, (count) => onStep({ step: 'download', loaded: before + count, total }), signal),
      )
      before += file.bytes
    }
    if (signal.aborted) throw abortError()
    onStep({ step: 'engine' })
    const [vocabulary, encoder, decoder] = parts
    await ask({ type: 'open', vocabulary, encoder, decoder }, parts, () => undefined, signal)
    ready = id
  }
  const result = await ask(
    { type: 'write', samples, options },
    [samples.buffer as ArrayBuffer],
    (update) => onStep({ step: 'writing', ...update }),
    signal,
  )
  return result!
}
