import { describe, expect, it } from 'vitest'
import { UNIT_WORDS } from '../catalog/unitWords'
import { CATEGORIES } from '../lib/unitConvert'
import { root, words } from '../lib/toolSearch'
import { findTools } from '../registry'

const first = (query: string) => findTools(query).tools[0]?.id

describe('unit names in the search', () => {
  it('holds the name, symbol and other names of every unit in the converter', () => {
    const known = new Set(UNIT_WORDS.flatMap(words).map(root))
    const missing = CATEGORIES.flatMap((category) =>
      [
        category.label,
        ...category.units.flatMap((unit) => [unit.label.replace(/\(.*\)/, ''), unit.symbol, ...(unit.aliases ?? [])]),
      ]
        .flatMap(words)
        .filter(
          (word) =>
            word.length > 1 && !/^\d/.test(word) && !['in', 'of', 'per', 'uk', 'us', 'unit', 'gon'].includes(word),
        )
        .filter((word) => !known.has(root(word))),
    )
    expect(missing).toEqual([])
  })

  it.each([
    'cm to inches',
    'kg to lbs',
    'feet to meters',
    'gb to mb',
    'square feet',
    'square feet to square meters',
    'inches',
    'celsius to fahrenheit',
    'miles to kilometers',
    'litres to gallons',
    'ounces to grams',
    'psi to bar',
    'kwh to joules',
    'acres to hectares',
    'horsepower to kilowatts',
    'teaspoons to ml',
  ])('finds the converter for %s', (query) => {
    expect(first(query)).toBe('units')
  })

  it.each([
    ['day', 'dates'],
    ['year', 'dates'],
    ['week', 'weeks'],
    ['month', 'month'],
    ['week number', 'dates'],
    ['bar chart', 'chart'],
    ['age', 'age'],
    ['pressure', 'units'],
  ])('sends %s to %s', (query, id) => {
    expect(first(query)).toBe(id)
  })
})
