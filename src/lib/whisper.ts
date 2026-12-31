/**
 * Whisper speech recognition, apart from running the network itself.
 *
 * The steps follow OpenAI's reference code (MIT): sound becomes a mel spectrogram in 30 second windows, the decoder
 * writes tokens under the timestamp rules, and the next window starts where the last finished sentence ended.
 * The network is passed in as a `WhisperNet`, so everything here runs in tests without a model.
 */

export const WHISPER_RATE = 16000
export const WINDOW_SECONDS = 30
export const MEL_BINS = 80
export const MEL_FRAMES = 3000

const FFT_SIZE = 400
const HOP = 160
const WINDOW_SAMPLES = WHISPER_RATE * WINDOW_SECONDS

/* -------------------------------------------------------------- features */

/** The Slaney mel scale: straight up to 1 kHz, logarithmic above. */
function hzToMel(hz: number): number {
  return hz < 1000 ? hz / (200 / 3) : 15 + Math.log(hz / 1000) / (Math.log(6.4) / 27)
}

function melToHz(mel: number): number {
  return mel < 15 ? mel * (200 / 3) : 1000 * Math.exp((mel - 15) * (Math.log(6.4) / 27))
}

type MelBand = { from: number; weights: Float64Array }

let bands: MelBand[] | null = null

function melBands(): MelBand[] {
  if (bands) return bands
  const top = hzToMel(WHISPER_RATE / 2)
  const edges = Array.from({ length: MEL_BINS + 2 }, (_, i) => melToHz((top * i) / (MEL_BINS + 1)))
  const bins = FFT_SIZE / 2 + 1
  bands = Array.from({ length: MEL_BINS }, (_, m) => {
    const [low, mid, high] = [edges[m], edges[m + 1], edges[m + 2]]
    const scale = 2 / (high - low)
    const all = Array.from({ length: bins }, (_, k) => {
      const hz = (k * WHISPER_RATE) / FFT_SIZE
      return Math.max(0, Math.min((hz - low) / (mid - low), (high - hz) / (high - mid))) * scale
    })
    const from = Math.max(
      0,
      all.findIndex((w) => w > 0),
    )
    const to = all.reduce((last, w, k) => (w > 0 ? k + 1 : last), from)
    return { from, weights: Float64Array.from(all.slice(from, to)) }
  })
  return bands
}

const LEAF = 25
const TURNS = FFT_SIZE
const COS = Float64Array.from({ length: TURNS }, (_, i) => Math.cos((2 * Math.PI * i) / TURNS))
const SIN = Float64Array.from({ length: TURNS }, (_, i) => -Math.sin((2 * Math.PI * i) / TURNS))

/** A 400-point transform of a real signal: halves down to 25 points, which are done directly. */
function transform(
  input: Float64Array,
  at: number,
  stride: number,
  size: number,
  re: Float64Array,
  im: Float64Array,
  out: number,
): void {
  if (size === LEAF) {
    const step = TURNS / LEAF
    for (let k = 0; k < LEAF; k += 1) {
      let sumRe = 0
      let sumIm = 0
      for (let n = 0; n < LEAF; n += 1) {
        const value = input[at + n * stride]
        const turn = ((k * n) % LEAF) * step
        sumRe += value * COS[turn]
        sumIm += value * SIN[turn]
      }
      re[out + k] = sumRe
      im[out + k] = sumIm
    }
    return
  }
  const half = size / 2
  transform(input, at, stride * 2, half, re, im, out)
  transform(input, at + stride, stride * 2, half, re, im, out + half)
  const step = TURNS / size
  for (let k = 0; k < half; k += 1) {
    const c = COS[k * step]
    const s = SIN[k * step]
    const oddRe = re[out + half + k] * c - im[out + half + k] * s
    const oddIm = re[out + half + k] * s + im[out + half + k] * c
    re[out + half + k] = re[out + k] - oddRe
    im[out + half + k] = im[out + k] - oddIm
    re[out + k] += oddRe
    im[out + k] += oddIm
  }
}

/**
 * The log-mel picture of 30 seconds of 16 kHz sound from sample `from`, as 80 rows of 3000. Shorter sound is padded
 * with silence.
 */
