import { describe, expect, it } from 'vitest'
import { conformAudio, surroundToStereo } from '../lib/audioDsp'
import { decodeText, detectEncoding } from '../lib/textEncoding'

const flat = (value: number) => new Float32Array(8).fill(value)

describe('surround sound folded into stereo', () => {
  // Films put the voices in the centre, the third channel of every layout but the one with four.
  it.each([3, 5, 6, 7, 8])('keeps the centre of %i channels on both sides', (count) => {
    const planes = Array.from({ length: count }, (_, i) => flat(i === 2 ? 0.5 : 0))
    const [left, right] = surroundToStereo(planes)
    expect(left[0]).toBeGreaterThan(0.1)
    expect(right[0]).toBeCloseTo(left[0])
  })

  it('keeps the side speakers of 7.1 on their own side', () => {
    const [left, right] = surroundToStereo(Array.from({ length: 8 }, (_, i) => flat(i === 6 ? 0.5 : 0)))
    expect(left[0]).toBeGreaterThan(0.1)
    expect(right[0]).toBe(0)
  })

  it.each([3, 4, 5, 6, 7, 8, 10])('never goes past full level with %i channels', (count) => {
    const out = surroundToStereo(Array.from({ length: count }, () => flat(1)))
    for (const channel of out) expect(channel[0]).toBeLessThanOrEqual(1.000001)
  })

  it('is used when a whole file is brought to two channels', () => {
    const audio = { sampleRate: 8000, channels: [flat(0.5), flat(0), flat(0), flat(0), flat(0), flat(0)] }
    const [left, right] = conformAudio(audio, 8000, 2).channels
    expect(left[0]).toBeGreaterThan(0.1)
    expect(right[0]).toBe(0)
  })
})

describe('guessing the encoding of a text file', () => {
  const hindi = '1\n00:00:01,000 --> 00:00:03,000\nनमस्ते दोस्तों, कैसे हैं आप?\n'

  it('stays with UTF-8 when one letter is damaged', () => {
    const bytes = new TextEncoder().encode(hindi)
    const at = bytes.findIndex((byte) => byte >= 0x80)
    bytes[at + 1] = 0x20
    expect(detectEncoding(bytes)).toBe('utf-8')
    expect(decodeText(bytes, 'utf-8')).toContain('दोस्तों')
  })

  it('does not take a euro sign for a Cyrillic letter', () => {
    // “It’s 5€” in windows-1252
    const bytes = Uint8Array.of(0x93, 0x49, 0x74, 0x92, 0x73, 0x20, 0x35, 0x80, 0x94)
    // Some versions of Node read windows-1252 as Latin-1, so here a Latin neighbour may win instead.
    expect(['windows-1252', 'windows-1250']).toContain(detectEncoding(bytes))
  })

  it('still finds Cyrillic, which is never complete UTF-8', () => {
    const letters = [...'Привет, как дела? Всё хорошо'].map((ch) => {
      const code = ch.codePointAt(0)!
      return code < 0x80 ? code : ch === 'ё' ? 0xb8 : code - 0x350
    })
    expect(detectEncoding(Uint8Array.from(letters))).toBe('windows-1251')
  })
})
