/**
 * Effects that shape sound without changing its length: tone, compression, limiting, loudness, mute and bleep. Like
 * audioDsp.ts, everything is plain arithmetic on Float32Array channels.
 */

import { dbToGain, finish, loudnessSteps, STRIDE, type AudioData, type Biquad } from './audioDsp'

const map = (audio: AudioData, change: (channel: Float32Array) => Float32Array): AudioData => ({
  sampleRate: audio.sampleRate,
  channels: audio.channels.map(change),
})

/* ------------------------------------------------------------------ tone */

/** Where each control works, in Hz: the body of a voice, its words, and its breath and shine. */
export const TONE_HZ = { bass: 150, mid: 1500, treble: 5000 }

/** The shelves and the bell from Robert Bristow-Johnson's Audio EQ Cookbook. */
export function toneFilter(kind: 'low' | 'bell' | 'high', hz: number, db: number, sampleRate: number): Biquad {
  // A corner close to half the sample rate would make the filter unstable.
  const w = (2 * Math.PI * Math.min(hz, sampleRate * 0.45)) / sampleRate
  const A = 10 ** (db / 40)
  const cos = Math.cos(w)
  const sin = Math.sin(w)
  if (kind === 'bell') {
    const alpha = sin / (2 * 0.7)
    const a0 = 1 + alpha / A
    return {
      b0: (1 + alpha * A) / a0,
      b1: (-2 * cos) / a0,
      b2: (1 - alpha * A) / a0,
      a1: (-2 * cos) / a0,
      a2: (1 - alpha / A) / a0,
    }
  }
  const alpha = (sin / 2) * Math.SQRT2
  const root = 2 * Math.sqrt(A) * alpha
  const sign = kind === 'low' ? 1 : -1
  const a0 = A + 1 + sign * (A - 1) * cos + root
  return {
    b0: (A * (A + 1 - sign * (A - 1) * cos + root)) / a0,
    b1: (sign * 2 * A * (A - 1 - sign * (A + 1) * cos)) / a0,
    b2: (A * (A + 1 - sign * (A - 1) * cos - root)) / a0,
    a1: (sign * -2 * (A - 1 + sign * (A + 1) * cos)) / a0,
    a2: (A + 1 + sign * (A - 1) * cos - root) / a0,
  }
}

function filterInPlace(data: Float32Array, f: Biquad): void {
  let [x1, x2, y1, y2] = [0, 0, 0, 0]
  for (let i = 0; i < data.length; i += 1) {
    const x = data[i]
    const y = f.b0 * x + f.b1 * x1 + f.b2 * x2 - f.a1 * y1 - f.a2 * y2
    x2 = x1
    x1 = x
    y2 = y1
    y1 = y
    data[i] = y
  }
}

export type Tone = { bass: number; mid: number; treble: number }

export function changeTone(audio: AudioData, { bass, mid, treble }: Tone): AudioData {
  const filters: Biquad[] = []
  if (bass) filters.push(toneFilter('low', TONE_HZ.bass, bass, audio.sampleRate))
  if (mid) filters.push(toneFilter('bell', TONE_HZ.mid, mid, audio.sampleRate))
  if (treble) filters.push(toneFilter('high', TONE_HZ.treble, treble, audio.sampleRate))
  return map(audio, (channel) => {
    const out = channel.slice()
    for (const filter of filters) filterInPlace(out, filter)
    return out
  })
}

/* ---------------------------------------------------------------- levels */

export type Compression = {
  /** Sound above this, in dBFS, is turned down. */
  thresholdDb: number
  ratio: number
  /** Milliseconds. */
  attack: number
  release: number
  /** Turns everything up again by what the loudest sound lost. */
  makeup: boolean
}

const SOFT_KNEE = 6

/** How far a level is turned down, in dB, with a soft corner around the threshold. */
export function compressedBy(
  levelDb: number,
  { thresholdDb, ratio }: Pick<Compression, 'thresholdDb' | 'ratio'>,
): number {
  const over = levelDb - thresholdDb
  const slope = 1 - 1 / Math.max(1, ratio)
  if (over <= -SOFT_KNEE / 2) return 0
  if (over >= SOFT_KNEE / 2) return over * slope
  return (slope * (over + SOFT_KNEE / 2) ** 2) / (2 * SOFT_KNEE)
}

/** Brings loud and quiet parts closer together. All channels move as one, so the stereo picture stays put. */
export const compressLevels = (audio: AudioData, options: Compression): AudioData =>
  finish(compressSteps(audio, options))

export function* compressSteps(audio: AudioData, options: Compression): Generator<number, AudioData, void> {
  const { sampleRate, channels } = audio
  const n = channels[0]?.length ?? 0
  const outs = channels.map(() => new Float32Array(n))
  const coefficient = (ms: number) => Math.exp(-1 / Math.max(1, (ms / 1000) * sampleRate))
  const attack = coefficient(options.attack)
  const release = coefficient(options.release)
  const fall = coefficient(10)
  const makeup = options.makeup ? dbToGain(compressedBy(-6, options)) : 1
  let level = 0
  let reduction = 0
  for (let i = 0; i < n; i += 1) {
    if (i % STRIDE === STRIDE - 1) yield i / n
    let peak = 0
    for (const channel of channels) peak = Math.max(peak, Math.abs(channel[i]))
    // Holds the level between the peaks of low notes, which would otherwise be pumped up and down.
    level = peak > level ? peak : level * fall
    const wanted = level > 1e-6 ? compressedBy(20 * Math.log10(level), options) : 0
    const speed = wanted > reduction ? attack : release
    reduction = wanted + (reduction - wanted) * speed
    const gain = makeup * (reduction > 0.001 ? 10 ** (-reduction / 20) : 1)
    for (let c = 0; c < channels.length; c += 1) outs[c][i] = channels[c][i] * gain
  }
  return { sampleRate, channels: outs }
}

