import { describe, expect, it } from 'vitest'
import { divide, exact } from '../lib/exact'
import { readAmount, scaleLine, scaleRecipe } from '../lib/recipe'
import { samplesOf } from '../lib/formula'
import { WORKSHOP_FORMULAS } from '../lib/workshop'

const times = (line: string, by = 1.5) => scaleLine(line, exact(by)).text

describe('recipe scaling', () => {
  it.each([
    ['1 1/2 cups flour', '2 1/4 cups flour'],
    ['1½ cups flour', '2¼ cups flour'],
    ['1 ½ cups flour', '2¼ cups flour'],
    ['1-1/2 cups flour', '2 1/4 cups flour'],
    ['½ cup butter', '¾ cup butter'],
    ['1⁄2 tsp salt', '3/4 tsp salt'],
    ['2-3 eggs', '3 - 4 1/2 eggs'],
    ['2–4 eggs', '3–6 eggs'],
    ['2 to 4 eggs', '3 to 6 eggs'],
    ['1/2-3/4 cup milk', '3/4 - 1 1/8 cup milk'],
    ['1,000 g rice', '1,500 g rice'],
    ['1,00,000 g rice', '150,000 g rice'],
    ['1,5 kg potatoes', '2.25 kg potatoes'],
    ['0.5 cup butter', '0.75 cup butter'],
    ['2 cups flour', '3 cups flour'],
    ['1 tsp salt', '1 1/2 tsp salt'],
    ['125 g sugar', '187.5 g sugar'],
    ['200g flour', '300g flour'],
    ['3 eggs', '4 1/2 eggs'],
    ['.5 tsp yeast', '0.75 tsp yeast'],
  ])('%s', (line, expected) => expect(times(line)).toBe(expected))

  it('keeps bullets and list numbers', () => {
    expect(times('- 2 cups flour')).toBe('- 3 cups flour')
    expect(times('  • ½ cup oil')).toBe('  • ¾ cup oil')
    expect(times('1. 2 cups flour')).toBe('1. 3 cups flour')
  })

  it('scales a second measure of the same thing, but not the size of a can', () => {
    expect(times('2 cups (240 g) flour')).toBe('3 cups (360 g) flour')
    expect(times('1 cup plus 2 tbsp sugar')).toBe('1 1/2 cup plus 3 tbsp sugar')
    expect(times('1 lb / 450 g beef')).toBe('1.5 lb / 675 g beef')
    expect(times('2 (400 g) cans tomatoes')).toBe('3 (400 g) cans tomatoes')
    expect(times('2 x 400 g cans beans')).toBe('3 x 400 g cans beans')
  })

  it('finds an amount written after the name', () => {
    expect(times('Flour 200 g')).toBe('Flour 300 g')
    expect(times('Sugar: 1 1/2 cups')).toBe('Sugar: 2 1/4 cups')
    expect(times('Eggs - 2')).toBe('Eggs - 3')
    expect(times('00 flour 200 g')).toBe('00 flour 300 g')
  })

  it('reads Hindi lines', () => {
    expect(times('२ कप आटा')).toBe('3 कप आटा')
    expect(times('आटा 200 ग्राम')).toBe('आटा 300 ग्राम')
    expect(times('2 से 4 टमाटर')).toBe('3 से 6 टमाटर')
  })

  it('leaves oven heat, time and plain words alone', () => {
    for (const line of ['180°C oven', '20 minutes in the oven', '2% milk', 'Salt to taste', '', 'नमक स्वाद अनुसार'])
      expect(scaleLine(line, exact(1.5))).toEqual({ text: line, changed: false })
    expect(scaleRecipe('2 eggs\nBake at 180 C\nSalt', exact(2))).toEqual({
      lines: ['4 eggs', 'Bake at 180 C', 'Salt'],
      untouched: ['Bake at 180 C'],
    })
  })

  it('writes a decimal when no cup has that size', () => {
    expect(scaleLine('1 cup flour', divide(exact(5), exact(7))).text).toBe('0.714 cup flour')
    expect(scaleLine('1/3 cup oil', divide(exact(3), exact(2))).text).toBe('1/2 cup oil')
    expect(scaleLine('1 g saffron', exact(0.004)).text).toBe('0.004 g saffron')
    expect(scaleLine('1 g saffron', exact(0.0004)).text).toBe('0.0004 g saffron')
  })

  it('does not trip over odd input', () => {
    expect(readAmount('1/0')).toBeNull()
    expect(times('1/0 cup')).toBe('1/0 cup')
    expect(times('9'.repeat(40) + ' g')).toMatch(/ g$/)
    const start = performance.now()
    times('1 '.repeat(20_000))
    times('1,'.repeat(20_000))
    times('( '.repeat(20_000))
    expect(performance.now() - start).toBeLessThan(500)
  })

  it('works in the tool', () => {
    const recipe = WORKSHOP_FORMULAS.find((formula) => formula.id === 'recipe')!
    const rows = recipe.run({
      ...samplesOf(recipe),
      from: '4',
      to: '6',
      lines: '1 1/2 cups flour\n½ cup milk\n2-3 eggs',
    })
    expect(rows.find((row) => row.value.includes('\n'))?.value).toBe('2 1/4 cups flour\n¾ cup milk\n3 - 4 1/2 eggs')
    expect(() => recipe.run({ ...samplesOf(recipe), to: '0' })).toThrow()
  })
})
