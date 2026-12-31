import { beforeEach, describe, expect, it } from 'vitest'
import { speechToFile } from '../lib/speechFile'
import { speechPieces } from '../lib/speech'
import { giveVoiceYes, hasVoiceYes, takeVoiceYes } from '../lib/voiceConsent'
import { decodeWav } from '../lib/wav'

const RATE = 24_000

/** jsdom's own Blob has no arrayBuffer. */
const readBytes = (blob: Blob) =>
  new Promise<Uint8Array>((resolve) => {
    const reader = new FileReader()
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer))
    reader.readAsArrayBuffer(blob)
  })
const WAV = { format: 'wav', kbps: 96, depth: 16 } as const

describe('saving speech without listening to it', () => {
  it('writes every piece in order, with a breath after a paragraph', async () => {
    const pieces = speechPieces('One.\n\nTwo.\n\nThree.')
    const steps: number[] = []
    const { blob, seconds } = await speechToFile(
      pieces,
      async (piece) => new Int16Array(RATE / 2).fill(piece.start === 0 ? 8000 : 16_000),
      RATE,
      WAV,
      (done) => steps.push(done),
      new AbortController().signal,
    )
    expect(steps).toEqual([1, 2, 3])
    expect(seconds).toBeCloseTo(1.5 + 2 * 0.35, 3)
    const bytes = await readBytes(blob)
    const { channels, sampleRate } = decodeWav(bytes)
    expect(sampleRate).toBe(RATE)
    expect(channels[0].length).toBe(Math.round(2.2 * RATE))
    expect(channels[0][1000]).toBeCloseTo(8000 / 32768, 2)
    expect(channels[0][RATE * 0.6]).toBeCloseTo(0, 2)
    expect(channels[0][RATE * 0.9]).toBeCloseTo(16_000 / 32768, 2)
  })

  it('stops when asked, and says when there was nothing to say', async () => {
    const run = new AbortController()
    const speak = async () => {
      run.abort()
      return new Int16Array(10)
    }
    const pieces = speechPieces('One.')
    await expect(speechToFile(pieces, speak, RATE, WAV, () => undefined, run.signal)).rejects.toMatchObject({
      name: 'AbortError',
    })
    const silent = speechToFile(
      pieces,
      async () => new Int16Array(),
      RATE,
      WAV,
      () => undefined,
      new AbortController().signal,
    )
    await expect(silent).rejects.toMatchObject({ code: 'no-sound' })
  })
})

describe('a yes to an online voice', () => {
  beforeEach(() => localStorage.clear())

  it('is for that voice only, and can be taken back', () => {
    giveVoiceYes('Online A')
    expect(hasVoiceYes('Online A')).toBe(true)
    expect(hasVoiceYes('Online B')).toBe(false)
    takeVoiceYes('Online A')
    expect(hasVoiceYes('Online A')).toBe(false)
  })
})
