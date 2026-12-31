import type * as OrtRuntime from 'onnxruntime-web/wasm'
import type { InferenceSession, Tensor } from 'onnxruntime-web/wasm'
import { MEL_BINS, MEL_FRAMES, type WhisperNet } from './whisper'

type Ort = typeof OrtRuntime

/**
 * Runs the two halves of a Whisper model in ONNX Runtime. The decoder file is the "merged" kind: it takes the memory
 * of earlier tokens as input, and works it out itself when there is none.
 */
export async function openWhisper(ort: Ort, encoderFile: ArrayBuffer, decoderFile: ArrayBuffer): Promise<WhisperNet> {
  const options: InferenceSession.SessionOptions = { executionProviders: ['wasm'], graphOptimizationLevel: 'all' }
  // One after the other: opening both at once needs twice the memory on a phone.
  const encoder = await ort.InferenceSession.create(encoderFile, options)
  const decoder = await ort.InferenceSession.create(decoderFile, options)
  const pastNames = decoder.inputNames.filter((name) => name.startsWith('past_key_values.'))
  const heads = { count: 0, size: 0 }
  let sound: Tensor | null = null
  let memory: Record<string, Tensor> = {}

  const flag = (value: boolean) => new ort.Tensor('bool', Uint8Array.of(value ? 1 : 0), [1])

  return {
    async listen(mel) {
      sound?.dispose()
      const result = await encoder.run({
        [encoder.inputNames[0]]: new ort.Tensor('float32', mel, [1, MEL_BINS, MEL_FRAMES]),
      })
      sound = result[encoder.outputNames[0]]
      // Whisper always uses heads of 64 values.
      heads.size = 64
      heads.count = sound.dims[2] / heads.size
      memory = {}
    },
    async next(tokens, fresh) {
      if (!sound) throw new Error('Nothing to transcribe yet.')
      if (fresh) memory = {}
      const known = Object.keys(memory).length > 0
      const feeds: Record<string, Tensor> = {
        input_ids: new ort.Tensor('int64', BigInt64Array.from(tokens, BigInt), [1, tokens.length]),
        encoder_hidden_states: sound,
        use_cache_branch: flag(known),
      }
      for (const name of pastNames) {
        feeds[name] = memory[name] ?? new ort.Tensor('float32', new Float32Array(0), [1, heads.count, 0, heads.size])
      }
      const result = await decoder.run(feeds)
      for (const name of pastNames) {
        // What was heard does not change within a window, so that half is only stored once.
        if (known && name.includes('.encoder.')) continue
        memory[name]?.dispose()
        memory[name] = result[name.replace('past_key_values', 'present')]
      }
      const scores = result.logits.data as Float32Array
      const copy = scores.slice()
      result.logits.dispose()
      return copy
    },
  }
}
