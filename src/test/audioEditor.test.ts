import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { dbToGain, integratedLoudness, peakLevel, rmsLevel, type AudioData } from '../lib/audioDsp'
import { bleeped, changeTone, compressedBy, compressLevels, limitPeaks, matchLoudness } from '../lib/audioFx'
import { runStep, type EditStep } from '../lib/audioSteps'
import { EditorEngine, indexPeaks, StepError } from '../lib/editorEngine'
import { bestChoice, editingBytes, openChoices, roomFor } from '../lib/editorMemory'
import { sameTimes, timeAfter, timeBackThrough, timeBefore, timeThrough } from '../lib/timeMap'
import { removeNoise } from '../lib/denoise'

const RATE = 16000
const tone = (hz: number, seconds: number, level = 0.5, rate = RATE) =>
  Float32Array.from({ length: Math.round(seconds * rate) }, (_, i) => Math.sin((2 * Math.PI * hz * i) / rate) * level)
const sound = (...channels: Float32Array[]): AudioData => ({ sampleRate: RATE, channels })
const levelDb = (data: Float32Array) => 20 * Math.log10(rmsLevel(sound(data)))

describe('tone', () => {
  it('lifts and lowers each band on its own', () => {
    const change = (hz: number, settings: { bass: number; mid: number; treble: number }) => {
      const before = tone(hz, 1, 0.1)
      const after = changeTone(sound(before), settings).channels[0]
      return levelDb(after.subarray(4000)) - levelDb(before.subarray(4000))
    }
    expect(change(40, { bass: 9, mid: 0, treble: 0 })).toBeCloseTo(9, 0)
    expect(change(3000, { bass: 9, mid: 0, treble: 0 })).toBeCloseTo(0, 1)
    expect(change(1500, { bass: 0, mid: -6, treble: 0 })).toBeCloseTo(-6, 1)
    expect(change(7500, { bass: 0, mid: 0, treble: 12 })).toBeGreaterThan(10)
    expect(change(100, { bass: 0, mid: 0, treble: 12 })).toBeCloseTo(0, 1)
  })
})

describe('levels', () => {
  it('works out the reduction with a soft corner', () => {
    const settings = { thresholdDb: -20, ratio: 4 }
    expect(compressedBy(-40, settings)).toBe(0)
    expect(compressedBy(-8, settings)).toBeCloseTo(9)
    expect(compressedBy(-20, settings)).toBeGreaterThan(0)
  })

  it('brings loud and quiet speech closer together', () => {
    const data = new Float32Array(RATE * 4)
    data.set(tone(200, 2, 0.05))
    data.set(tone(200, 2, 0.8), RATE * 2)
    const out = compressLevels(sound(data), { thresholdDb: -30, ratio: 4, attack: 5, release: 150, makeup: true })
    const gap = (d: Float32Array) => levelDb(d.subarray(RATE * 3)) - levelDb(d.subarray(RATE, RATE * 2))
    expect(gap(data)).toBeCloseTo(24, 0)
    expect(gap(out.channels[0])).toBeLessThan(10)
  })

  it('never lets a peak over the ceiling, and leaves quiet sound alone', () => {
    const data = tone(300, 1, 0.2)
    for (const at of [0, 5000, 5003, 9000, 15999]) data[at] = 1.6
    const ceiling = dbToGain(-1)
    const out = limitPeaks(
      sound(
        data,
        data.map((v) => -v),
      ),
      -1,
    )
    expect(peakLevel(out)).toBeLessThanOrEqual(ceiling + 1e-6)
    expect(out.channels[0][12500]).toBeCloseTo(data[12500], 2)
    expect(out.channels[1][12500]).toBeCloseTo(-out.channels[0][12500], 6)
  })

  it('lands on the loudness asked for and stays under the ceiling', () => {
    const data = tone(400, 6, 0.03)
    // A bang that a plain boost would clip.
    data.set(tone(900, 0.02, 0.9), RATE * 3)
    for (const target of [-16, -23]) {
      const out = matchLoudness(sound(data), target, -1)
      expect(Math.abs(integratedLoudness(out) - target)).toBeLessThan(0.5)
      expect(peakLevel(out)).toBeLessThanOrEqual(dbToGain(-1) + 1e-6)
    }
    expect(peakLevel(matchLoudness(sound(new Float32Array(RATE)), -16, -1))).toBe(0)
  })

  it('bleeps at a steady level', () => {
    expect(peakLevel(bleeped(sound(new Float32Array(RATE)), 1000, -12))).toBeCloseTo(dbToGain(-12), 2)
  })
})

