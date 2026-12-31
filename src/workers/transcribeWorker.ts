import * as ort from 'onnxruntime-web/wasm'
import { transcribe, type TranscribeOptions, type TranscribeUpdate, type WhisperNet } from '../lib/whisper'
import { openWhisper } from '../lib/whisperOrt'

export type TranscribeRequest =
  | { type: 'open'; vocabulary: ArrayBuffer; encoder: ArrayBuffer; decoder: ArrayBuffer }
  | { type: 'write'; samples: Float32Array; options: TranscribeOptions }

export type TranscribeReply =
  | { type: 'update'; update: TranscribeUpdate }
  | { type: 'done'; update: TranscribeUpdate | null }
  | { type: 'error'; message: string }

// No wasmPaths: the engine file is the copy shipped with BitKit, not one from a CDN.
ort.env.wasm.numThreads = 1

let net: WhisperNet | null = null
let vocabulary: Record<string, number> = {}

self.onmessage = async ({ data }: MessageEvent<TranscribeRequest>) => {
  const reply = (message: TranscribeReply) => (self as unknown as Worker).postMessage(message)
  try {
    if (data.type === 'open') {
      vocabulary = JSON.parse(new TextDecoder().decode(data.vocabulary)) as Record<string, number>
      net = await openWhisper(ort, data.encoder, data.decoder)
      reply({ type: 'done', update: null })
      return
    }
    if (!net) throw new Error('The model is not loaded.')
    const update = await transcribe(data.samples, net, vocabulary, data.options, (step) =>
      reply({ type: 'update', update: step }),
    )
    reply({ type: 'done', update })
  } catch (error) {
    reply({ type: 'error', message: error instanceof Error ? error.message : String(error) })
  }
}
