import { describe, expect, it } from 'vitest'
import {
  angleForCentre,
  drawNumbers,
  joinEntries,
  MOST_NUMBERS,
  parseEntries,
  pickWeighted,
  randomInt,
  readWeight,
  wheelSlices,
} from '../lib/randomize'
import { SPIN_SECONDS, tickTimes, timeAt } from '../lib/wheelSound'
import { MOST_WINNERS, readWinners } from '../lib/winners'

describe('drawing numbers', () => {
  it('draws from a range far too long to write out', () => {
    const drawn = drawNumbers(1, 9_999_999_999, 5, true)
    expect(drawn).toHaveLength(5)
    for (const n of drawn as number[]) {
      expect(Number.isInteger(n)).toBe(true)
      expect(n).toBeGreaterThanOrEqual(1)
      expect(n).toBeLessThanOrEqual(9_999_999_999)
    }
  })

  it('reaches both ends of a long range', () => {
    expect(drawNumbers(1, 9_999_999_999, 1, false, () => 0)).toEqual([1])
    expect(drawNumbers(1, 9_999_999_999, 1, false, (max) => max - 1)).toEqual([9_999_999_999])
    const high = Array.from({ length: 60 }, () => randomInt(2 ** 40))
    expect(Math.max(...high)).toBeGreaterThan(2 ** 32)
    expect(Math.max(...high)).toBeLessThan(2 ** 40)
  })

  it('never repeats when asked not to, down to the last number', () => {
    const all = drawNumbers(-3, 6, 10, true) as number[]
    expect([...all].sort((a, b) => a - b)).toEqual([-3, -2, -1, 0, 1, 2, 3, 4, 5, 6])
    expect(new Set(drawNumbers(1, 1200, 1000, true) as number[]).size).toBe(1000)
  })

  it('gives every number the same chance', () => {
    const seen = new Map<number, number>()
    for (let i = 0; i < 6000; i += 1)
      for (const n of drawNumbers(1, 6, 2, true) as number[]) seen.set(n, (seen.get(n) ?? 0) + 1)
    for (let n = 1; n <= 6; n += 1) expect(Math.abs((seen.get(n) ?? 0) - 2000)).toBeLessThan(250)
  })

  it('takes the ends in either order', () => {
    expect(drawNumbers(5, 5, 1, true)).toEqual([5])
    expect(drawNumbers(9, 7, 3, true)).toHaveLength(3)
  })

  it('says what is wrong with a draw that cannot be done', () => {
    expect(drawNumbers(1, 5, 6, true)).toEqual({ kind: 'few', size: 5 })
    expect(drawNumbers(1, 5, 6, false)).toHaveLength(6)
    expect(drawNumbers(Number.NaN, 5, 1, true)).toEqual({ kind: 'range' })
    expect(drawNumbers(1.5, 5, 1, true)).toEqual({ kind: 'range' })
    expect(drawNumbers(1, 1e16, 1, true)).toEqual({ kind: 'range' })
    expect(drawNumbers(-Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER, 1, true)).toEqual({ kind: 'range' })
    expect(drawNumbers(1, 5, 0, true)).toEqual({ kind: 'count' })
    expect(drawNumbers(1, 5, Number.NaN, false)).toEqual({ kind: 'count' })
    expect(drawNumbers(1, 5, MOST_NUMBERS + 1, false)).toEqual({ kind: 'count' })
  })
})

describe('the list', () => {
  it('keeps commas inside a list of lines', () => {
    expect(parseEntries('Smith, John\r\nRoe, Jane\r\n')).toEqual(['Smith, John', 'Roe, Jane'])
  })

  it('splits a single line at its commas', () => {
    expect(parseEntries('Asha, Rohan,, Maya\n')).toEqual(['Asha', 'Rohan', 'Maya'])
    expect(parseEntries('आशा، रोहन')).toEqual(['आशा', 'रोहन'])
    expect(parseEntries(' \n ')).toEqual([])
  })

  it('reads its own text back, also when one name with a comma is left', () => {
    for (const entries of [['a', 'b, c'], ['Smith, John'], ['one'], []])
      expect(parseEntries(joinEntries(entries))).toEqual(entries)
  })

  it('reads chances after a star', () => {
    expect(readWeight('Asha * 3')).toEqual({ label: 'Asha', weight: 3 })
    expect(readWeight('आशा ×१२')).toEqual({ label: 'आशा', weight: 12 })
    for (const name of ['Asha', '* 3', 'Asha * 0', 'Asha * many', 'Asha 3', 'M*A*S*H'])
      expect(readWeight(name)).toEqual({ label: name, weight: 1 })
  })
})

describe('a wheel with chances', () => {
  const weights = [1, 3, 1, 5]
  const labels = ['a', 'b', 'c', 'd']

  it('picks each as often as its weight says', () => {
    const picked = Array.from({ length: 10 }, (_, n) => labels[pickWeighted(weights, () => n)])
    expect(picked.join('')).toBe('abbbcddddd')
  })

  it('draws the slices as wide as the chances and stops on the one it picked', () => {
    const slices = wheelSlices(labels, weights)
    expect(slices.map(({ start, end }) => Math.round(((end - start) / (Math.PI * 2)) * 10))).toEqual(weights)
    let angle = 0
    for (const { start, end } of slices) {
      const centre = ((start + end) / 2) * (180 / Math.PI)
      angle = angleForCentre(centre, 5, angle)
      expect((((centre + angle) % 360) + 360) % 360).toBeCloseTo(270, 6)
    }
  })

  it('writes white names on colours dark enough for them', () => {
    for (const { colour } of wheelSlices(Array.from({ length: 60 }, String))) {
      const [r, g, b] = [1, 3, 5]
        .map((at) => parseInt(colour.slice(at, at + 2), 16) / 255)
        .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
      expect(1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05)).toBeGreaterThan(4.5)
    }
  })
})

describe('the sound of the wheel', () => {
  it('follows the turn: many clicks at first, few at the end', () => {
    expect(timeAt(0)).toBeCloseTo(0, 5)
    expect(timeAt(1)).toBeCloseTo(1, 5)
    const times = tickTimes(wheelSlices(['a', 'b', 'c', 'd', 'e', 'f']), 0, 5 * 360 + 90)
    expect(times.length).toBeGreaterThan(15)
    expect(times.length).toBeLessThanOrEqual(32)
    expect(times).toEqual([...times].sort((a, b) => a - b))
    expect(times.at(-1)).toBeLessThan(SPIN_SECONDS)
    expect(times.filter((time) => time < 1).length).toBeGreaterThan(times.filter((time) => time > 2).length)
    expect(times.slice(1).every((time, i) => time - times[i] >= 0.035)).toBe(true)
  })

  it('has nothing to click on with one name', () => {
    expect(tickTimes(wheelSlices(['a']), 0, 2000)).toEqual([])
  })
})

describe('the winners', () => {
  it('leaves out what it cannot read and keeps the newest', () => {
    const good = { id: 'x', name: 'Asha', at: 5 }
    expect(readWinners(null)).toEqual([])
    expect(readWinners([null, 3, { id: 'y' }, { ...good, at: Infinity }, good])).toEqual([good])
    expect(readWinners(Array.from({ length: 300 }, () => good))).toHaveLength(MOST_WINNERS)
  })
})
