/**
 * Audio signal processing on plain Float32Array channels.
 *
 * Every operation here is a pure function: it takes channels and returns new
 * ones, so the editor can replay a chain from the untouched source each time
 * and the tests can check the arithmetic directly. Nothing here touches the
 * DOM or Web Audio.
 */

export type AudioData = {
  sampleRate: number
  /** One array per channel, all the same length. */
  channels: Float32Array[]
}

export const SILENCE_DB = -Infinity

export function dbToGain(db: number): number {
  return 10 ** (db / 20)
}

export function gainToDb(gain: number): number {
  return gain > 0 ? 20 * Math.log10(gain) : SILENCE_DB
}

export function frameCount(audio: AudioData): number {
  return audio.channels[0]?.length ?? 0
}

export function durationOf(audio: AudioData): number {
  return audio.sampleRate ? frameCount(audio) / audio.sampleRate : 0
}

function clampIndex(value: number, length: number): number {
  return Math.max(0, Math.min(length, value))
}

function toFrames(seconds: number, audio: AudioData): number {
  return clampIndex(Math.round(seconds * audio.sampleRate), frameCount(audio))
}

function mapChannels(audio: AudioData, fn: (channel: Float32Array, index: number) => Float32Array): AudioData {
  return { sampleRate: audio.sampleRate, channels: audio.channels.map(fn) }
}

/* ---------------------------------------------------------------- levels */

export function peakLevel(audio: AudioData): number {
  let peak = 0
  for (const channel of audio.channels) {
    for (let i = 0; i < channel.length; i += 1) {
      const v = Math.abs(channel[i])
      if (v > peak) peak = v
    }
  }
  return peak
}

/** Root mean square over every sample of every channel. */
export function rmsLevel(audio: AudioData): number {
  let sum = 0
  let count = 0
  for (const channel of audio.channels) {
    for (let i = 0; i < channel.length; i += 1) sum += channel[i] * channel[i]
    count += channel.length
  }
  return count ? Math.sqrt(sum / count) : 0
}

export type Biquad = { b0: number; b1: number; b2: number; a1: number; a2: number }

/**
 * The two ITU-R BS.1770 K-weighting stages, derived for any sample rate
 * (the same closed form libebur128 uses), so 44.1 kHz files are weighted
 * as correctly as 48 kHz ones.
 */
export function kWeightingFilters(sampleRate: number): [Biquad, Biquad] {
  let f0 = 1681.974450955533
  const G = 3.999843853973347
  let Q = 0.7071752369554196
  let K = Math.tan((Math.PI * f0) / sampleRate)
  const Vh = 10 ** (G / 20)
  const Vb = Vh ** 0.4996667741545416
  let a0 = 1 + K / Q + K * K
  const shelf: Biquad = {
    b0: (Vh + (Vb * K) / Q + K * K) / a0,
    b1: (2 * (K * K - Vh)) / a0,
    b2: (Vh - (Vb * K) / Q + K * K) / a0,
    a1: (2 * (K * K - 1)) / a0,
    a2: (1 - K / Q + K * K) / a0,
  }
  f0 = 38.13547087602444
  Q = 0.5003270373238773
  K = Math.tan((Math.PI * f0) / sampleRate)
  a0 = 1 + K / Q + K * K
  const highpass: Biquad = { b0: 1, b1: -2, b2: 1, a1: (2 * (K * K - 1)) / a0, a2: (1 - K / Q + K * K) / a0 }
  return [shelf, highpass]
}

/**
 * Long work is written as a generator that stops now and then with how far along it is, 0 to 1. A worker can take
 * other requests in between, and stop it. This runs one straight through.
 */
export function finish<T>(work: Generator<number, T, void>): T {
  for (;;) {
    const { done, value } = work.next()
    if (done) return value
  }
}

/** Samples handled between two of those stops: a few thousandths of a second of work. */
export const STRIDE = 1 << 18

/**
 * Approximate integrated loudness in LUFS: K-weighting, 400 ms blocks with
 * 75% overlap, then the absolute (-70) and relative (-10 LU) gates of
 * BS.1770. Every channel is weighted 1, so 5.1 surround weighting is not
 * applied and a mono file is measured as a single channel.
 */
export const integratedLoudness = (audio: AudioData): number => finish(loudnessSteps(audio))