export function logMel(samples: Float32Array, from = 0): Float32Array {
  const pad = FFT_SIZE / 2
  const padded = new Float64Array(WINDOW_SAMPLES + pad * 2)
  const piece = samples.subarray(from, from + WINDOW_SAMPLES)
  for (let i = 0; i < piece.length; i += 1) padded[pad + i] = piece[i]
  // Reflected edges, as the model saw in training.
  for (let i = 0; i < pad; i += 1) {
    padded[pad - 1 - i] = padded[pad + 1 + i]
    padded[pad + WINDOW_SAMPLES + i] = padded[pad + WINDOW_SAMPLES - 2 - i]
  }
  const window = Float64Array.from({ length: FFT_SIZE }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / FFT_SIZE))
  const frame = new Float64Array(FFT_SIZE)
  const re = new Float64Array(FFT_SIZE)
  const im = new Float64Array(FFT_SIZE)
  const power = new Float64Array(FFT_SIZE / 2 + 1)
  const mel = melBands()
  const out = new Float32Array(MEL_BINS * MEL_FRAMES)
  let loudest = -Infinity
  for (let t = 0; t < MEL_FRAMES; t += 1) {
    for (let i = 0; i < FFT_SIZE; i += 1) frame[i] = padded[t * HOP + i] * window[i]
    transform(frame, 0, 1, FFT_SIZE, re, im, 0)
    for (let k = 0; k < power.length; k += 1) power[k] = re[k] * re[k] + im[k] * im[k]
    for (let m = 0; m < MEL_BINS; m += 1) {
      const { from: first, weights } = mel[m]
      let sum = 0
      for (let k = 0; k < weights.length; k += 1) sum += power[first + k] * weights[k]
      const value = Math.log10(Math.max(1e-10, sum))
      out[m * MEL_FRAMES + t] = value
      if (value > loudest) loudest = value
    }
  }
  for (let i = 0; i < out.length; i += 1) out[i] = (Math.max(out[i], loudest - 8) + 4) / 4
  return out
}

/* ---------------------------------------------------------------- tokens */

/** Language codes in the order of their tokens. */
export const WHISPER_LANGUAGES =
  'en zh de es ru ko fr ja pt tr pl ca nl ar sv it id hi fi vi he uk el ms cs ro da hu ta no th ur hr bg lt la mi ml cy sk te fa lv bn sr az sl kn et mk br eu is hy ne mn bs kk sq sw gl mr pa si km sn yo so af oc ka be tg sd gu am yi lo uz fo ht ps tk nn mt sa lb my bo tl mg as tt haw ln ha ba jw su'.split(
    ' ',
  )

export const TOKENS = {
  end: 50257,
  start: 50258,
  firstLanguage: 50259,
  translate: 50358,
  transcribe: 50359,
  noSpeech: 50362,
  noTimestamps: 50363,
  /** 0.00 seconds; each token after it is 0.02 seconds later. */
  firstTime: 50364,
} as const

const TIME_STEP = 0.02

/** Brackets, music signs and other marks that are not speech, from the model's own settings. */
// prettier-ignore
const SUPPRESSED = [1, 2, 7, 8, 9, 10, 14, 25, 26, 27, 28, 29, 31, 58, 59, 60, 61, 62, 63, 90, 91, 92, 93, 359, 503, 522, 542, 873, 893, 902, 918, 922, 931, 1350, 1853, 1982, 2460, 2627, 3246, 3253, 3268, 3536, 3846, 3961, 4183, 4667, 6585, 6647, 7273, 9061, 9383, 10428, 10929, 11938, 12033, 12331, 12562, 13793, 14157, 14635, 15265, 15618, 16553, 16604, 18362, 18956, 20075, 21675, 22520, 26130, 26161, 26435, 28279, 29464, 31650, 32302, 32470, 36865, 42863, 47425, 49870, 50254, 50258, 50358, 50359, 50360, 50361, 50362]
const NOT_FIRST = [220, TOKENS.end]

/** GPT-2's table: every byte has a printable character standing for it in the vocabulary. */
function byteTable(): Map<string, number> {
  const table = new Map<string, number>()
  let extra = 256
  for (let byte = 0; byte < 256; byte += 1) {
    const printable = (byte >= 33 && byte <= 126) || (byte >= 161 && byte <= 172) || byte >= 174
    table.set(String.fromCodePoint(printable ? byte : extra), byte)
    if (!printable) extra += 1
  }
  return table
}

