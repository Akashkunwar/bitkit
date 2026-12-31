import { describe, expect, it } from 'vitest'
import { integratedLoudness, peakLevel, trimAudio, type AudioData, type JoinOptions } from '../lib/audioDsp'
import { handleAudioJob } from '../lib/audioJobs'
import { levelGains } from '../lib/audioJoin'

const RATE = 16000
const tone = (level: number, seconds = 2): AudioData => ({
  sampleRate: RATE,
  channels: [Float32Array.from({ length: RATE * seconds }, (_, i) => level * Math.sin((2 * Math.PI * 440 * i) / RATE))],
})
const OPTIONS: JoinOptions = {
  mode: 'gap',
  seconds: 0,
  sampleRate: RATE,
  channelCount: 1,
  normalizeDb: null,
  fadeIn: 0,
  fadeOut: 0,
}
const join = (clips: AudioData[], options: Partial<JoinOptions>) =>
  handleAudioJob({ type: 'join', clips, options: { ...OPTIONS, ...options } })

describe('levelling clips in a join', () => {
  it('makes a loud and a quiet clip sound the same', async () => {
    const joined = await join([tone(0.9), tone(0.02), tone(0.3)], { level: true })
    const loudness = [0, 2, 4].map((at) => integratedLoudness(trimAudio(joined, at, at + 2)))
    expect(loudness[1]).toBeCloseTo(loudness[0], 1)
    expect(loudness[2]).toBeCloseTo(loudness[0], 1)
    expect(peakLevel(joined)).toBeLessThanOrEqual(1)
  })

  it('does not make everything quiet because of one clip with sharp peaks', async () => {
    const clicks = tone(0.004)
    clicks.channels[0][8000] = 1
    const gains = levelGains([tone(0.9), clicks])
    expect(gains[0]).toBeGreaterThan(-24)
    const joined = await join([tone(0.9), clicks], { level: true })
    expect(peakLevel(joined)).toBeLessThanOrEqual(1)
  })

  it('leaves silence alone', () => {
    expect(levelGains([tone(0), tone(0.5)])[0]).toBe(0)
  })
})

describe('the volume of one clip', () => {
  it('changes that clip only, also after levelling', async () => {
    const plain = await join([tone(0.4), tone(0.4)], { volumes: [1, 0.5] })
    expect(peakLevel(trimAudio(plain, 0, 2))).toBeCloseTo(0.4, 2)
    expect(peakLevel(trimAudio(plain, 2, 4))).toBeCloseTo(0.2, 2)
    const level = await join([tone(0.4), tone(0.05)], { level: true, volumes: [1, 0.5] })
    const [a, b] = [0, 2].map((at) => integratedLoudness(trimAudio(level, at, at + 2)))
    expect(a - b).toBeCloseTo(6, 0)
  })

  it('holds peaks down instead of letting them crackle', async () => {
    const joined = await join([tone(0.8), tone(0.8)], { volumes: [4, 1] })
    expect(peakLevel(joined)).toBeLessThanOrEqual(0.9)
  })
})
