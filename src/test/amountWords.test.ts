import { describe, expect, it } from 'vitest'
import { amountWords, currencyOf } from '../lib/bizDocs'
import { parseExact } from '../lib/exact'
import { amountToWords, CURRENCIES, groupDigits, integerToWords } from '../lib/numwords'

describe('an amount of one', () => {
  it.each([
    ['INR', 'one rupee only', 'one paisa only', 'one rupee and one paisa only'],
    ['USD', 'one dollar only', 'one cent only', 'one dollar and one cent only'],
    ['EUR', 'one euro only', 'one cent only', 'one euro and one cent only'],
    ['GBP', 'one pound only', 'one penny only', 'one pound and one penny only'],
    ['AED', 'one dirham only', 'one fils only', 'one dirham and one fils only'],
  ])('is singular in %s', (code, major, minor, both) => {
    const currency = CURRENCIES.find((entry) => entry.code === code)!
    const words = (value: number) => amountToWords(value, currency)
    expect(words(1)).toBe(major)
    expect(words(0.01)).toBe(minor)
    expect(words(1.01)).toBe(both)
    expect(words(-1)).toBe(`minus ${major}`)
  })

  it('stays plural for zero, for more than one and for 1.5', () => {
    expect(amountToWords(0)).toBe('zero rupees only')
    expect(amountToWords(2.02)).toBe('two rupees and two paise only')
    expect(amountToWords(1.5)).toBe('one rupee and fifty paise only')
    expect(amountToWords(101)).toBe('one hundred and one rupees only')
  })

  it('is singular on invoices too', () => {
    expect(amountWords(1, currencyOf('SGD'))).toBe('One dollar only')
    expect(amountWords(0.5, currencyOf('INR'))).toBe('Fifty paise only')
  })

  it('is singular in Hindi, with Hindi names for every currency', () => {
    expect(amountToWords(1, { language: 'hi' })).toBe('एक रुपया मात्र')
    expect(amountToWords(0.01, { language: 'hi' })).toBe('एक पैसा मात्र')
    expect(amountToWords(2.5, { language: 'hi' })).toBe('दो रुपये और पचास पैसे मात्र')
    for (const currency of CURRENCIES)
      expect(amountToWords(12.34, { ...currency, language: 'hi' })).not.toMatch(/[a-z]/)
  })
})

describe('amounts in words', () => {
  it('spells the international scale in Hindi', () => {
    expect(integerToWords(1_234_005, 'international', 'hi')).toBe('एक मिलियन दो सौ चौंतीस हज़ार पाँच')
    expect(integerToWords(0, 'international', 'hi')).toBe('शून्य')
  })

  it('rounds the way it is written, and the digits agree with the words', () => {
    expect(amountToWords(1.005)).toBe('one rupee and one paisa only')
    expect(groupDigits(1.005)).toBe('1.01')
    expect(amountToWords(-0.001)).toBe('zero rupees only')
    expect(groupDigits(-0.001)).toBe('0')
  })

  it('keeps the paise of an amount too long for an ordinary number', () => {
    const typed = parseExact('1000000000000000.67')!
    expect(amountToWords(typed, { scale: 'international' })).toBe('one quadrillion rupees and sixty-seven paise only')
    expect(groupDigits(typed, 'international')).toBe('1,000,000,000,000,000.67')
  })
})