export function* loudnessSteps(audio: AudioData): Generator<number, number, void> {
  const n = frameCount(audio)
  if (!n) return SILENCE_DB
  const [shelf, highpass] = kWeightingFilters(audio.sampleRate)
  const step = Math.max(1, Math.round(audio.sampleRate * 0.1))
  // Energy of each 100 ms, so a long recording is measured without a second copy of it.
  const parts = Math.floor(n / step)
  const energy = new Float64Array(Math.max(1, parts))
  for (const [index, channel] of audio.channels.entries()) {
    let [a1, a2, b1, b2, c1, c2] = [0, 0, 0, 0, 0, 0]
    const end = parts ? parts * step : n
    for (let i = 0; i < end; i += 1) {
      if (i % STRIDE === STRIDE - 1) yield (index + i / end) / audio.channels.length
      const x = channel[i]
      const y = shelf.b0 * x + shelf.b1 * a1 + shelf.b2 * a2 - shelf.a1 * b1 - shelf.a2 * b2
      const z = highpass.b0 * y + highpass.b1 * b1 + highpass.b2 * b2 - highpass.a1 * c1 - highpass.a2 * c2
      a2 = a1
      a1 = x
      b2 = b1
      b1 = y
      c2 = c1
      c1 = z
      energy[parts ? (i / step) | 0 : 0] += z * z
    }
  }
  const powers: number[] = []
  // Four parts make one 400 ms block. Something shorter than a block is measured whole.
  if (parts < 4) powers.push(energy.reduce((sum, e) => sum + e, 0) / (parts ? parts * step : n))
  for (let i = 0; i + 4 <= parts; i += 1) {
    powers.push((energy[i] + energy[i + 1] + energy[i + 2] + energy[i + 3]) / (4 * step))
  }
  const loudness = (power: number) => -0.691 + 10 * Math.log10(power)
  const aboveAbsolute = powers.filter((p) => p > 0 && loudness(p) > -70)
  if (!aboveAbsolute.length) return SILENCE_DB
  const mean = (list: number[]) => list.reduce((sum, p) => sum + p, 0) / list.length
  const relative = loudness(mean(aboveAbsolute)) - 10
  const gated = aboveAbsolute.filter((p) => loudness(p) > relative)
  return loudness(mean(gated.length ? gated : aboveAbsolute))
}

export type AudioStats = {
  duration: number
  peakDb: number
  rmsDb: number
  /** Approximate integrated loudness, LUFS. */
  loudness: number
}

export const audioStats = (audio: AudioData): AudioStats => finish(statsSteps(audio))

export function* statsSteps(audio: AudioData): Generator<number, AudioStats, void> {
  const loudness = yield* loudnessSteps(audio)
  return {
    duration: durationOf(audio),
    peakDb: gainToDb(peakLevel(audio)),
    rmsDb: gainToDb(rmsLevel(audio)),
    loudness,
  }
}

/* ------------------------------------------------------------ operations */

/** Keeps only [start, end) seconds. */
export function trimAudio(audio: AudioData, start: number, end: number): AudioData {
  const a = toFrames(Math.min(start, end), audio)
  const b = toFrames(Math.max(start, end), audio)
  return mapChannels(audio, (channel) => channel.slice(a, b))
}

/** Removes [start, end) seconds and closes the gap. */
export function cutAudio(audio: AudioData, start: number, end: number): AudioData {
  const a = toFrames(Math.min(start, end), audio)
  const b = toFrames(Math.max(start, end), audio)
  return mapChannels(audio, (channel) => {
    const out = new Float32Array(channel.length - (b - a))
    out.set(channel.subarray(0, a))
    out.set(channel.subarray(b), a)
    return out
  })
}

export function applyGain(audio: AudioData, db: number): AudioData {
  const gain = dbToGain(db)
  return mapChannels(audio, (channel) => channel.map((v) => v * gain))
}

export type FadeCurve = 'linear' | 'exponential' | 'equal-power'

/** Gain at position t (0 to 1) through a fade-in. A fade-out uses 1 - t. */
export function fadeGain(t: number, curve: FadeCurve): number {
  const x = Math.max(0, Math.min(1, t))
  if (curve === 'linear') return x
  if (curve === 'equal-power') return Math.sin((x * Math.PI) / 2)
  // Exponential: a straight line in decibels from -60 dB up to 0 dB.
  return x === 0 ? 0 : 10 ** (3 * (x - 1))
}

export function applyFades(audio: AudioData, fadeIn: number, fadeOut: number, curve: FadeCurve): AudioData {
  const n = frameCount(audio)
  const inFrames = Math.min(n, Math.max(0, Math.round(fadeIn * audio.sampleRate)))
  const outFrames = Math.min(n, Math.max(0, Math.round(fadeOut * audio.sampleRate)))
  return mapChannels(audio, (channel) => {
    const out = channel.slice()
    for (let i = 0; i < inFrames; i += 1) out[i] *= fadeGain(i / inFrames, curve)
    for (let i = 0; i < outFrames; i += 1) out[n - 1 - i] *= fadeGain(i / outFrames, curve)
    return out
  })
}

/** Scales so the loudest sample sits at `targetDb` dBFS. Silence is returned unchanged. */
export function normalizePeak(audio: AudioData, targetDb: number): AudioData {
  const peak = peakLevel(audio)
  if (peak <= 0) return mapChannels(audio, (channel) => channel.slice())
  const gain = dbToGain(targetDb) / peak
  return mapChannels(audio, (channel) => channel.map((v) => v * gain))
}

export function reverseAudio(audio: AudioData): AudioData {
  return mapChannels(audio, (channel) => channel.slice().reverse())
}

export type SilenceOptions = {
  /** Anything quieter than this, in dBFS, counts as silence. */
  thresholdDb: number
  /** Only gaps at least this long (seconds) are shortened. */
  minSilence: number
  /** Seconds of silence kept at each side of a removed gap. */
  padding: number
}

