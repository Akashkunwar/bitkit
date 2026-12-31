import { describe, expect, it } from 'vitest'
import { calculate } from '../lib/calc'
import { dateFormulas } from '../lib/dateMath'
import { NUMBER_FORMULAS } from '../lib/deskNumbers'
import { PHYSICS_FORMULAS } from '../lib/physics'
import { flipSign, typedNumber } from '../lib/typedNumber'
import { CATEGORIES } from '../lib/unitConvert'
import { hindiCategory } from '../tools/units/unitNamesHi'

describe('numbers as people type them', () => {
  it.each([
    ['1,00,000', 100000],
    ['100,000', 100000],
    ['1,23,45,678.50', 12345678.5],
    ['₹ 1,234.5', 1234.5],
    ['Rs. 500/-', 500],
    ['-₹1,200', -1200],
    ['−3', -3],
    ['१,००,०००', 100000],
    ['  42 ', 42],
    ['1\u202f234\u202f567', 1234567],
  ])('reads %s', (text, value) => expect(typedNumber(text)).toBe(value))

  it.each(['12,5', '1,00', '1,0000', ',5', '', 'ten', '1 2', '5-3', '1,00,00'])('does not guess at %s', (text) =>
    expect(typedNumber(text)).toBeNaN(),
  )

  it('adds amounts with Indian commas in the calculator', () => {
    expect(calculate('1,00,000+5')).toBe(100005)
    expect(calculate('1,00,000+18%')).toBe(118000)
    expect(calculate('max(1,200)')).toBe(200)
  })
})

describe('the plus and minus button', () => {
  it('adds a minus or takes it away, and keeps the rest as typed', () => {
    expect(flipSign('5')).toBe('-5')
    expect(flipSign('-5')).toBe('5')
    expect(flipSign('−1,000')).toBe('1,000')
    expect(flipSign('+5')).toBe('-5')
    expect(flipSign('')).toBe('-')
    expect(flipSign('-')).toBe('')
  })

  it('is on every formula field that takes numbers below zero', () => {
    const signed = [...dateFormulas('en'), ...NUMBER_FORMULAS, ...PHYSICS_FORMULAS].flatMap((item) =>
      item.fields.filter((field) => field.signed).map((field) => `${item.id}.${field.id}`),
    )
    expect(signed).toEqual(
      expect.arrayContaining(['add.years', 'add.months', 'add.days', 'quad.b', 'force.a', 'momentum.v']),
    )
    // Any of them must really take a minus.
    for (const item of [...dateFormulas('en'), ...NUMBER_FORMULAS, ...PHYSICS_FORMULAS])
      for (const field of item.fields.filter((one) => one.signed)) {
        const raw = Object.fromEntries(item.fields.map((one) => [one.id, one.sample]))
        expect(() => item.run({ ...raw, [field.id]: '-1' }), `${item.id}.${field.id}`).not.toThrow()
      }
  })
})

describe('the unit converter in Hindi', () => {
  it('names every unit and category', () => {
    const english = CATEGORIES.flatMap((category) => {
      const hindi = hindiCategory(category)
      return [hindi.label, hindi.note ?? 'ह', ...hindi.units.map((unit) => unit.label)].filter(
        (text) => !/[\u0900-\u097f]/.test(text),
      )
    })
    expect(english).toEqual([])
  })
})
