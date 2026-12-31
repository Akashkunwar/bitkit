import * as ort from 'onnxruntime-web/wasm'
import { OBJECT_SIZE } from '../lib/cutoutMask'

/** The model comes once, on its own. Each photo after that uses the session it started. */
export type CutoutRequest = { id: number; model?: ArrayBuffer; input?: Float32Array }
export type CutoutResponse = { id: number; scores?: Float32Array; error?: string }

// No wasmPaths: the engine file is the copy shipped with BitKit, not one from a CDN.
ort.env.wasm.numThreads = 1

let session: ort.InferenceSession | null = null

self.onmessage = async (event: MessageEvent<CutoutRequest>) => {
  const { id, input, model } = event.data
  const reply = (response: CutoutResponse) => (self as unknown as Worker).postMessage(response)
  try {
    if (model) session = await ort.InferenceSession.create(model, { executionProviders: ['wasm'] })
    if (!input) return reply({ id })
    if (!session) throw new Error('The model is not loaded.')
    const output = await session.run({
      [session.inputNames[0]]: new ort.Tensor('float32', input, [1, 3, OBJECT_SIZE, OBJECT_SIZE]),
    })
    // The model also returns its working drafts; the first output is the finished one.
    reply({ id, scores: Float32Array.from(output[session.outputNames[0]].data as Float32Array) })
  } catch (error) {
    reply({ id, error: error instanceof Error ? error.message : 'The model could not run.' })
  }
}