/** Turns token numbers back into text. `vocabulary` is the model's vocab.json. */
export function tokenDecoder(vocabulary: Record<string, number>): (tokens: number[]) => string {
  const words: string[] = []
  for (const [word, id] of Object.entries(vocabulary)) words[id] = word
  const bytesOf = byteTable()
  return (tokens) => {
    const bytes: number[] = []
    for (const token of tokens) {
      if (token >= TOKENS.end) continue
      for (const ch of words[token] ?? '') bytes.push(bytesOf.get(ch) ?? 32)
    }
    return new TextDecoder().decode(Uint8Array.from(bytes)).replaceAll('\ufffd', '')
  }
}

const DEVANAGARI = ['hi', 'mr', 'ne', 'sa']

/**
 * Tokens to rule out for a language. Hindi and Urdu sound alike, and the small models often write Hindi in Urdu
 * letters; without those letters they write the same words in Devanagari.
 */
export function wrongScript(vocabulary: Record<string, number>, language: string): number[] {
  if (!DEVANAGARI.includes(language)) return []
  const bytesOf = byteTable()
  // In UTF-8 every Arabic letter starts with one of these four bytes, and nothing else does.
  const arabic = (ch: string) => {
    const byte = bytesOf.get(ch) ?? 0
    return byte >= 0xd8 && byte <= 0xdb
  }
  return Object.entries(vocabulary).flatMap(([word, id]) => ([...word].some(arabic) ? [id] : []))
}

/* -------------------------------------------------------------- decoding */

export type WhisperNet = {
  /** Looks at one 30 second window. Must be called before `next`. */
  listen(mel: Float32Array): Promise<void>
  /**
   * Feeds tokens and returns the scores for what follows each of them, one row of `vocabulary` values per token.
   * `fresh` starts a new text for the same window.
   */
  next(tokens: number[], fresh: boolean): Promise<Float32Array>
}

export type Segment = { start: number; end: number; text: string }

export type TranscribeOptions = {
  /** A code from WHISPER_LANGUAGES, or null to work it out from the sound. */
  language: string | null
  translate: boolean
}

export type TranscribeUpdate = {
  /** Everything heard so far. */
  segments: Segment[]
  language: string
  /** Seconds of sound finished. */
  done: number
}

export class StoppedError extends Error {
  constructor() {
    super('Stopped.')
    this.name = 'AbortError'
  }
}

/** Longest text for one window; the decoder has room for 448 tokens with its opening ones. */
const MAX_TOKENS = 220

/**
 * The timestamp rules: times come in pairs, never go backwards, and open the text. Edits `scores` in place.
 */
export function applyTimeRules(scores: Float32Array, written: number[], blocked: number[] = []): void {
  const { firstTime, end, noTimestamps } = TOKENS
  for (const token of SUPPRESSED) scores[token] = -Infinity
  for (const token of blocked) scores[token] = -Infinity
  scores[noTimestamps] = -Infinity
  if (!written.length) {
    for (const token of NOT_FIRST) scores[token] = -Infinity
    scores.fill(-Infinity, 0, firstTime)
    // The first words start within a second; the caller has already skipped the silence before them.
    scores.fill(-Infinity, firstTime + 1 + 1 / TIME_STEP)
    return
  }
  const isTime = (token: number | undefined) => token !== undefined && token >= firstTime
  const last = isTime(written[written.length - 1])
  const before = written.length < 2 || isTime(written[written.length - 2])
  if (last) {
    if (before) scores.fill(-Infinity, firstTime)
    else scores.fill(-Infinity, 0, end)
  }
  const times = written.filter(isTime)
  if (times.length) {
    const latest = times[times.length - 1]
    // A closing time may be repeated to open the next sentence; otherwise time has to move on.
    scores.fill(-Infinity, firstTime, last && !before ? latest : latest + 1)
  }
  let top = -Infinity
  for (const score of scores) if (score > top) top = score
  let timeTotal = 0
  let bestText = 0
  for (let i = 0; i < scores.length; i += 1) {
    const share = Math.exp(scores[i] - top)
    if (i >= firstTime) timeTotal += share
    else if (share > bestText) bestText = share
  }
  if (timeTotal > bestText) scores.fill(-Infinity, 0, firstTime)
}

function logSumExp(scores: Float32Array): number {
  let top = -Infinity
  for (const score of scores) if (score > top) top = score
  let sum = 0
  for (const score of scores) sum += Math.exp(score - top)
  return top + Math.log(sum)
}

