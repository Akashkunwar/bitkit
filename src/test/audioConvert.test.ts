import { describe, expect, it } from 'vitest'
import { decodeAiff, isAiff } from '../lib/aiff'
import { resampleChannel } from '../lib/audioDsp'
import { bitrateFor, exportSize, rateFor } from '../lib/audioExport'
import { surroundToStereo } from '../lib/audioStream'
import { StreamResampler } from '../lib/resampleStream'

const tone = (hz: number, rate: number, frames: number) =>
  Float32Array.from({ length: frames }, (_, i) => Math.sin((2 * Math.PI * hz * i) / rate) * 0.5)

function streamed(input: Float32Array, from: number, to: number, piece: number): Float32Array {
  const resampler = new StreamResampler(from, to, 1)
  const parts: Float32Array[] = []
  for (let at = 0; at < input.length; at += piece) parts.push(resampler.push([input.subarray(at, at + piece)])[0])
  parts.push(resampler.finish()[0] ?? new Float32Array(0))
  const out = new Float32Array(parts.reduce((sum, part) => sum + part.length, 0))
  let at = 0
  for (const part of parts) {
    out.set(part, at)
    at += part.length
  }
  return out
}

describe('changing the sample rate in pieces', () => {
  it.each([
    [44100, 48000, 1152],
    [48000, 16000, 1024],
    [48000, 44100, 333],
    [22050, 44100, 5000],
  ])('gives the same sound as doing it whole: %i to %i', (from, to, piece) => {
    const input = tone(440, from, from)
    const whole = resampleChannel(input, to / from)
    const parts = streamed(input, from, to, piece)
    expect(parts.length).toBe(Math.round((from * to) / from))
    let worst = 0
    for (let i = 200; i < parts.length - 200; i += 1) worst = Math.max(worst, Math.abs(parts[i] - whole[i]))
    expect(worst).toBeLessThan(0.002)
  })

  it('passes sound through untouched when the rate stays', () => {
    const input = tone(440, 48000, 5000)
    expect(streamed(input, 48000, 48000, 700)).toEqual(input)
  })

  it('keeps the length of a very short sound', () => {
    expect(streamed(tone(440, 44100, 30), 44100, 48000, 10).length).toBe(33)
  })
})

describe('export settings', () => {
  it('picks the nearest rate a format can hold, never a lower one when a higher exists', () => {
    expect(rateFor('ogg', 44100)).toBe(48000)
    expect(rateFor('mp3', 96000)).toBe(48000)
    expect(rateFor('mp3', 44100)).toBe(44100)
    expect(rateFor('wav', 37800)).toBe(37800)
  })

  it('keeps MP3 inside the bitrates its low rates allow', () => {
    expect(bitrateFor('mp3', 320, 22050)).toBe(160)
    expect(bitrateFor('mp3', 320, 44100)).toBe(320)
  })

  it('guesses sizes from the bitrate or from the samples', () => {
    expect(exportSize({ format: 'mp3', kbps: 128, depth: 16 }, 60, 44100, 2)).toBe(960000)
    expect(exportSize({ format: 'wav', kbps: 128, depth: 24 }, 10, 48000, 2)).toBe(48000 * 10 * 2 * 3 + 44)
  })
})

describe('surround sound', () => {
  it('folds six channels into two without clipping, and keeps the sides apart', () => {
    const loud = () => Float32Array.of(1, 1)
    const [left, right] = surroundToStereo([loud(), loud(), loud(), loud(), loud(), loud()])
    expect(left[0]).toBeCloseTo(1)
    const none = () => new Float32Array(2)
    const only = surroundToStereo([loud(), none(), none(), none(), none(), none()])
    expect(only[0][0]).toBeGreaterThan(0.3)
    expect(only[1][0]).toBe(0)
    expect(right.length).toBe(2)
  })
})

function aiff(samples: number[], rate: number, kind = 'AIFF'): Uint8Array {
  const compressed = kind === 'sowt'
  const comm = compressed ? 24 : 18
  const size = 12 + 8 + comm + 8 + 8 + samples.length * 2
  const bytes = new Uint8Array(size)
  const view = new DataView(bytes.buffer)
  const put = (at: number, text: string) => [...text].forEach((c, i) => (bytes[at + i] = c.charCodeAt(0)))
  put(0, 'FORM')
  view.setUint32(4, size - 8)
  put(8, compressed ? 'AIFC' : 'AIFF')
  put(12, 'COMM')
  view.setUint32(16, comm)
  view.setUint16(20, 1)
  view.setUint32(22, samples.length)
  view.setUint16(26, 16)
  const exponent = Math.floor(Math.log2(rate))
  view.setUint16(28, 16383 + exponent)
  view.setUint32(30, rate * 2 ** (31 - exponent))
  if (compressed) put(38, 'sowt')
  const at = 20 + comm
  put(at, 'SSND')
  view.setUint32(at + 4, 8 + samples.length * 2)
  samples.forEach((value, i) => view.setInt16(at + 16 + i * 2, value, compressed))
  return bytes
}

describe('AIFF', () => {
  it('reads big-endian and little-endian files', () => {
    for (const kind of ['AIFF', 'sowt']) {
      const file = aiff([0, 16384, -32768], 44100, kind)
      expect(isAiff(file)).toBe(true)
      const { sampleRate, channels } = decodeAiff(file)
      expect(sampleRate).toBe(44100)
      expect([...channels[0]]).toEqual([0, 0.5, -1])
    }
  })

  it('says so when the file is cut short', () => {
    expect(() => decodeAiff(aiff([1, 2, 3], 44100).slice(0, 30))).toThrow()
  })
})
