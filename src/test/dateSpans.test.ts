import { describe, expect, it } from 'vitest'
import { dateFormulas, parseDate, spanBetween } from '../lib/dateMath'
import { breakdown } from '../lib/dates'
import { samplesOf } from '../lib/formula'

const gap = (from: string, to: string) => spanBetween(parseDate(from), parseDate(to))

describe('between two dates at the end of a month', () => {
  it('counts the day after a leap day', () => {
    expect(gap('2024-02-29', '2026-03-01')).toEqual({ days: 731, years: 2, months: 0, rest: 1 })
  })

  it('goes from 31 January to 1 March in one month and one day', () => {
    expect(gap('2026-01-31', '2026-03-01')).toEqual({ days: 29, years: 0, months: 1, rest: 1 })
  })

  it('is the same span backwards, with a minus', () => {
    expect(gap('2026-03-01', '2026-01-31')).toEqual({ days: -29, years: 0, months: -1, rest: -1 })
    expect(gap('2026-03-01', '2026-03-01')).toEqual({ days: 0, years: 0, months: 0, rest: 0 })
  })

  it('agrees with the age tool on every pair of dates', () => {
    for (let i = 0; i < 1500; i += 1) {
      const from = new Date(2023, 0, 1 + ((i * 37) % 800))
      const to = new Date(from.getFullYear(), from.getMonth(), from.getDate() + ((i * 13) % 900))
      const { years, months, days } = breakdown(from, to)
      const found = spanBetween(from, to)
      expect([found.years, found.months, found.rest]).toEqual([years, months, days])
      expect(found.rest).toBeGreaterThanOrEqual(0)
    }
  })

  it('shows it in the calculator, in both languages', () => {
    const show = (language: 'en' | 'hi') => {
      const formula = dateFormulas(language).find((item) => item.id === 'between')!
      return formula.run({ from: '2024-02-29', to: '2026-03-01' })[1].value
    }
    expect(show('en')).toBe('2y 0m 1d')
    expect(show('hi')).toBe('2 साल 0 महीने 1 दिन')
  })
})

describe('date calculators in Hindi', () => {
  it('has no English words left in labels and hints', () => {
    for (const formula of dateFormulas('hi')) {
      const words = [formula.label, formula.hint, ...formula.fields.map((field) => field.label)]
      for (const text of words) expect(text).toMatch(/[ऀ-ॿ]/)
    }
  })

  it('works out every example', () => {
    for (const formula of dateFormulas('hi')) expect(() => formula.run(samplesOf(formula))).not.toThrow()
  })

  it('explains a mistake in Hindi', () => {
    const add = dateFormulas('hi').find((item) => item.id === 'add')!
    expect(() => add.run({ ...samplesOf(add), months: 'x' })).toThrow('महीने में पूरी संख्या लिखें।')
    expect(() => add.run({ ...samplesOf(add), date: '' })).toThrow('तारीख चुनें।')
  })
})