describe('steps on a part', () => {
  const steady = () => sound(tone(500, 3), tone(700, 3))

  it('quietens one part and leaves the rest untouched', async () => {
    const audio = steady()
    const { audio: out, map } = await runStep(audio, { kind: 'gain', db: -20, range: { start: 1, end: 2 } })
    expect(out.channels[0].length).toBe(audio.channels[0].length)
    expect(out.channels[0].subarray(0, RATE)).toEqual(audio.channels[0].subarray(0, RATE))
    expect(out.channels[1].subarray(RATE * 2)).toEqual(audio.channels[1].subarray(RATE * 2))
    const middle = (d: Float32Array) => levelDb(d.subarray(RATE * 1.2, RATE * 1.8))
    expect(middle(out.channels[0]) - middle(audio.channels[0])).toBeCloseTo(-20, 1)
    expect(timeThrough([map], 2.5)).toBeCloseTo(2.5)
  })

  it('has no click at the edges of a muted part', async () => {
    const { audio: out } = await runStep(steady(), { kind: 'mute', range: { start: 1, end: 2 } })
    const data = out.channels[0]
    let jump = 0
    for (let i = 1; i < data.length; i += 1) jump = Math.max(jump, Math.abs(data[i] - data[i - 1]))
    // The steepest slope of the tone itself.
    expect(jump).toBeLessThan(((2 * Math.PI * 500) / RATE) * 0.5 + 0.01)
    expect(levelDb(data.subarray(RATE * 1.1, RATE * 1.9))).toBeLessThan(-100)
  })

  it('speeds up one part and moves everything after it', async () => {
    const audio = steady()
    const { audio: out, map } = await runStep(audio, { kind: 'tempo', factor: 2, range: { start: 1, end: 2 } })
    expect(out.channels[0].length / RATE).toBeCloseTo(2.5, 2)
    expect(timeAfter(map, 0.5)).toBeCloseTo(0.5)
    expect(timeAfter(map, 1.5)).toBeCloseTo(1.25, 2)
    expect(timeAfter(map, 2.5)).toBeCloseTo(2, 2)
    // The sound after the part is the same sound, only earlier.
    expect(out.channels[1].at(-1)).toBe(audio.channels[1].at(-1))
  })

  it('ignores a range that is empty or outside the sound', async () => {
    const audio = steady()
    const { audio: out } = await runStep(audio, { kind: 'gain', db: -20, range: { start: 9, end: 12 } })
    expect(out.channels[0]).toEqual(audio.channels[0])
  })
})

describe('following a moment through the steps', () => {
  it('knows where cuts, trims, silences and reversals put it', async () => {
    const data = new Float32Array(RATE * 6)
    data.set(tone(300, 2))
    data.set(tone(300, 2), RATE * 4)
    const steps: EditStep[] = [
      { kind: 'silence', thresholdDb: -45, minSilence: 0.5, padding: 0.1 },
      { kind: 'cut', start: 0.5, end: 1 },
      { kind: 'trim', start: 0.25, end: 3 },
    ]
    const engine = new EditorEngine()
    engine.open(sound(data))
    const { sound: out, maps } = await engine.run(steps)
    expect(out.frames / RATE).toBeCloseTo(2.75, 1)
    // 4.5 s: 1.8 s of silence, half a second and a quarter of a second went before it.
    const landed = timeThrough(maps, 4.5)!
    expect(landed).toBeCloseTo(1.95, 1)
    expect(timeBackThrough(maps, landed)).toBeCloseTo(4.5, 3)
    expect(timeThrough(maps, 0.7)).toBeNull()
    expect(timeThrough(maps, 3)).toBeNull()
  })

  it('goes backwards through a reversed stretch', () => {
    const map = [{ from: 0, to: 10, at: 10, until: 0 }]
    expect(timeAfter(map, 3)).toBeCloseTo(7)
    expect(timeBefore(map, 7)).toBeCloseTo(3)
    expect(timeBefore(sameTimes(4), 99)).toBe(4)
  })
})

