import { describe, expect, it } from 'vitest'
import { LIFE_SQUARES, lifePlace, squareDates, squaresPath, weeksLived } from '../lib/weeks'

const day = (y: number, m: number, d: number) => new Date(y, m - 1, d)

describe('life in weeks', () => {
  it('starts a new row on every birthday', () => {
    const born = day(1986, 6, 15)
    expect(lifePlace(born, born)).toEqual({ year: 0, week: 0 })
    // Rows of 52 weeks from the birth used to say 40 years and 7 weeks here.
    expect(lifePlace(born, day(2026, 6, 15))).toEqual({ year: 40, week: 0 })
    expect(lifePlace(born, day(2026, 6, 14))).toEqual({ year: 39, week: 51 })
    expect(lifePlace(born, day(2026, 6, 22))).toEqual({ year: 40, week: 1 })
    expect(lifePlace(born, day(1986, 6, 14))).toBeNull()
  })

  it('handles somebody born on 29 February', () => {
    const born = day(2000, 2, 29)
    expect(lifePlace(born, day(2001, 2, 27))).toEqual({ year: 0, week: 51 })
    expect(lifePlace(born, day(2001, 2, 28))).toEqual({ year: 1, week: 0 })
    expect(lifePlace(born, day(2004, 2, 28))).toEqual({ year: 3, week: 51 })
    expect(lifePlace(born, day(2004, 2, 29))).toEqual({ year: 4, week: 0 })
  })

  it('counts whole weeks past the end of the grid', () => {
    expect(weeksLived(day(1926, 1, 1), day(2026, 1, 1))).toBe(5217)
    expect(weeksLived(day(2026, 1, 2), day(2026, 1, 1))).toBe(0)
  })

  it('gives every day of a year to one square', () => {
    const born = day(1996, 2, 29)
    let expected = born.getTime()
    for (let square = 0; square < 5 * 52; square += 1) {
      const { from, to } = squareDates(born, Math.floor(square / 52), square % 52)
      expect(from.getTime()).toBe(expected)
      expect(lifePlace(born, to)).toEqual({ year: Math.floor(square / 52), week: square % 52 })
      expected = new Date(to.getFullYear(), to.getMonth(), to.getDate() + 1).getTime()
    }
  })

  it('draws rows as lines and stays small', () => {
    expect(squaresPath(0, 0)).toBe('')
    expect(squaresPath(50, 54)).toBe('M500 4.2H518.4M0 14.2H18.4')
    expect(squaresPath(LIFE_SQUARES, LIFE_SQUARES + 1)).toBe('')
    const all = squaresPath(0, LIFE_SQUARES)
    expect(all.match(/M/g)).toHaveLength(90)
    expect(all.length).toBeLessThan(2000)
  })
})
