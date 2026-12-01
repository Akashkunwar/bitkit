import { encodeWav as encodeChannels } from '../wav'

const RATE = 24000

/** 16-bit mono WAV bytes. The page plays these; nothing is uploaded. */
export function wavBytes(samples: Float32Array, sampleRate = RATE): Uint8Array {
  return encodeChannels([samples], sampleRate, 'pcm16')
}

export function encodeWav(samples: Float32Array, sampleRate = RATE): Blob {
  const bytes = wavBytes(samples, sampleRate)
  return new Blob([bytes.buffer as ArrayBuffer], { type: 'audio/wav' })
}

/** A few milliseconds of silence so one sentence doesn't crash into the next. */
export function withBreath(samples: Float32Array, ms = 70, sampleRate = RATE): Float32Array {
  const out = new Float32Array(samples.length + Math.round((sampleRate * ms) / 1000))
  out.set(samples)
  return out
}