function pick(scores: Float32Array, temperature: number, random: () => number): number {
  let best = 0
  for (let i = 1; i < scores.length; i += 1) if (scores[i] > scores[best]) best = i
  if (!temperature) return best
  let total = 0
  for (const score of scores) total += Math.exp((score - scores[best]) / temperature)
  let mark = random() * total
  for (let i = 0; i < scores.length; i += 1) {
    mark -= Math.exp((scores[i] - scores[best]) / temperature)
    if (mark <= 0) return i
  }
  return best
}

/** Small models can fall into saying the same thing over and over. */
export function isLooping(tokens: number[]): boolean {
  const words = tokens.filter((token) => token < TOKENS.end)
  for (let size = 1; size <= 24; size += 1) {
    const times = size === 1 ? 8 : size <= 4 ? 5 : 3
    if (words.length < size * times) continue
    const tail = words.slice(-size * times)
    if (tail.every((token, i) => token === tail[i % size])) return true
  }
  return false
}

type Draft = { tokens: number[]; confidence: number; silence: number; looping: boolean }

/**
 * Loud enough to be worth listening to. Silence is where Whisper makes words up, so quiet stretches are skipped.
 * Returns the first sample of sound at or after `from`, or -1.
 */
export function nextSound(samples: Float32Array, from: number, threshold: number): number {
  const step = WHISPER_RATE / 10
  for (let at = from; at < samples.length; at += step) {
    const end = Math.min(samples.length, at + step)
    let sum = 0
    for (let i = at; i < end; i += 1) sum += samples[i] * samples[i]
    // Start a little early so a soft first letter is not lost.
    if (Math.sqrt(sum / (end - at)) > threshold) return Math.max(from, at - step * 2)
  }
  return -1
}

/** A level between the quiet parts and the speech of this recording. */
export function silenceLevel(samples: Float32Array): number {
  const step = WHISPER_RATE / 10
  const levels: number[] = []
  for (let at = 0; at + step <= samples.length; at += step) {
    let sum = 0
    for (let i = at; i < at + step; i += 1) sum += samples[i] * samples[i]
    levels.push(Math.sqrt(sum / step))
  }
  if (!levels.length) return 0.0003
  levels.sort((a, b) => a - b)
  const loud = levels[Math.floor(levels.length * 0.95)]
  return Math.max(0.0003, loud * 0.02)
}

/** Turns the tokens of one window into sentences. `next` is where the following window should start, in seconds. */
export function readWindow(
  tokens: number[],
  length: number,
  decode: (tokens: number[]) => string,
): { segments: Segment[]; next: number } {
  const time = (token: number) => (token - TOKENS.firstTime) * TIME_STEP
  const segments: Segment[] = []
  let opened = 0
  let words: number[] = []
  let closed = -1
  const push = (start: number, end: number) => {
    const text = decode(words).trim()
    const from = Math.min(start, length)
    if (text) segments.push({ start: from, end: Math.max(from, Math.min(end, length)), text })
    words = []
  }
  for (const token of tokens) {
    if (token >= TOKENS.firstTime) {
      if (words.length) {
        push(opened, time(token))
        closed = time(token)
      }
      opened = time(token)
    } else if (token < TOKENS.end) words.push(token)
  }
  if (words.length) {
    // The window ended in the middle of a sentence. Listen to it again from its start, unless it fills the window.
    if (closed > 0.5) return { segments, next: closed }
    push(opened, length)
    return { segments, next: length }
  }
  // Two times at the end open a sentence that did not fit, so the next window starts there. One time closes the last.
  const isTime = (token: number | undefined) => token !== undefined && token >= TOKENS.firstTime
  const unfinished = isTime(tokens[tokens.length - 1]) && isTime(tokens[tokens.length - 2])
  return { segments, next: unfinished && opened > 0.5 ? Math.min(length, opened) : length }
}

/** The most likely language of the window the network has just listened to. */
async function hearLanguage(net: WhisperNet): Promise<string> {
  const scores = await net.next([TOKENS.start], true)
  let best = 0
  for (let i = 1; i < WHISPER_LANGUAGES.length; i += 1) {
    if (scores[TOKENS.firstLanguage + i] > scores[TOKENS.firstLanguage + best]) best = i
  }
  return WHISPER_LANGUAGES[best]
}

