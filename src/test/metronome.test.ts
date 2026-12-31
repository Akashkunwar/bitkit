import { describe, expect, it } from 'vitest'
import { BARS, clickAt, secondsPerClick, SIGNATURES, tapTempo, type Signature } from '../lib/metronome'

const bar = (signature: Signature, parts: number, accent = true) =>
  Array.from({ length: BARS[signature].beats * parts }, (_, n) => clickAt(n, signature, parts, accent).strength)

describe('the metronome', () => {
  it('brings out the first beat of every bar', () => {
    expect(bar('3/4', 1)).toEqual(['first', 'beat', 'beat'])
    expect(clickAt(3, '3/4', 1, true)).toEqual({ beat: 0, part: 0, strength: 'first' })
    expect(bar('4/4', 1, false)).toEqual(['beat', 'beat', 'beat', 'beat'])
  })

  it('counts 6/8 as two beats of three', () => {
    expect(bar('6/8', BARS['6/8'].parts)).toEqual(['first', 'part', 'part', 'beat', 'part', 'part'])
  })

  it('groups the uneven bars', () => {
    expect(bar('7/8', 1)).toEqual(['first', 'beat', 'group', 'beat', 'group', 'beat', 'beat'])
    expect(bar('5/4', 1)).toEqual(['first', 'beat', 'beat', 'group', 'beat'])
  })

  it('has no accent without a bar', () => {
    expect([0, 1, 2].map((n) => clickAt(n, 'none', 1, true).strength)).toEqual(['beat', 'beat', 'beat'])
  })

  it('knows every bar it offers', () => {
    for (const signature of SIGNATURES) {
      const { beats, groups } = BARS[signature]
      for (const beat of groups) expect(beat).toBeLessThan(beats)
    }
  })

  it('fits the clicks inside the beat and keeps to a speed it can play', () => {
    expect(secondsPerClick(120, 1)).toBeCloseTo(0.5)
    expect(secondsPerClick(120, 4)).toBeCloseTo(0.125)
    expect(secondsPerClick(0, 1)).toBeCloseTo(3)
    expect(Number.isFinite(secondsPerClick(NaN, 1))).toBe(true)
  })
})

describe('tapping the tempo', () => {
  it('takes the average, and starts again after a pause', () => {
    let taps: number[] = []
    let bpm: number | null = null
    for (const at of [0, 510, 990, 1500]) ({ taps, bpm } = tapTempo(taps, at))
    expect(bpm).toBe(120)
    ;({ taps, bpm } = tapTempo(taps, 9000))
    expect(bpm).toBeNull()
    ;({ taps, bpm } = tapTempo(taps, 10_000))
    expect(bpm).toBe(60)
  })
})