/** Turns down only the peaks above the ceiling, a few milliseconds before they arrive, so nothing goes over it. */
export const limitPeaks = (audio: AudioData, ceilingDb: number, boostDb = 0): AudioData =>
  finish(limitSteps(audio, ceilingDb, boostDb))

export function* limitSteps(audio: AudioData, ceilingDb: number, boostDb = 0): Generator<number, AudioData, void> {
  const { sampleRate, channels } = audio
  const n = channels[0]?.length ?? 0
  const ceiling = dbToGain(ceilingDb)
  const boost = dbToGain(boostDb)
  const ahead = Math.max(1, Math.round(sampleRate * 0.005))
  const release = Math.exp(-1 / (sampleRate * 0.08))
  const outs = channels.map(() => new Float32Array(n))
  // Lowest gain needed in the next `ahead` samples, kept as a queue of candidates in rising order.
  const queueAt = new Int32Array(ahead + 1)
  const queueGain = new Float64Array(ahead + 1)
  let head = 0
  let size = 0
  // The last `ahead` gains, averaged for a smooth way down. Their average can never be above what a peak needs.
  const recent = new Float64Array(ahead).fill(1)
  let sum = ahead
  let slot = 0
  let held = 1
  const needed = (i: number) => {
    let peak = 0
    for (const channel of channels) peak = Math.max(peak, Math.abs(channel[i]))
    peak *= boost
    return peak > ceiling ? ceiling / peak : 1
  }
  const enter = (i: number) => {
    const gain = i < n ? needed(i) : 1
    while (size && queueGain[(head + size - 1) % queueGain.length] >= gain) size -= 1
    const at = (head + size) % queueGain.length
    queueAt[at] = i
    queueGain[at] = gain
    size += 1
  }
  for (let i = 0; i < ahead - 1; i += 1) enter(i)
  // The averaging starts `ahead` samples early, so the first peak is met as gently as the rest.
  for (let i = 0; i < n; i += 1) {
    if (i % STRIDE === STRIDE - 1) yield i / n
    enter(i + ahead - 1)
    while (queueAt[head] < i) {
      head = (head + 1) % queueGain.length
      size -= 1
    }
    const lowest = queueGain[head]
    held = lowest < held ? lowest : lowest + (held - lowest) * release
    if (i === 0) {
      recent.fill(held)
      sum = held * ahead
    }
    sum += held - recent[slot]
    recent[slot] = held
    slot = (slot + 1) % ahead
    const gain = (sum / ahead) * boost
    for (let c = 0; c < channels.length; c += 1) {
      const value = channels[c][i] * gain
      // Rounding in the running sum can leave a peak a hair above the ceiling.
      outs[c][i] = value > ceiling ? ceiling : value < -ceiling ? -ceiling : value
    }
  }
  return { sampleRate, channels: outs }
}

/**
 * Brings a recording to a loudness in LUFS, holding the peaks under the ceiling. Limiting lowers the loudness a
 * little, so the boost is corrected until it lands.
 */
export const matchLoudness = (audio: AudioData, target: number, ceilingDb: number): AudioData =>
  finish(matchSteps(audio, target, ceilingDb))

export function* matchSteps(audio: AudioData, target: number, ceilingDb: number): Generator<number, AudioData, void> {
  // Each pass takes half of what is left on the progress line, since nobody knows how many it will need.
  let left = 1
  function* pass<T>(work: Generator<number, T, void>): Generator<number, T, void> {
    const begin = 1 - left
    left /= 2
    for (;;) {
      const { done, value } = work.next()
      if (done) return value
      yield begin + value * left
    }
  }
  const now = yield* pass(loudnessSteps(audio))
  if (!Number.isFinite(now)) return map(audio, (channel) => channel.slice())
  let boost = target - now
  let result = yield* pass(limitSteps(audio, ceilingDb, boost))
  for (let round = 0; round < 3; round += 1) {
    const off = target - (yield* pass(loudnessSteps(result)))
    if (!Number.isFinite(off) || Math.abs(off) < 0.2) break
    // A recording of silence and one bang cannot get there; do not keep pushing it.
    boost = Math.min(boost + off, target - now + 12)
    result = yield* pass(limitSteps(audio, ceilingDb, boost))
  }
  return result
}

/* ------------------------------------------------------------ cover-ups */

export const silenced = (audio: AudioData): AudioData => map(audio, (channel) => new Float32Array(channel.length))

/** A steady tone in place of the sound, as on television. */
export function bleeped(audio: AudioData, hz: number, db: number): AudioData {
  const level = dbToGain(db)
  const step = (2 * Math.PI * hz) / audio.sampleRate
  return map(audio, (channel) => Float32Array.from(channel, (_, i) => Math.sin(i * step) * level))
}
