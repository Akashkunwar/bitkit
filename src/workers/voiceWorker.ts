import { synthesize, type VoiceStep } from '../lib/naturalSpeech/engine'

export type VoiceRequest = { id: number; text: string; voice: string; speed: number }

export type VoiceReply =
  | { id: number; type: 'step'; step: VoiceStep }
  | { id: number; type: 'done'; sound: Int16Array }
  | { id: number; type: 'error'; code: string; message: string }

/** Half the memory of floats, and what a sound file holds in the end. */
function toInt16(samples: Float32Array): Int16Array {
  return Int16Array.from(samples, (value) => Math.max(-1, Math.min(1, value)) * 32767)
}

self.onmessage = async ({ data }: MessageEvent<VoiceRequest>) => {
  const { id, text, voice, speed } = data
  const reply = (message: VoiceReply, handOver: Transferable[] = []) =>
    (self as unknown as Worker).postMessage(message, handOver)
  try {
    const sound = toInt16(await synthesize(text, voice, speed, (step) => reply({ id, type: 'step', step })))
    reply({ id, type: 'done', sound }, [sound.buffer as ArrayBuffer])
  } catch (error) {
    const code = error instanceof Error && 'code' in error ? String(error.code) : 'engine'
    reply({ id, type: 'error', code, message: error instanceof Error ? error.message : String(error) })
  }
}
