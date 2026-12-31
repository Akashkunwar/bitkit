import { describe, expect, it } from 'vitest'
import { modelBytes, SPEECH_MODELS, suggestedModel } from '../lib/transcribe'
import {
  applyTimeRules,
  isLooping,
  logMel,
  MEL_BINS,
  MEL_FRAMES,
  nextSound,
  readWindow,
  silenceLevel,
  TOKENS,
  tokenDecoder,
  transcribe,
  WHISPER_LANGUAGES,
  WHISPER_RATE,
  wrongScript,
  type WhisperNet,
} from '../lib/whisper'

const VOCABULARY_SIZE = 51865
const at = (seconds: number) => TOKENS.firstTime + Math.round(seconds / 0.02)

/** GPT-2's vocabulary writes each byte as one printable character. */
function asWord(text: string): string {
  return Array.from(new TextEncoder().encode(text), (byte) => {
    if ((byte >= 33 && byte <= 126) || (byte >= 161 && byte <= 172) || byte >= 174) return String.fromCodePoint(byte)
    let extra = 256
    for (let b = 0; b < byte; b += 1) if (!((b >= 33 && b <= 126) || (b >= 161 && b <= 172) || b >= 174)) extra += 1
    return String.fromCodePoint(extra)
  }).join('')
}

const words = ['Hello', ' there.', ' Goodbye.', 'नमस्ते', 'سلام', ' la']
const vocabulary = Object.fromEntries(words.map((word, i) => [asWord(word), 5000 + i]))
const [hello, there, goodbye, namaste, salaam, la] = words.map((_, i) => 5000 + i)
const decode = tokenDecoder(vocabulary)

/** A network that says what it is told, one list of tokens per window. */
function script(windows: number[][], language = 'en', silence = false) {
  const heard: number[][] = []
  let written = 0
  const net: WhisperNet = {
    async listen() {
      heard.push([])
    },
    async next(tokens, fresh) {
      if (fresh) written = 0
      heard[heard.length - 1].push(...tokens)
      const rows = new Float32Array(tokens.length * VOCABULARY_SIZE)
      const last = (tokens.length - 1) * VOCABULARY_SIZE
      if (fresh && tokens.length === 1) {
        rows[TOKENS.firstLanguage + WHISPER_LANGUAGES.indexOf(language)] = 30
        return rows
      }
      if (silence) rows[TOKENS.noSpeech] = 60
      else rows[last + (windows[heard.length - 1]?.[written] ?? TOKENS.end)] = 30
      written += 1
      return rows
    },
  }
  return { net, heard }
}

const tone = (seconds: number, level = 0.3) =>
  Float32Array.from({ length: seconds * WHISPER_RATE }, (_, i) => level * Math.sin(i * 0.2))

describe('what the model is shown', () => {
  it('puts a tone in the right band and pads short sound with silence', () => {
    const hz = 1000
    const samples = Float32Array.from({ length: WHISPER_RATE }, (_, i) =>
      Math.sin((2 * Math.PI * hz * i) / WHISPER_RATE),
    )
    const mel = logMel(samples)
    expect(mel).toHaveLength(MEL_BINS * MEL_FRAMES)
    const column = (t: number) => Array.from({ length: MEL_BINS }, (_, m) => mel[m * MEL_FRAMES + t])
    const loud = column(50)
    // 1 kHz is 15 on the mel scale, of 45.2 at 8 kHz, over 81 steps.
    expect(Math.abs(loud.indexOf(Math.max(...loud)) - 26)).toBeLessThanOrEqual(1)
    expect(Math.max(...column(2000))).toBeCloseTo(
      mel.reduce((low, v) => Math.min(low, v)),
      5,
    )
  })
})

describe('tokens', () => {
  it('reads text in any script and drops the marks', () => {
    expect(decode([TOKENS.start, at(0), hello, there, at(1), TOKENS.end])).toBe('Hello there.')
    expect(decode([namaste])).toBe('नमस्ते')
  })

  it('rules out Urdu letters for Hindi only', () => {
    expect(wrongScript(vocabulary, 'hi')).toEqual([salaam])
    expect(wrongScript(vocabulary, 'ur')).toEqual([])
  })

  it('opens with a time, and never goes back in time', () => {
    const first = new Float32Array(VOCABULARY_SIZE)
    applyTimeRules(first, [])
    expect(first[hello]).toBe(-Infinity)
    expect(first[at(0)]).toBe(0)
    expect(first[at(2)]).toBe(-Infinity)
    const later = new Float32Array(VOCABULARY_SIZE)
    later[hello] = 50
    applyTimeRules(later, [at(0), hello, at(3), at(3), hello])
    expect(later[at(3)]).toBe(-Infinity)
    expect(later[at(3.02)]).toBe(0)
  })

  it('notices a text that goes round in circles', () => {
    expect(isLooping(Array(8).fill(la))).toBe(true)
    expect(isLooping([hello, there, goodbye, hello, there])).toBe(false)
  })
})