/** The stretches of frames `removeSilence` takes out. Silence is judged on 10 ms windows across all channels. */
export function silentRanges(audio: AudioData, options: SilenceOptions): [number, number][] {
  const n = frameCount(audio)
  const rate = audio.sampleRate
  const win = Math.max(1, Math.round(rate * 0.01))
  const threshold = dbToGain(options.thresholdDb)
  const windows = Math.ceil(n / win)
  const silent = new Uint8Array(windows)
  for (let w = 0; w < windows; w += 1) {
    let peak = 0
    const end = Math.min(n, (w + 1) * win)
    for (const channel of audio.channels) {
      for (let i = w * win; i < end; i += 1) {
        const v = Math.abs(channel[i])
        if (v > peak) peak = v
      }
    }
    silent[w] = peak < threshold ? 1 : 0
  }
  const minFrames = Math.max(1, Math.round(options.minSilence * rate))
  const pad = Math.max(0, Math.round(options.padding * rate))
  // Ranges of frames to drop.
  const drop: [number, number][] = []
  let w = 0
  while (w < windows) {
    if (!silent[w]) {
      w += 1
      continue
    }
    const runStart = w * win
    while (w < windows && silent[w]) w += 1
    const runEnd = Math.min(n, w * win)
    if (runEnd - runStart >= minFrames) {
      const a = runStart + pad
      const b = runEnd - pad
      if (b > a) drop.push([a, b])
    }
  }
  return drop
}

/**
 * Shortens every silent stretch longer than `minSilence`, keeping `padding`
 * on each side so words do not butt into each other.
 */
export function removeSilence(audio: AudioData, options: SilenceOptions): AudioData {
  return dropRanges(audio, silentRanges(audio, options))
}

export function dropRanges(audio: AudioData, drop: [number, number][]): AudioData {
  const n = frameCount(audio)
  if (!drop.length) return mapChannels(audio, (channel) => channel.slice())
  const removed = drop.reduce((sum, [a, b]) => sum + (b - a), 0)
  return mapChannels(audio, (channel) => {
    const out = new Float32Array(n - removed)
    let read = 0
    let write = 0
    for (const [a, b] of drop) {
      out.set(channel.subarray(read, a), write)
      write += a - read
      read = b
    }
    out.set(channel.subarray(read), write)
    return out
  })
}

export type ChannelMode = 'mono' | 'stereo' | 'swap' | 'left' | 'right'

export function mixToMono(channels: Float32Array[]): Float32Array {
  if (channels.length === 1) return channels[0].slice()
  const n = channels[0]?.length ?? 0
  const out = new Float32Array(n)
  for (const channel of channels) for (let i = 0; i < n; i += 1) out[i] += channel[i]
  const scale = 1 / channels.length
  for (let i = 0; i < n; i += 1) out[i] *= scale
  return out
}

/**
 * Which speakers a surround file has, by its number of channels, in the order files keep them. C is the centre, where
 * films put the voices; W is the bass speaker, which only repeats what the others play.
 */
const SPEAKERS: Record<number, string> = {
  3: 'L R C',
  4: 'L R BL BR',
  5: 'L R C BL BR',
  6: 'L R C W BL BR',
  7: 'L R C W B SL SR',
  8: 'L R C W BL BR SL SR',
}

/** Front, centre, side and back speakers folded into two, turned down so the sum cannot clip. */
export function surroundToStereo(planes: Float32Array[]): Float32Array[] {
  if (planes.length < 3) return [planes[0], planes[1] ?? planes[0]]
  // An unknown layout: every other channel to one side, so that nothing is lost.
  const speakers = SPEAKERS[planes.length]?.split(' ') ?? planes.map((_, i) => (i % 2 ? 'R' : 'L'))
  return ['L', 'R'].map((side) => {
    const sources = speakers.flatMap((name, index) => {
      if (name === side) return [{ index, weight: 1 }]
      const shared = name === 'C' || name === 'B'
      return shared || name.slice(1) === side ? [{ index, weight: Math.SQRT1_2 }] : []
    })
    const total = sources.reduce((sum, { weight }) => sum + weight, 0)
    const out = new Float32Array(planes[0].length)
    for (const { index, weight } of sources) {
      const plane = planes[index]
      for (let i = 0; i < out.length; i += 1) out[i] += (plane[i] * weight) / total
    }
    return out
  })
}

export function remapChannels(audio: AudioData, mode: ChannelMode): AudioData {
  const [left, right = left] = audio.channels
  const rate = audio.sampleRate
  switch (mode) {
    case 'mono':
      return { sampleRate: rate, channels: [mixToMono(audio.channels)] }
    case 'stereo': {
      const mono = audio.channels.length === 1 ? left : mixToMono(audio.channels)
      return { sampleRate: rate, channels: [mono.slice(), mono.slice()] }
    }
    case 'swap':
      return audio.channels.length < 2
        ? mapChannels(audio, (channel) => channel.slice())
        : {
            sampleRate: rate,
            channels: [right.slice(), left.slice(), ...audio.channels.slice(2).map((c) => c.slice())],
          }
    case 'left':
      return { sampleRate: rate, channels: [left.slice()] }
    case 'right':
      return { sampleRate: rate, channels: [right.slice()] }
  }
}

/* ------------------------------------------------------------ resampling */

const ZERO_CROSSINGS = 16
const TABLE_STEPS = 512
let sincTable: Float64Array | null = null