async function writeDraft(
  net: WhisperNet,
  opening: number[],
  blocked: number[],
  temperature: number,
  random: () => number,
  stopped: () => boolean,
  onToken: (tokens: number[]) => void,
): Promise<Draft> {
  const tokens: number[] = []
  let total = 0
  let silence = 0
  let looping = false
  let scores = await net.next(opening, true)
  const size = scores.length / opening.length
  const first = scores.subarray(0, size)
  silence = Math.exp(first[TOKENS.noSpeech] - logSumExp(first))
  scores = scores.slice(-size)
  while (tokens.length < MAX_TOKENS) {
    if (stopped()) throw new StoppedError()
    applyTimeRules(scores, tokens, blocked)
    const token = pick(scores, temperature, random)
    total += scores[token] - logSumExp(scores)
    if (token === TOKENS.end) break
    tokens.push(token)
    onToken(tokens)
    if (isLooping(tokens)) {
      looping = true
      break
    }
    scores = await net.next([token], false)
  }
  return { tokens, confidence: total / (tokens.length + 1), silence, looping }
}

/** Drops the repeats at the end of a text that went round in circles, keeping one. */
function trimLoop(tokens: number[]): number[] {
  for (let size = 1; size <= 24; size += 1) {
    let end = tokens.length
    while (end >= size * 2 && tokens.slice(end - size, end).every((t, i) => t === tokens[end - size * 2 + i]))
      end -= size
    if (tokens.length - end >= size * 2) return tokens.slice(0, end)
  }
  return tokens
}

/** Writes down everything said in `samples` (16 kHz, one channel). */
export async function transcribe(
  samples: Float32Array,
  net: WhisperNet,
  vocabulary: Record<string, number>,
  options: TranscribeOptions,
  onUpdate: (update: TranscribeUpdate) => void = () => undefined,
  stopped: () => boolean = () => false,
  random: () => number = Math.random,
): Promise<TranscribeUpdate> {
  const total = samples.length / WHISPER_RATE
  const quiet = silenceLevel(samples)
  const decode = tokenDecoder(vocabulary)
  let blocked: number[] | null = null
  const segments: Segment[] = []
  let language = options.language ?? ''
  let at = 0
  const report = (extra: Segment[] = []) => {
    const update = { segments: [...segments, ...extra], language, done: Math.min(total, at / WHISPER_RATE) }
    onUpdate(update)
    return update
  }
  while (at < samples.length) {
    if (stopped()) throw new StoppedError()
    const sound = nextSound(samples, at, quiet)
    if (sound < 0) break
    at = sound
    report()
    const from = at / WHISPER_RATE
    const length = Math.min(WINDOW_SECONDS, total - from)
    await net.listen(logMel(samples, at))
    if (!language) language = await hearLanguage(net)
    // A translation is always in English letters.
    blocked ??= options.translate ? [] : wrongScript(vocabulary, language)
    const opening = [
      TOKENS.start,
      TOKENS.firstLanguage + Math.max(0, WHISPER_LANGUAGES.indexOf(language)),
      options.translate ? TOKENS.translate : TOKENS.transcribe,
    ]
    let draft: Draft | null = null
    // A text that loops or that the model itself doubts is tried again with some chance added.
    for (const temperature of [0, 0.4, 0.8]) {
      const attempt = await writeDraft(net, opening, blocked, temperature, random, stopped, (tokens) => {
        if (temperature || tokens.length % 6) return
        report(
          readWindow(tokens, length, decode).segments.map((s) => ({ ...s, start: s.start + from, end: s.end + from })),
        )
      })
      const better =
        !draft ||
        (draft.looping && !attempt.looping) ||
        (draft.looping === attempt.looping && attempt.confidence > draft.confidence)
      if (better) draft = attempt
      if (!attempt.looping && (attempt.confidence > -1 || attempt.silence > 0.6)) break
    }
    const { tokens, confidence, silence, looping } = draft!
    const nothing = silence > 0.6 && confidence < -1
    const { segments: heard, next } = readWindow(looping ? trimLoop(tokens) : tokens, length, decode)
    if (!nothing) segments.push(...heard.map((s) => ({ ...s, start: s.start + from, end: s.end + from })))
    // Always move on, even when the model gives a time that would not.
    at += Math.round(Math.max(1, nothing || looping ? length : next) * WHISPER_RATE)
    report()
  }
  at = samples.length
  return report()
}
