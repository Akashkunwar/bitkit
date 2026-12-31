import { describe, expect, it } from 'vitest'
import { postersPlan, type PosterOptions } from '../lib/pdfPosters'

const tall = { width: 595, height: 842 }
const wide = { width: 842, height: 595 }
const options: PosterOptions = {
  across: 2,
  sheet: 'a4',
  orientation: 'portrait',
  marginMm: 8,
  overlapMm: 10,
  marks: true,
}

describe('the sketch of a poster', () => {
  it('shows the first chosen page, not the first of the file', () => {
    const { plan, sheets, posters } = postersPlan([tall, wide], { ...options, range: '2' })
    expect(plan.poster.width).toBeGreaterThan(plan.poster.height)
    expect([sheets, posters]).toEqual([plan.columns * plan.rows, 1])
  })

  it('counts the sheets of every page', () => {
    const one = postersPlan([tall], options).sheets
    const two = postersPlan([wide], options).sheets
    expect(postersPlan([tall, wide, wide], options)).toMatchObject({ posters: 3, sheets: one + 2 * two })
  })

  it('says so when the file has no such page', () => {
    expect(() => postersPlan([tall], { ...options, range: '4' })).toThrow(/between 1 and 1/)
  })
})