/** A Blackman-windowed sinc, sampled finely once and read by interpolation. */
function windowedSinc(): Float64Array {
  if (sincTable) return sincTable
  const size = ZERO_CROSSINGS * TABLE_STEPS + 2
  const table = new Float64Array(size)
  for (let i = 0; i < size; i += 1) {
    const x = i / TABLE_STEPS
    if (x >= ZERO_CROSSINGS) continue
    const sinc = x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x)
    const p = 0.5 + x / (2 * ZERO_CROSSINGS)
    const window = 0.42 - 0.5 * Math.cos(2 * Math.PI * p) + 0.08 * Math.cos(4 * Math.PI * p)
    table[i] = sinc * window
  }
  sincTable = table
  return table
}

/**
 * Band-limited resampling by `ratio` (output rate / input rate). When the
 * ratio is below 1 the kernel widens into a low-pass so nothing aliases.
 * `outLength` defaults to the input length times the ratio.
 */
export function resampleChannel(input: Float32Array, ratio: number, outLength?: number): Float32Array {
  const length = outLength ?? Math.round(input.length * ratio)
  const out = new Float32Array(Math.max(0, length))
  if (!input.length || !length) return out
  if (Math.abs(ratio - 1) < 1e-12) {
    out.set(input.subarray(0, Math.min(input.length, length)))
    return out
  }
  const table = windowedSinc()
  const cutoff = Math.min(1, ratio)
  const step = 1 / ratio
  const half = ZERO_CROSSINGS / cutoff
  const last = input.length - 1
  for (let o = 0; o < out.length; o += 1) {
    const center = o * step
    const from = Math.max(0, Math.ceil(center - half))
    const to = Math.min(last, Math.floor(center + half))
    let sum = 0
    for (let i = from; i <= to; i += 1) {
      const pos = Math.abs(i - center) * cutoff * TABLE_STEPS
      const k = pos | 0
      if (k >= ZERO_CROSSINGS * TABLE_STEPS) continue
      const frac = pos - k
      sum += input[i] * (table[k] + (table[k + 1] - table[k]) * frac)
    }
    out[o] = sum * cutoff
  }
  return out
}

/** Converts to a new sample rate. Pitch and duration stay the same. */
export function resampleAudio(audio: AudioData, sampleRate: number): AudioData {
  if (sampleRate === audio.sampleRate) return mapChannels(audio, (channel) => channel.slice())
  const ratio = sampleRate / audio.sampleRate
  const length = Math.round(frameCount(audio) * ratio)
  return { sampleRate, channels: audio.channels.map((channel) => resampleChannel(channel, ratio, length)) }
}

/** Plays faster (factor > 1) or slower, like a tape: the pitch follows. */
export function changeSpeed(audio: AudioData, factor: number): AudioData {
  if (!(factor > 0)) throw new Error('Speed must be above zero.')
  const length = Math.round(frameCount(audio) / factor)
  return mapChannels(audio, (channel) => resampleChannel(channel, 1 / factor, length))
}

/* ----------------------------------------------------------------- WSOLA */

/** Periodic Hann window: overlapping by half, copies sum to exactly 1. */
export function hannWindow(size: number, periodic = true): Float32Array {
  const out = new Float32Array(size)
  const denom = periodic ? size : size - 1
  for (let i = 0; i < size; i += 1) out[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / denom)
  return out
}

function correlate(signal: Float32Array, a: number, b: number, length: number, stride: number): number {
  let sum = 0
  const n = signal.length
  for (let i = 0; i < length; i += stride) {
    const x = a + i
    const y = b + i
    if (x < 0 || y < 0 || x >= n || y >= n) continue
    sum += signal[x] * signal[y]
  }
  return sum
}

/**
 * Changes tempo while keeping pitch, by waveform-similarity overlap-add.
 *
 * Output frames are laid down every `hop` samples. Each one is read from
 * near its nominal input position (`hop * tempo` apart), nudged within a
 * ±12 ms tolerance to the offset whose waveform best continues the frame
 * before it, so the overlaps add in phase instead of smearing. The offset is
 * found on a decimated mono mix, refined at full rate, and applied to every
 * channel so the stereo image holds.
 */
export function wsolaStretch(channels: Float32Array[], tempo: number, sampleRate: number): Float32Array[] {
  return finish(wsolaSteps(channels, tempo, sampleRate))
}

