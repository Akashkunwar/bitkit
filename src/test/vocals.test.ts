import { describe, expect, it } from 'vitest'
import { finish } from '../lib/audioDsp'
import {
  centreVoice,
  MASK_BINS,
  MASK_FRAMES,
  maskedVoice,
  stereoWidth,
  TOO_NARROW,
  VOCAL_RATE,
  withoutVoice,
  type Stereo,
} from '../lib/vocals'

const tone = (hz: number, seconds: number, level = 0.3) =>
  Float32Array.from(
    { length: Math.round(seconds * VOCAL_RATE) },
    (_, i) => level * Math.sin((2 * Math.PI * hz * i) / VOCAL_RATE),
  )
const add = (a: Float32Array, b: Float32Array) => a.map((value, i) => value + b[i])
const silence = (seconds: number) => new Float32Array(Math.round(seconds * VOCAL_RATE))
const rms = (sound: Float32Array) => Math.sqrt(sound.reduce((sum, value) => sum + value * value, 0) / sound.length)
const difference = (a: Float32Array, b: Float32Array) => rms(a.map((value, i) => value - b[i]))
/** Without the first and last tenth of a second, where a tone starts and stops. */
const inner = (sound: Float32Array) => sound.subarray(4410, sound.length - 4410)

describe('the quick way', () => {
  const voice = tone(600, 1)
  const guitar = tone(1500, 1)
  const keys = tone(2500, 1)
  const mix: Stereo = [add(voice, guitar), add(voice, keys)]

  it('finds what both sides share and leaves the rest', () => {
    const found = finish(centreVoice(mix))
    for (const side of found) expect(difference(inner(side), inner(voice))).toBeLessThan(rms(voice) * 0.05)
    const music = withoutVoice(mix, found)
    expect(difference(inner(music[0]), inner(guitar))).toBeLessThan(rms(guitar) * 0.05)
    expect(difference(inner(music[1]), inner(keys))).toBeLessThan(rms(keys) * 0.05)
  })

  it('leaves the bass with the music', () => {
    const bass = tone(60, 1)
    const found = finish(centreVoice([bass, bass]))
    expect(rms(inner(found[0]))).toBeLessThan(rms(bass) * 0.02)
  })

  it('knows a mono recording, where it cannot work', () => {
    expect(stereoWidth([voice, voice])).toBeLessThan(TOO_NARROW)
    expect(stereoWidth(mix)).toBeGreaterThan(TOO_NARROW)
    expect(stereoWidth([silence(0.1), silence(0.1)])).toBe(0)
  })
})

describe('the model that weighs voice against music', () => {
  const left = add(tone(300, 14), tone(3000, 14))
  const mix: Stereo = [left, tone(300, 14, 0.1)]

  it('gives the song back unchanged when everything is voice', async () => {
    const found = await maskedVoice(mix, async (loudness) => ({
      voice: loudness.map(() => 1),
      music: loudness.map(() => 0),
    }))
    expect(difference(found[0], mix[0])).toBeLessThan(1e-4)
    expect(difference(found[1], mix[1])).toBeLessThan(1e-4)
  })

  it('keeps the two channels and the pitches where they belong', async () => {
    const split = Math.round((1000 * 4096) / VOCAL_RATE)
    const seen: number[] = []
    const found = await maskedVoice(mix, async (loudness) => {
      expect(loudness).toHaveLength(2 * MASK_FRAMES * MASK_BINS)
      seen.push(1)
      return {
        voice: loudness.map((_, i) => (i % MASK_BINS < split ? 1 : 0)),
        music: loudness.map((_, i) => (i % MASK_BINS < split ? 0 : 1)),
      }
    })
    expect(seen.length).toBeGreaterThan(1)
    expect(difference(inner(found[0]), inner(tone(300, 14)))).toBeLessThan(0.005)
    expect(difference(inner(found[1]), inner(mix[1]))).toBeLessThan(0.005)
  })

  it('does not trouble the model with silence', async () => {
    const found = await maskedVoice([silence(3), silence(3)], () => Promise.reject(new Error('not needed')))
    expect(rms(found[0])).toBe(0)
  })
})