describe('one window', () => {
  it('cuts sentences at the times and goes on after the last', () => {
    const { segments, next } = readWindow([at(0), hello, there, at(2), at(2.5), goodbye, at(4)], 30, decode)
    expect(segments).toEqual([
      { start: 0, end: 2, text: 'Hello there.' },
      { start: 2.5, end: 4, text: 'Goodbye.' },
    ])
    expect(next).toBe(30)
  })

  it('listens again from a sentence that did not fit', () => {
    const { segments, next } = readWindow([at(0), hello, at(20), at(20), goodbye], 30, decode)
    expect(segments).toHaveLength(1)
    expect(next).toBe(20)
  })

  it('never ends after the recording does', () => {
    expect(readWindow([at(0), hello, at(29)], 3, decode).segments[0].end).toBe(3)
  })
})

describe('a whole recording', () => {
  it('works out the language and places the second window on the clock of the recording', async () => {
    const { net, heard } = script([
      [at(0), hello, there, at(20), at(20)],
      [at(1), goodbye, at(3)],
    ])
    const result = await transcribe(tone(40), net, vocabulary, { language: null, translate: false })
    expect(result.language).toBe('en')
    expect(result.done).toBe(40)
    expect(result.segments.map(({ text }) => text)).toEqual(['Hello there.', 'Goodbye.'])
    expect(result.segments[1].start).toBeCloseTo(21)
    expect(heard[1].slice(0, 3)).toEqual([TOKENS.start, TOKENS.firstLanguage, TOKENS.transcribe])
  })

  it('asks for English when translating, and writes Hindi in its own letters otherwise', async () => {
    const english = script([[at(0), hello, at(2)]])
    await transcribe(tone(3), english.net, vocabulary, { language: 'hi', translate: true })
    expect(english.heard[0].slice(0, 3)).toEqual([
      TOKENS.start,
      TOKENS.firstLanguage + WHISPER_LANGUAGES.indexOf('hi'),
      TOKENS.translate,
    ])
    const urdu = script([[at(0), salaam, at(2)]])
    const result = await transcribe(tone(3), urdu.net, vocabulary, { language: 'hi', translate: false })
    expect(result.segments.some(({ text }) => text.includes('سلام'))).toBe(false)
  })

  it('makes nothing up for silence, and skips the quiet before speech', async () => {
    const nothing = script([[at(0), hello, at(2)]])
    const silent = await transcribe(new Float32Array(WHISPER_RATE * 5), nothing.net, vocabulary, {
      language: 'en',
      translate: false,
    })
    expect(silent.segments).toEqual([])
    expect(nothing.heard).toHaveLength(0)

    const late = new Float32Array(WHISPER_RATE * 12)
    late.set(tone(2), WHISPER_RATE * 10)
    expect(nextSound(late, 0, silenceLevel(late)) / WHISPER_RATE).toBeCloseTo(9.8)
    const { net } = script([[at(0.2), hello, at(1.8)]])
    const result = await transcribe(late, net, vocabulary, { language: 'en', translate: false })
    expect(result.segments[0].start).toBeCloseTo(10)
  })

  it('leaves out what the model itself takes for no speech', async () => {
    const { net } = script([], 'en', true)
    const result = await transcribe(
      tone(3, 0.01),
      net,
      vocabulary,
      { language: 'en', translate: false },
      undefined,
      undefined,
      () => 0.5,
    )
    expect(result.segments).toEqual([])
  })

  it('keeps one of a phrase that repeats without end, and still finishes', async () => {
    const { net } = script([[at(0), hello, ...Array(200).fill(la)]])
    const result = await transcribe(tone(5), net, vocabulary, { language: 'en', translate: false })
    expect(result.segments.map(({ text }) => text)).toEqual(['Hello la'])
  })

  it('stops when told to', async () => {
    const { net } = script([[at(0), hello, at(2)]])
    await expect(
      transcribe(tone(5), net, vocabulary, { language: 'en', translate: false }, undefined, () => true),
    ).rejects.toMatchObject({ name: 'AbortError' })
  })
})

describe('the models on offer', () => {
  it('get larger, and the largest is suggested for Hindi', () => {
    const sizes = SPEECH_MODELS.map((id) => Math.round(modelBytes(id) / 1048576))
    expect(sizes).toEqual([40, 74, 214])
    expect(suggestedModel('hi')).toBe('best')
    expect(suggestedModel(null)).toBe('better')
  })
})