/** The same work in small steps, each giving how far along it is, so a worker can stop it or answer in between. */
export function* wsolaSteps(
  channels: Float32Array[],
  tempo: number,
  sampleRate: number,
): Generator<number, Float32Array[], void> {
  if (!(tempo > 0)) throw new Error('Tempo must be above zero.')
  const n = channels[0]?.length ?? 0
  if (Math.abs(tempo - 1) < 1e-9 || n === 0) return channels.map((c) => c.slice())
  const frame = Math.max(128, 2 ** Math.round(Math.log2(sampleRate * 0.04)))
  const hop = frame / 2
  const tolerance = Math.max(8, Math.round(sampleRate * 0.012))
  const outLength = Math.round(n / tempo)
  const window = hannWindow(frame)
  const mono = mixToMono(channels)
  const decim = sampleRate >= 32000 ? 4 : sampleRate >= 16000 ? 2 : 1
  let coarse = mono
  if (decim > 1) {
    coarse = new Float32Array(Math.ceil(n / decim))
    for (let i = 0; i < n; i += 1) coarse[(i / decim) | 0] += mono[i] / decim
  }
  const outs = channels.map(() => new Float32Array(outLength + frame))
  const norm = new Float32Array(outLength + frame)
  let previous = 0
  for (let k = 0; k * hop < outLength; k += 1) {
    const outPos = k * hop
    if (k % 64 === 63) yield outPos / outLength
    const nominal = Math.round(k * hop * tempo)
    let pos = nominal
    if (k > 0) {
      const target = previous + hop
      // Coarse search on the decimated mix.
      const lo = Math.max(0, nominal - tolerance)
      const hi = Math.min(n - 1, nominal + tolerance)
      let best = nominal
      let bestScore = -Infinity
      const span = Math.ceil(hop / decim)
      for (let p = Math.floor(lo / decim); p <= Math.floor(hi / decim); p += 1) {
        const score = correlate(coarse, p, Math.round(target / decim), span, 1)
        if (score > bestScore) {
          bestScore = score
          best = p * decim
        }
      }
      // Refine at full rate around the coarse winner.
      bestScore = -Infinity
      const refineFrom = Math.max(lo, best - decim)
      const refineTo = Math.min(hi, best + decim)
      pos = best
      for (let p = refineFrom; p <= refineTo; p += 1) {
        const score = correlate(mono, p, target, hop, 1)
        if (score > bestScore) {
          bestScore = score
          pos = p
        }
      }
      // A silent stretch has no preference; stay on the nominal grid.
      if (bestScore <= 0) pos = Math.max(0, Math.min(n - 1, nominal))
    }
    for (let c = 0; c < channels.length; c += 1) {
      const src = channels[c]
      const dst = outs[c]
      for (let i = 0; i < frame; i += 1) {
        const at = pos + i
        if (at >= n) break
        dst[outPos + i] += src[at] * window[i]
      }
    }
    for (let i = 0; i < frame; i += 1) norm[outPos + i] += window[i]
    previous = pos
  }
  return outs.map((out) => {
    const result = new Float32Array(outLength)
    for (let i = 0; i < outLength; i += 1) result[i] = norm[i] > 1e-3 ? out[i] / norm[i] : out[i]
    return result
  })
}

/** Faster (factor > 1) or slower without changing pitch. */
export function changeTempo(audio: AudioData, factor: number): AudioData {
  return { sampleRate: audio.sampleRate, channels: wsolaStretch(audio.channels, factor, audio.sampleRate) }
}

/** Moves the pitch by semitones and keeps the length: stretch, then resample back. */
export function pitchShift(audio: AudioData, semitones: number): AudioData {
  if (!semitones) return mapChannels(audio, (channel) => channel.slice())
  const ratio = 2 ** (semitones / 12)
  const n = frameCount(audio)
  const stretched = wsolaStretch(audio.channels, 1 / ratio, audio.sampleRate)
  return {
    sampleRate: audio.sampleRate,
    channels: stretched.map((channel) => resampleChannel(channel, 1 / ratio, n)),
  }
}

/* ----------------------------------------------------------------- chain */

export type AudioOp =
  | { kind: 'trim'; start: number; end: number }
  | { kind: 'cut'; start: number; end: number }
  | { kind: 'gain'; db: number }
  | { kind: 'fade'; fadeIn: number; fadeOut: number; curve: FadeCurve }
  | { kind: 'normalize'; peakDb: number }
  | { kind: 'reverse' }
  | ({ kind: 'silence' } & SilenceOptions)
  | { kind: 'channels'; mode: ChannelMode }
  | { kind: 'speed'; factor: number }
  | { kind: 'tempo'; factor: number }
  | { kind: 'pitch'; semitones: number }
  | { kind: 'resample'; rate: number }

export type AudioOpKind = AudioOp['kind']

export const OP_LABELS: Record<AudioOpKind, string> = {
  trim: 'Trim to range',
  cut: 'Cut out range',
  gain: 'Gain',
  fade: 'Fade in and out',
  normalize: 'Normalize peak',
  reverse: 'Reverse',
  silence: 'Remove silence',
  channels: 'Channels',
  speed: 'Speed (pitch follows)',
  tempo: 'Tempo (keep pitch)',
  pitch: 'Pitch shift (keep length)',
  resample: 'Resample',
}

export function applyOp(audio: AudioData, op: AudioOp): AudioData {
  switch (op.kind) {
    case 'trim':
      return trimAudio(audio, op.start, op.end)
    case 'cut':
      return cutAudio(audio, op.start, op.end)
    case 'gain':
      return applyGain(audio, op.db)
    case 'fade':
      return applyFades(audio, op.fadeIn, op.fadeOut, op.curve)
    case 'normalize':
      return normalizePeak(audio, op.peakDb)
    case 'reverse':
      return reverseAudio(audio)
    case 'silence':
      return removeSilence(audio, op)
    case 'channels':
      return remapChannels(audio, op.mode)
    case 'speed':
      return changeSpeed(audio, op.factor)
    case 'tempo':
      return changeTempo(audio, op.factor)
    case 'pitch':
      return pitchShift(audio, op.semitones)
    case 'resample':
      return resampleAudio(audio, op.rate)
  }
}

export function applyChain(audio: AudioData, ops: AudioOp[]): AudioData {
  return ops.reduce(applyOp, audio)
}

/* ------------------------------------------------------------------ join */

