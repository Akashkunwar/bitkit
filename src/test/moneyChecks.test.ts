import { describe, expect, it, vi } from 'vitest'
import { searchActions, type ActionContext } from '../lib/actions'
import { amountInWords } from '../lib/finance'
import { ppf, sukanya } from '../lib/savings'
import { timesText } from '../tools/finance/words'

const L = (en: string) => en

describe('money edge cases', () => {
  it('takes the least yearly deposit when it is paid monthly', () => {
    // 250 and 500 a year, as the page turns them into whole paise a month.
    expect(sukanya(20.83, 'monthly', 8.2).invested).toBeCloseTo(3749.4)
    expect(ppf(0, 41.66, 'monthly', 7.1, 15).value).toBeGreaterThan(0)
    expect(() => sukanya(20, 'monthly', 8.2)).toThrow(/250/)
    expect(() => ppf(0, 499, 'yearly', 7.1, 15)).toThrow(/500/)
  })

  it('does not write astronomic amounts as 5.3e+39 crore', () => {
    expect(amountInWords(5e46, 'en-IN')).toBe('')
    expect(amountInWords(1e12, 'en-IN')).toBe('1,00,000 crore')
    expect(amountInWords(2.5e12, 'en-US')).toBe('2,500 billion')
  })

  it('writes growth as plain digits', () => {
    expect(timesText(1.4737, L)).toBe('1.47 times')
    expect(timesText(1.2676506002282294e30, L)).not.toMatch(/e\+/)
  })
})

describe('a search for one savings account', () => {
  it.each([
    ['rd', 'rd'],
    ['ppf', 'ppf'],
    ['epf', 'epf'],
    ['sukanya', 'ssy'],
    ['fixed deposit', 'fd'],
  ])('%s opens that account', (query, mode) => {
    const [first] = searchActions(query)
    const navigate = vi.fn()
    void first.run({ navigate } as unknown as ActionContext)
    expect(navigate).toHaveBeenCalledWith(`/savings-calculator?mode=${mode}`)
  })
})
