import { describe, expect, it } from 'vitest'
import { tryCalculate } from '../lib/calc'
import { exact } from '../lib/exact'
import { formulasIn } from '../lib/formulaHi'
import { scaleLine } from '../lib/recipe'
import { CUP_GRAMS, cupToGrams, WORKSHOP_FORMULAS } from '../lib/workshop'

const times = (line: string, by = 1.5) => scaleLine(line, exact(by)).text
const run = (id: string, raw: Record<string, string>) => WORKSHOP_FORMULAS.find((item) => item.id === id)!.run(raw)

describe('recipe lines with more than one number', () => {
  it.each([
    ['2 cups all-purpose flour (about 250g)', '3 cups all-purpose flour (about 375g)'],
    ['2 cups flour (250 g), sifted', '3 cups flour (375 g), sifted'],
    ['2 cups flour plus 2 tbsp for dusting', '3 cups flour plus 3 tbsp for dusting'],
    ['2 eggs plus 1 tbsp milk', '3 eggs plus 1 1/2 tbsp milk'],
    ['2 कप आटा (लगभग 250 ग्राम)', '3 कप आटा (लगभग 375 ग्राम)'],
    ['Tomatoes: 2 cans (400 g)', 'Tomatoes: 3 cans (400 g)'],
    ['Milk: 1 cup (240 ml)', 'Milk: 1 1/2 cup (360 ml)'],
    ['2 cans tomatoes (400 g each)', '3 cans tomatoes (400 g each)'],
    ['2 cups beans (400 g tin)', '3 cups beans (400 g tin)'],
    ['1 packet (7g) yeast', '1 1/2 packet (7g) yeast'],
    ['4 cups 1% milk', '6 cups 1% milk'],
  ])('%s', (line, expected) => expect(times(line)).toBe(expected))

  it.each(['9x13 inch pan', '20 x 30 cm tin', '7up', '180 C oven', 'Oven: 200 C', '1/0 cup'])('leaves %s', (line) =>
    expect(scaleLine(line, exact(1.5))).toEqual({ text: line, changed: false }),
  )

  it('still reads short spoons and cups', () => {
    expect(times('2T sugar')).toBe('3T sugar')
    expect(times('2 c flour')).toBe('3 c flour')
    expect(times('2 x 400 g tins')).toBe('3 x 400 g tins')
  })

  it('stays quick on a long line', () => {
    const start = performance.now()
    times('1 cup ' + '(1 g '.repeat(20_000))
    times('1 cup ' + 'plus '.repeat(20_000))
    times('a'.repeat(100_000))
    times('1 x '.repeat(20_000))
    expect(performance.now() - start).toBeLessThan(500)
  })
})

describe('workshop inputs', () => {
  it('takes half a cup as people write it', () => {
    for (const cups of ['1/2', '½', '0.5']) expect(run('cups', { ingredient: 'flour', cups })[0].value).toBe('60')
    expect(run('cups', { ingredient: 'flour', cups: '1 1/2' })[0].value).toBe('180')
    expect(() => run('cups', { ingredient: 'flour', cups: '1/0' })).toThrow()
  })

  it('names the ingredients in Hindi, and reads those names', () => {
    const cups = formulasIn('hi', WORKSHOP_FORMULAS).find((item) => item.id === 'cups')!
    const names = cups.fields[0].suggest!
    expect(names.every((name) => /[ऀ-ॿ]/.test(name))).toBe(true)
    names.forEach((name, i) => expect(cupToGrams(name, 1)).toBe(Object.values(CUP_GRAMS)[i]))
    expect(() => cups.run({ ingredient: 'xyz', cups: '1' })).toThrow(/आटा/)
  })

  it('gives a deposit when the time is under a month', () => {
    expect(run('save', { goal: '1000', rate: '0', years: '0.01' })[0].value).toBe('1,000')
  })
})

describe('sums typed without care', () => {
  it('reads of and off without spaces', () => {
    expect(tryCalculate('10%of200')).toBe(20)
    expect(tryCalculate('10%off200')).toBe(180)
  })

  it('does not multiply two numbers that only stand side by side', () => {
    for (const sum of ['1 000 000', '1.2.3', '1..2', '10 20']) expect(tryCalculate(sum)).toBeNull()
    expect(tryCalculate('2(3)')).toBe(6)
    expect(tryCalculate('2 ans 3', { ans: 4 })).toBe(24)
  })
})