export type JoinOptions = {
  mode: 'gap' | 'crossfade'
  /** Gap or crossfade length in seconds. */
  seconds: number
  sampleRate: number
  channelCount: 1 | 2
  /** Peak each clip to this dBFS first; null leaves levels alone. */
  normalizeDb: number | null
  /** Makes all clips sound equally loud first. */
  level?: boolean
  /** Each clip's own volume, 1 for as it is. Applied last, so it still counts between levelled clips. */
  volumes?: number[]
  fadeIn: number
  fadeOut: number
}

/** Matches a clip to a rate and channel count. */
export function conformAudio(audio: AudioData, sampleRate: number, channelCount: 1 | 2): AudioData {
  let next = resampleAudio(audio, sampleRate)
  if (channelCount === 1 && next.channels.length !== 1) next = remapChannels(next, 'mono')
  else if (channelCount === 2 && next.channels.length > 2)
    next = { sampleRate: next.sampleRate, channels: surroundToStereo(next.channels) }
  else if (channelCount === 2 && next.channels.length !== 2) next = remapChannels(next, 'stereo')
  return next
}

/** Frame count of a join, before it is built. Crossfades never exceed the shorter neighbour. */
export function joinedFrames(lengths: number[], mode: JoinOptions['mode'], seamFrames: number): number {
  if (!lengths.length) return 0
  let total = lengths[0]
  for (let i = 1; i < lengths.length; i += 1) {
    if (mode === 'gap') total += seamFrames + lengths[i]
    else total += lengths[i] - Math.min(seamFrames, lengths[i - 1], lengths[i])
  }
  return total
}

/** Joins clips (already conformed) end to end with a silent gap or an equal-power crossfade. */
export function joinConformed(clips: AudioData[], options: JoinOptions): AudioData {
  const rate = options.sampleRate
  const count = options.channelCount
  const seam = Math.max(0, Math.round(options.seconds * rate))
  const lengths = clips.map(frameCount)
  const total = joinedFrames(lengths, options.mode, seam)
  const out = Array.from({ length: count }, () => new Float32Array(total))
  let cursor = 0
  clips.forEach((clip, index) => {
    const n = lengths[index]
    let fade = 0
    if (index > 0) {
      if (options.mode === 'gap') cursor += seam
      else {
        fade = Math.min(seam, lengths[index - 1], n)
        cursor -= fade
      }
    }
    for (let c = 0; c < count; c += 1) {
      const src = clip.channels[c]
      const dst = out[c]
      for (let i = 0; i < n; i += 1) {
        if (i < fade) {
          const t = (i + 0.5) / fade
          dst[cursor + i] = dst[cursor + i] * Math.cos((t * Math.PI) / 2) + src[i] * Math.sin((t * Math.PI) / 2)
        } else dst[cursor + i] = src[i]
      }
    }
    cursor += n
  })
  const joined: AudioData = { sampleRate: rate, channels: out }
  return options.fadeIn > 0 || options.fadeOut > 0
    ? applyFades(joined, options.fadeIn, options.fadeOut, 'equal-power')
    : joined
}

export function joinClips(clips: AudioData[], options: JoinOptions): AudioData {
  const ready = clips.map((clip) => {
    const conformed = conformAudio(clip, options.sampleRate, options.channelCount)
    return options.normalizeDb === null ? conformed : normalizePeak(conformed, options.normalizeDb)
  })
  return joinConformed(ready, options)
}

/* ------------------------------------------------------------- waveform */

export type Peaks = { min: Float32Array; max: Float32Array; rms: Float32Array }

/** Min, max and RMS per column across all channels, for drawing. */
export function waveformPeaks(channels: Float32Array[], columns: number, from = 0, to?: number): Peaks {
  const n = channels[0]?.length ?? 0
  const end = Math.max(from, Math.min(n, to ?? n))
  const cols = Math.max(1, Math.floor(columns))
  const min = new Float32Array(cols)
  const max = new Float32Array(cols)
  const rms = new Float32Array(cols)
  const span = end - from
  for (let x = 0; x < cols; x += 1) {
    const a = from + Math.floor((x * span) / cols)
    const b = Math.max(a + 1, from + Math.floor(((x + 1) * span) / cols))
    let lo = 0
    let hi = 0
    let sum = 0
    let count = 0
    for (const channel of channels) {
      for (let i = a; i < b && i < end; i += 1) {
        const v = channel[i]
        if (v < lo) lo = v
        if (v > hi) hi = v
        sum += v * v
        count += 1
      }
    }
    min[x] = lo
    max[x] = hi
    rms[x] = count ? Math.sqrt(sum / count) : 0
  }
  return { min, max, rms }
}

/* ------------------------------------------------------------------ FFT */

const twiddleCache = new Map<number, { cos: Float64Array; sin: Float64Array; rev: Uint32Array }>()

function fftTables(size: number) {
  let tables = twiddleCache.get(size)
  if (tables) return tables
  const half = size / 2
  const cos = new Float64Array(half)
  const sin = new Float64Array(half)
  for (let i = 0; i < half; i += 1) {
    cos[i] = Math.cos((2 * Math.PI * i) / size)
    sin[i] = -Math.sin((2 * Math.PI * i) / size)
  }
  const bits = Math.log2(size)
  const rev = new Uint32Array(size)
  for (let i = 0; i < size; i += 1) {
    let r = 0
    for (let b = 0; b < bits; b += 1) r |= ((i >> b) & 1) << (bits - 1 - b)
    rev[i] = r
  }
  tables = { cos, sin, rev }
  twiddleCache.set(size, tables)
  return tables
}

