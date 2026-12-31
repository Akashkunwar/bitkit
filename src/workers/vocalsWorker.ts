import * as ort from 'onnxruntime-web/wasm'
import {
  centreVoice,
  MASK_BINS,
  MASK_FRAMES,
  maskedVoice,
  withoutVoice,
  type MaskModel,
  type Stereo,
} from '../lib/vocals'
import { calmly } from '../lib/audioStream'

export type VocalsRequest =
  { type: 'open'; voice: ArrayBuffer; music: ArrayBuffer } | { type: 'split'; mix: Stereo; way: 'quick' | 'model' }

export type VocalsReply =
  | { type: 'progress'; fraction: number }
  | { type: 'done'; result: { voice: Stereo; music: Stereo } | null }
  | { type: 'error'; message: string }

// No wasmPaths: the engine file is the copy shipped with BitKit, not one from a CDN.
ort.env.wasm.numThreads = 1

let model: MaskModel | null = null

async function openModel(voiceFile: ArrayBuffer, musicFile: ArrayBuffer): Promise<MaskModel> {
  const options: ort.InferenceSession.SessionOptions = { executionProviders: ['wasm'] }
  const voice = await ort.InferenceSession.create(voiceFile, options)
  const music = await ort.InferenceSession.create(musicFile, options)
  const run = async (session: ort.InferenceSession, loudness: Float32Array) => {
    const input = new ort.Tensor('float32', loudness, [2, 1, MASK_FRAMES, MASK_BINS])
    const result = await session.run({ [session.inputNames[0]]: input })
    return result[session.outputNames[0]].data as Float32Array
  }
  return async (loudness) => ({ voice: await run(voice, loudness), music: await run(music, loudness) })
}

self.onmessage = async ({ data }: MessageEvent<VocalsRequest>) => {
  const reply = (message: VocalsReply, handOver: Transferable[] = []) =>
    (self as unknown as Worker).postMessage(message, handOver)
  try {
    if (data.type === 'open') {
      model = await openModel(data.voice, data.music)
      reply({ type: 'done', result: null })
      return
    }
    const report = calmly((fraction) => reply({ type: 'progress', fraction }))
    let voice: Stereo
    if (data.way === 'quick') {
      const work = centreVoice(data.mix)
      for (;;) {
        const step = work.next()
        if (step.done) {
          voice = step.value
          break
        }
        report(step.value)
      }
    } else {
      if (!model) throw new Error('The model is not loaded.')
      voice = await maskedVoice(data.mix, model, report)
    }
    const music = withoutVoice(data.mix, voice)
    reply(
      { type: 'done', result: { voice, music } },
      [...voice, ...music].map((side) => side.buffer as ArrayBuffer),
    )
  } catch (error) {
    reply({ type: 'error', message: error instanceof Error ? error.message : String(error) })
  }
}
