import { describe, expect, it } from 'vitest'
import { countWords, diffWords, matchPages, type WordRun } from '../lib/pdfCompare'

/** The same numbers on every run. */
function dice(seed: number) {
  let state = seed
  return (sides: number) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return Math.floor((state / 2 ** 32) * sides)
  }
}

const side = (runs: WordRun[], left: boolean) =>
  runs.filter(({ type }) => type !== (left ? 'add' : 'del')).flatMap(({ words }) => words)

describe('pages that share most of their words', () => {
  // Payslips: the same labels everywhere, other names and amounts.
  const slip = (n: number) => ({
    words:
      `Payslip for staff member number ${n} Basic pay ${n * 113} House rent ${n * 57} Travel ${n * 31} Tax taken ${n * 19} Net pay in bank ${n * 171} Signed by the head of accounts`.split(
        ' ',
      ),
  })

  it('finds the removed page and the added one', () => {
    const before = [1, 2, 3, 4, 5, 6].map(slip)
    const after = [1, 2, 4, 5, 9, 6].map(slip)
    expect(matchPages(before, after)).toEqual([
      { a: 0, b: 0 },
      { a: 1, b: 1 },
      { a: 2, b: null },
      { a: 3, b: 2 },
      { a: 4, b: 3 },
      { a: null, b: 4 },
      { a: 5, b: 5 },
    ])
  })

  it('still pairs a page that was changed in place', () => {
    expect(matchPages([1, 2, 3].map(slip), [1, 8, 3].map(slip))).toEqual([
      { a: 0, b: 0 },
      { a: 1, b: 1 },
      { a: 2, b: 2 },
    ])
  })
})

describe('long texts that differ a lot', () => {
  const roll = dice(7)
  const chapter = (length: number) => Array.from({ length }, () => `w${roll(400)}`)

  it('lists a moved chapter, not everything round it', () => {
    const [one, two, three] = [chapter(6000), chapter(3000), chapter(6000)]
    const a = [...one, ...two, ...three]
    const b = [...two, ...one, ...three]
    const runs = diffWords(a, b)
    expect(side(runs, true)).toEqual(a)
    expect(side(runs, false)).toEqual(b)
    const { added, removed } = countWords(runs)
    expect(added).toBeLessThan(3200)
    expect(removed).toBeLessThan(3200)
    for (const run of runs) {
      const [words, at] = run.type === 'add' ? [b, run.b] : [a, run.a]
      expect(words.slice(at, at + 3)).toEqual(run.words.slice(0, 3))
    }
  })

  it('says removed and added for texts with nothing in common', () => {
    const a = Array.from({ length: 5000 }, (_, i) => `a${i}`)
    const b = Array.from({ length: 5000 }, (_, i) => `b${i}`)
    expect(diffWords(a, b).map(({ type, words }) => [type, words.length])).toEqual([
      ['del', 5000],
      ['add', 5000],
    ])
  })
})