export function isPowerOfTwo(n: number): boolean {
  return n >= 1 && Number.isInteger(n) && (n & (n - 1)) === 0
}

/** In-place iterative radix-2 FFT (forward, unscaled). Length must be a power of two. */
export function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length
  if (!isPowerOfTwo(n) || im.length !== n) throw new Error('FFT size must be a power of two.')
  const { cos, sin, rev } = fftTables(n)
  for (let i = 0; i < n; i += 1) {
    const j = rev[i]
    if (j > i) {
      let t = re[i]
      re[i] = re[j]
      re[j] = t
      t = im[i]
      im[i] = im[j]
      im[j] = t
    }
  }
  for (let size = 2; size <= n; size *= 2) {
    const half = size / 2
    const stride = n / size
    for (let start = 0; start < n; start += size) {
      for (let k = 0; k < half; k += 1) {
        const wr = cos[k * stride]
        const wi = sin[k * stride]
        const a = start + k
        const b = a + half
        const tr = re[b] * wr - im[b] * wi
        const ti = re[b] * wi + im[b] * wr
        re[b] = re[a] - tr
        im[b] = im[a] - ti
        re[a] += tr
        im[a] += ti
      }
    }
  }
}

/**
 * Magnitudes of bins 0..size/2 for one windowed frame starting at `start`
 * (samples past either end read as zero), scaled so a full-scale sine reads
 * about 1.0 at its bin.
 */
export function frameSpectrum(
  signal: Float32Array,
  start: number,
  window: Float32Array,
  scratch?: { re: Float64Array; im: Float64Array },
): Float32Array {
  const size = window.length
  const re = scratch?.re ?? new Float64Array(size)
  const im = scratch?.im ?? new Float64Array(size)
  let windowSum = 0
  for (let i = 0; i < size; i += 1) {
    const at = start + i
    re[i] = at >= 0 && at < signal.length ? signal[at] * window[i] : 0
    im[i] = 0
    windowSum += window[i]
  }
  fft(re, im)
  const bins = size / 2 + 1
  const out = new Float32Array(bins)
  const scale = 2 / windowSum
  for (let k = 0; k < bins; k += 1) out[k] = Math.hypot(re[k], im[k]) * scale
  return out
}

/** Parabolic interpolation of a peak at index k, as a fractional index. */
export function refinePeak(values: ArrayLike<number>, k: number): number {
  if (k <= 0 || k >= values.length - 1) return k
  const a = values[k - 1]
  const b = values[k]
  const c = values[k + 1]
  const denom = a - 2 * b + c
  return denom === 0 ? k : k + (0.5 * (a - c)) / denom
}

/** Strongest frequency in an averaged magnitude spectrum, in Hz (DC is skipped). */
export function dominantFrequency(spectrum: Float32Array, sampleRate: number, fftSize: number): number {
  let best = 1
  for (let k = 2; k < spectrum.length; k += 1) if (spectrum[k] > spectrum[best]) best = k
  if (spectrum[best] <= 0) return 0
  return (refinePeak(spectrum, best) * sampleRate) / fftSize
}

/* ---------------------------------------------------------------- pitch */

export type PitchOptions = { minFreq: number; maxFreq: number; threshold: number }

export const DEFAULT_PITCH: PitchOptions = { minFreq: 50, maxFreq: 2000, threshold: 0.15 }

/**
 * YIN fundamental-frequency estimate for one frame. The frame must hold at
 * least sampleRate / minFreq * 2 samples. Returns null for unvoiced or
 * near-silent frames.
 */
export function yinPitch(
  frame: Float32Array,
  sampleRate: number,
  options: PitchOptions = DEFAULT_PITCH,
): { freq: number; clarity: number } | null {
  const tauMin = Math.max(2, Math.floor(sampleRate / options.maxFreq))
  const tauMax = Math.min(Math.floor(frame.length / 2), Math.ceil(sampleRate / options.minFreq))
  if (tauMax <= tauMin + 1) return null
  const width = frame.length - tauMax
  let energy = 0
  for (let i = 0; i < width; i += 1) energy += frame[i] * frame[i]
  if (energy / width < 1e-7) return null
  const d = new Float64Array(tauMax + 1)
  for (let tau = 1; tau <= tauMax; tau += 1) {
    let sum = 0
    for (let i = 0; i < width; i += 1) {
      const diff = frame[i] - frame[i + tau]
      sum += diff * diff
    }
    d[tau] = sum
  }
  // Cumulative mean normalised difference.
  const cmnd = new Float64Array(tauMax + 1)
  cmnd[0] = 1
  let running = 0
  for (let tau = 1; tau <= tauMax; tau += 1) {
    running += d[tau]
    cmnd[tau] = running > 0 ? (d[tau] * tau) / running : 1
  }
  let tau = -1
  for (let t = tauMin; t <= tauMax; t += 1) {
    if (cmnd[t] < options.threshold) {
      while (t + 1 <= tauMax && cmnd[t + 1] < cmnd[t]) t += 1
      tau = t
      break
    }
  }
  if (tau < 0) return null
  const refined = refinePeak(
    Array.from({ length: 3 }, (_, i) => -cmnd[Math.min(tauMax, Math.max(0, tau - 1 + i))]),
    1,
  )
  const exact = tau - 1 + refined
  return { freq: sampleRate / exact, clarity: 1 - cmnd[tau] }
}

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']