describe('the engine', () => {
  it('replays only what changed and gives the same sound as a fresh run', async () => {
    const audio = () => sound(tone(500, 2, 0.4))
    const heavy: EditStep = { kind: 'tempo', factor: 1.25 }
    const engine = new EditorEngine()
    engine.open(audio())
    await engine.run([heavy, { kind: 'gain', db: -3 }])
    await engine.run([heavy, { kind: 'gain', db: -6 }])
    const kept = engine.read('result', 0, 5000)[0]
    const fresh = new EditorEngine()
    fresh.open(audio())
    await fresh.run([heavy, { kind: 'gain', db: -6 }])
    expect(kept).toEqual(fresh.read('result', 0, 5000)[0])
    await engine.run([])
    expect(engine.read('result', 0, 100)[0]).toEqual(engine.read('source', 0, 100)[0])
  })

  it('names the step that failed and keeps the sound from before it', async () => {
    const engine = new EditorEngine()
    engine.open(sound(tone(500, 1)))
    const problem = await engine
      .run([
        { kind: 'gain', db: 1 },
        { kind: 'trim', start: 0.5, end: 0.5 },
      ])
      .catch((error: unknown) => error)
    expect(problem).toBeInstanceOf(StepError)
    expect(problem).toMatchObject({ step: 1, empty: true })
    expect(engine.read('result', 0, 10)[0].length).toBe(10)
  })

  it('finds the peaks of every run of samples', () => {
    const data = new Float32Array(1000)
    data[300] = 0.7
    data[999] = -0.4
    const index = indexPeaks([data, new Float32Array(1000)], 256)
    expect(index.max.length).toBe(4)
    expect(index.max[1]).toBeCloseTo(0.7)
    expect(index.min[3]).toBeCloseTo(-0.4)
  })
})

describe('background noise', () => {
  const load = async () => {
    const { default: create } = await import('@jitsi/rnnoise-wasm/dist/rnnoise.js')
    const file = readFileSync('node_modules/@jitsi/rnnoise-wasm/dist/rnnoise.wasm')
    return create({ wasmBinary: new Uint8Array(file).buffer })
  }

  it('takes hiss out and keeps the length, at a rate the engine does not know', async () => {
    const rate = 44100
    let seed = 1
    const hiss = Float32Array.from({ length: rate * 3 }, () => {
      seed = (seed * 16807) % 2147483647
      return (seed / 2147483647 - 0.5) * 0.1
    })
    const audio = { sampleRate: rate, channels: [hiss, hiss.slice()] }
    const clean = await removeNoise(audio, 1, undefined, load)
    expect(clean.channels.map((c) => c.length)).toEqual([hiss.length, hiss.length])
    expect(clean.channels[1]).toEqual(clean.channels[0])
    const tail = (d: Float32Array) => levelDb(d.subarray(rate * 2))
    expect(tail(clean.channels[0]) - tail(hiss)).toBeLessThan(-20)
    const half = await removeNoise(audio, 0.5, undefined, load)
    expect(tail(half.channels[0]) - tail(hiss)).toBeCloseTo(-6, 0)
    const none = await removeNoise(audio, 0, undefined, load)
    expect(none.channels[0]).toEqual(hiss)
  })
})

describe('memory for a long recording', () => {
  it('offers something that fits an hour of stereo', () => {
    const choices = openChoices({ sampleRate: 44100, channels: 2 }, 3600)
    expect(choices.map((c) => c.id)).toEqual(['own', 'mono', 'small'])
    expect(choices[0].bytes).toBeGreaterThan(3.5 * 1024 ** 3)
    const laptop = roomFor(8, false)
    expect(choices[0].bytes).toBeGreaterThan(laptop.comfortable)
    expect(bestChoice(choices, laptop)).toMatchObject({ id: 'small', sampleRate: 22050, channels: 1 })
  })

  it('opens a song without asking, even on a phone that does not say its size', () => {
    expect(editingBytes(60, { sampleRate: 48000, channels: 2 })).toBeLessThan(roomFor(undefined, true).comfortable)
    expect(bestChoice(openChoices({ sampleRate: 16000, channels: 1 }, 600), roomFor(8, false)).id).toBe('own')
  })
})
