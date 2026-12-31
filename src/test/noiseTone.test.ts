import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createNoiseEngine, loopedNoise, NOISE_COLOURS } from '../lib/noise'

const param = () => ({
  value: 0,
  setTargetAtTime(value: number) {
    this.value = value
  },
  setValueAtTime(value: number) {
    this.value = value
  },
  exponentialRampToValueAtTime(value: number) {
    this.value = value
  },
  cancelScheduledValues() {},
})

class FakeContext {
  static filter: { frequency: ReturnType<typeof param> } | null = null
  static stopped = 0
  sampleRate = 100
  currentTime = 0
  destination = {}
  resume = () => Promise.resolve()
  close = () => Promise.resolve()
  createGain = () => ({ gain: param(), connect() {} })
  createBiquadFilter = () => (FakeContext.filter = { frequency: param(), connect() {} } as never)
  createBuffer = (_: number, length: number) => ({ getChannelData: () => new Float32Array(length) })
  createBufferSource = () => ({
    connect() {},
    disconnect() {},
    start() {},
    stop: () => void (FakeContext.stopped += 1),
  })
}

beforeEach(() => {
  vi.useFakeTimers()
  FakeContext.stopped = 0
  vi.stubGlobal('AudioContext', FakeContext)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('noise', () => {
  it('starts with the tone that was set before Play', () => {
    const engine = createNoiseEngine()
    engine.setTone(700)
    engine.start('white')
    expect(FakeContext.filter?.frequency.value).toBe(700)
  })

  it('is fully bright when no tone was set', () => {
    const engine = createNoiseEngine()
    engine.start('white')
    expect(FakeContext.filter?.frequency.value).toBe(20_000)
  })

  it('keeps playing when it is started again during the sleep fade', () => {
    const engine = createNoiseEngine()
    engine.start('pink')
    engine.fadeOut(8)
    vi.advanceTimersByTime(2000)
    engine.start('pink')
    const stopped = FakeContext.stopped
    vi.advanceTimersByTime(20_000)
    expect(FakeContext.stopped).toBe(stopped)
    expect(engine.isRunning()).toBe(true)
  })

  it('loops without a jump at the seam', () => {
    for (const { value } of NOISE_COLOURS) {
      if (value !== 'brown') continue
      const loop = loopedNoise(20_000, value, 2000)
      let usual = 0
      for (let i = 1; i < loop.length; i += 1) usual = Math.max(usual, Math.abs(loop[i] - loop[i - 1]))
      expect(Math.abs(loop[0] - loop[loop.length - 1])).toBeLessThanOrEqual(usual * 1.5)
    }
  })
})