export type NoteInfo = { name: string; octave: number; midi: number; cents: number; label: string }

/** Nearest equal-tempered note and how many cents off it is. */
export function frequencyToNote(freq: number, a4 = 440): NoteInfo | null {
  if (!(freq > 0) || !(a4 > 0)) return null
  const exact = 69 + 12 * Math.log2(freq / a4)
  const midi = Math.round(exact)
  const cents = Math.round((exact - midi) * 100)
  const name = NOTE_NAMES[((midi % 12) + 12) % 12]
  const octave = Math.floor(midi / 12) - 1
  return { name, octave, midi, cents, label: `${name}${octave}` }
}

export function noteFrequency(midi: number, a4 = 440): number {
  return a4 * 2 ** ((midi - 69) / 12)
}

/* --------------------------------------------------------- axes, scales */

/** About `count` round tick values from min to max (steps of 1, 2 or 5 × 10^n). */
export function niceTicks(min: number, max: number, count = 6): number[] {
  if (!(max > min)) return [min]
  const raw = (max - min) / Math.max(1, count)
  const mag = 10 ** Math.floor(Math.log10(raw))
  const norm = raw / mag
  const step = (norm < 1.5 ? 1 : norm < 3.5 ? 2 : norm < 7.5 ? 5 : 10) * mag
  const ticks: number[] = []
  for (let v = Math.ceil(min / step) * step; v <= max + step * 1e-9; v += step) {
    ticks.push(Number(v.toPrecision(12)))
  }
  return ticks
}

/** 1-2-5 ticks for a log frequency axis. */
export function logTicks(min: number, max: number): number[] {
  const ticks: number[] = []
  for (let decade = 10 ** Math.floor(Math.log10(Math.max(1e-9, min))); decade <= max; decade *= 10) {
    for (const m of [1, 2, 5]) {
      const v = m * decade
      if (v >= min && v <= max) ticks.push(Number(v.toPrecision(12)))
    }
  }
  return ticks
}

export function formatHz(freq: number): string {
  if (freq >= 1000) {
    const k = freq / 1000
    return `${Number.isInteger(k) ? k : k.toFixed(1)}k`
  }
  return `${Math.round(freq)}`
}

export type FreqScale = 'linear' | 'log'

/** Lowest frequency drawn on a log axis: one bin up, but not below 20 Hz. */
export function logFloor(sampleRate: number, fftSize: number): number {
  return Math.max(20, sampleRate / fftSize)
}

/** Fraction from the bottom (0) to the top (1) of the axis for a frequency. */
export function freqToFraction(freq: number, scale: FreqScale, minFreq: number, maxFreq: number): number {
  if (scale === 'linear') return freq / maxFreq
  return Math.log(freq / minFreq) / Math.log(maxFreq / minFreq)
}

export function fractionToFreq(fraction: number, scale: FreqScale, minFreq: number, maxFreq: number): number {
  if (scale === 'linear') return fraction * maxFreq
  return minFreq * (maxFreq / minFreq) ** fraction
}

export type SpectrogramPaint = {
  height: number
  scale: FreqScale
  /** Values at or below this read as the bottom of the colormap. */
  floorDb: number
  /** Values at or above this read as the top. */
  ceilingDb: number
  /** 256 × RGB lookup table. */
  lut: Uint8Array | Uint8ClampedArray
}

/**
 * Paints a column-major matrix of dB values (columns × bins) into RGBA rows,
 * top row = highest frequency. Each pixel row takes the loudest bin it covers.
 */
export function paintSpectrogram(
  data: Float32Array,
  columns: number,
  bins: number,
  sampleRate: number,
  fftSize: number,
  paint: SpectrogramPaint,
): Uint8ClampedArray {
  const { height, scale, floorDb, ceilingDb, lut } = paint
  const nyquist = sampleRate / 2
  const minFreq = logFloor(sampleRate, fftSize)
  const binHz = sampleRate / fftSize
  const rowFrom = new Int32Array(height)
  const rowTo = new Int32Array(height)
  for (let y = 0; y < height; y += 1) {
    const top = fractionToFreq(1 - y / height, scale, minFreq, nyquist)
    const bottom = fractionToFreq(1 - (y + 1) / height, scale, minFreq, nyquist)
    const a = Math.max(0, Math.min(bins - 1, Math.round(bottom / binHz)))
    const b = Math.max(a, Math.min(bins - 1, Math.round(top / binHz)))
    rowFrom[y] = a
    rowTo[y] = b
  }
  const range = Math.max(1e-6, ceilingDb - floorDb)
  const pixels = new Uint8ClampedArray(columns * height * 4)
  for (let x = 0; x < columns; x += 1) {
    const base = x * bins
    for (let y = 0; y < height; y += 1) {
      let db = -Infinity
      for (let k = rowFrom[y]; k <= rowTo[y]; k += 1) if (data[base + k] > db) db = data[base + k]
      const t = Math.max(0, Math.min(1, (db - floorDb) / range))
      const c = Math.round(t * 255) * 3
      const p = (y * columns + x) * 4
      pixels[p] = lut[c]
      pixels[p + 1] = lut[c + 1]
      pixels[p + 2] = lut[c + 2]
      pixels[p + 3] = 255
    }
  }
  return pixels
}
