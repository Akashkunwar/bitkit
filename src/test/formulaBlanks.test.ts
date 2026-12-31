import { describe, expect, it } from 'vitest'
import { DATE_FORMULAS } from '../lib/dateMath'
import { NUMBER_FORMULAS } from '../lib/deskNumbers'
import { readNumber, samplesOf, type Formula } from '../lib/formula'
import { PHYSICS_FORMULAS } from '../lib/physics'
import { WORKSHOP_FORMULAS } from '../lib/workshop'

const DESKS: Record<string, Formula[]> = {
  numbers: NUMBER_FORMULAS,
  workshop: WORKSHOP_FORMULAS,
  physics: PHYSICS_FORMULAS,
  dates: DATE_FORMULAS,
}

/** Boxes that may be left empty: the tool says so, or the answer does not depend on them. */
const OPTIONAL = new Set([
  'workshop/unit/unit',
  'dates/relative/time',
  ...['years', 'months', 'weeks', 'days', 'hours', 'minutes', 'seconds'].map((part) => `dates/build-duration/${part}`),
])

describe('readNumber', () => {
  it.each(['', '   ', ',', undefined])('refuses a blank (%j) instead of reading it as 0', (blank) => {
    expect(() => readNumber(blank, 'volume')).toThrow('Enter a number for volume.')
  })

  it('still reads a typed zero, a negative and thousands commas', () => {
    expect(readNumber('0', 'a')).toBe(0)
    expect(readNumber(' -4.5 ', 'a')).toBe(-4.5)
    expect(readNumber('1,25,000', 'a')).toBe(125000)
  })
})

describe('formula tools with a box left empty', () => {
  for (const [desk, formulas] of Object.entries(DESKS)) {
    for (const formula of formulas) {
      const samples = samplesOf(formula)
      for (const field of formula.fields) {
        const id = `${desk}/${formula.id}/${field.id}`
        if (field.options || OPTIONAL.has(id)) continue
        it(`${id} asks for a value`, () => {
          expect(() => formula.run(samples)).not.toThrow()
          expect(() => formula.run({ ...samples, [field.id]: '' })).toThrow()
        })
      }
    }
  }
})
