import { describe, expect, it } from 'vitest'
import { add, divide, exact, parseExact, showExact, toFixedExact, toMoney, type Exact } from '../lib/exact'
import { CATEGORIES, convertUnit, formatSig } from '../lib/unitConvert'
import { addTax, extractTax, percentChange, percentOf, splitBill, whatPercent } from '../lib/units'
import { convertUnit, formatSig, isRounded } from '../lib/unitConvert'
import { formatAmount, swappedRate } from '../lib/exchange'
import { formatQuantity } from '../lib/formula'
import { formatNumber } from '../lib/calc'
import { WORKSHOP_FORMULAS } from '../lib/workshop'

const x = (text: string): Exact => {
  const value = parseExact(text)
  if (!value) throw new Error(`${text} did not parse`)
  return value
}
const shown = (value: Exact) => showExact(value).text

describe('exact decimals', () => {
  it('reads what people type and refuses the rest', () => {
    expect(shown(x('12345.670'))).toBe('12345.67')
    expect(shown(x(' .5 '))).toBe('0.5')
    expect(shown(x('5.'))).toBe('5')
    expect(shown(x('-2.5e3'))).toBe('-2500')
    expect(shown(x('-0'))).toBe('0')
    for (const bad of [
      '',
      '.',
      'abc',
      '1.2.3',
      '1,00,000',
      '0x10',
      'Infinity',
      'NaN',
      '1e',
      '1e99999',
      '9'.repeat(401),
    ])
      expect(parseExact(bad)).toBeNull()
  })

  it('keeps every digit of a long number', () => {
    expect(shown(x('12345678901234567890'))).toBe('12345678901234567890')
    expect(shown(add(x('99999999999999.99'), x('0.01')))).toBe('100000000000000')
  })

  it('says when an answer had to be rounded, and never blanks out whole digits', () => {
    expect(showExact(divide(x('1'), x('3')))).toEqual({ text: '0.333333333333', rounded: true })
    expect(showExact(divide(x('2'), x('3')))).toEqual({ text: '0.666666666667', rounded: true })
    expect(showExact(divide(x('1000000000000000'), x('7')))).toEqual({ text: '142857142857142.86', rounded: true })
    expect(showExact(x('1609344'))).toEqual({ text: '1609344', rounded: false })
  })

  it('writes very large and very small answers in short form', () => {
    expect(showExact(x('1e30'))).toEqual({ text: '1e30', rounded: false })
    expect(showExact(x('-1.25e-20'))).toEqual({ text: '-1.25e-20', rounded: false })
    expect(showExact(divide(x('1e30'), x('3')))).toEqual({ text: '3.33333333333e29', rounded: true })
    expect(showExact(x('999999999999999999999999'))).toEqual({ text: '1e24', rounded: true })
  })

  it('rounds money half up with two fixed decimals', () => {
    expect(toMoney(x('180'))).toBe('180.00')
    expect(toMoney(x('0.045'))).toBe('0.05')
    expect(toMoney(x('1.005'))).toBe('1.01')
    expect(toMoney(x('-1.005'))).toBe('-1.01')
    expect(toMoney(x('-0.001'))).toBe('0.00')
    expect(toFixedExact(x('2.5'), 0)).toBe('3')
  })
})

describe('Unit converter: what the Units tab of Convert used to get wrong', () => {
  const shownAs = (category: string, value: number, from: string, to: string) =>
    formatSig(convertUnit(category, value, from, to), 12).replace(/,/g, '')

  it('gives every digit where the tab gave four', () => {
    expect(shownAs('length', 1, 'mi', 'mm')).toBe('1609344')
    expect(shownAs('length', 12345, 'm', 'm')).toBe('12345')
    expect(shownAs('length', 12345, 'm', 'cm')).toBe('1234500')
    expect(shownAs('mass', 1234.56789, 'lb', 'kg')).toBe('559.990575151')
  })

  it('handles temperatures without stray digits', () => {
    expect(shownAs('temperature', 98.6, 'f', 'c')).toBe('37')
    expect(shownAs('temperature', 273.16, 'k', 'c')).toBe('0.01')
    expect(shownAs('temperature', -40, 'c', 'f')).toMatch(/^[-−]40$/)
    expect(shownAs('temperature', 0, 'c', 'k')).toBe('273.15')
  })

  it('returns to the typed value from every unit and back', () => {
    for (const category of CATEGORIES)
      for (const from of category.units)
        for (const to of category.units) {
          const there = convertUnit(category.id, 12345.678, from.id, to.id)
          expect(convertUnit(category.id, there, to.id, from.id), `${from.id} to ${to.id}`).toBeCloseTo(12345.678, 5)
        }
  })
})

describe('Convert: percent, tax and split', () => {
  it('keeps every digit of a percentage', () => {
    expect(shown(percentOf(x('18'), x('12345678')))).toBe('2222222.04')
    expect(shown(whatPercent(x('180'), x('1000')))).toBe('18')
    expect(shown(percentChange(x('80'), x('100')))).toBe('25')
    expect(() => whatPercent(x('1'), x('0'))).toThrow()
    expect(() => percentChange(x('0'), x('5'))).toThrow()
  })

  it('adds GST to the paisa', () => {
    const { tax, total } = addTax(x('123456789.55'), x('18'))
    expect(toMoney(tax)).toBe('22222222.12')
    expect(toMoney(total)).toBe('145679011.67')
    expect(toMoney(addTax(x('0.25'), x('18')).tax)).toBe('0.05')
    expect(toMoney(addTax(x('12345678901234.56'), x('18')).total)).toBe('14567901103456.78')
  })

  it('takes GST out so the base and the tax always add up to the total', () => {
    const big = extractTax(x('145679011.67'), x('18'))
    expect([big.base, big.tax, big.total].map(toMoney)).toEqual(['123456789.55', '22222222.12', '145679011.67'])
    for (let paise = 1; paise < 2000; paise += 1) {
      const { base, tax, total } = extractTax(divide(exact(paise), exact(100)), exact(100))
      expect(toMoney(add(base, tax))).toBe(toMoney(total))
    }
    expect(() => extractTax(x('100'), x('-100'))).toThrow()
  })

  it('splits a bill and says what the rounded shares miss', () => {
    const short = splitBill(x('100'), x('3'), x('0'))
    expect(toMoney(short.each)).toBe('33.33')
    expect(shown(short.left)).toBe('0.01')
    const over = splitBill(x('200'), x('3'), x('0'))
    expect(toMoney(over.each)).toBe('66.67')
    expect(shown(over.left)).toBe('-0.01')
    expect(shown(splitBill(x('2400'), x('4'), x('10')).left)).toBe('0')
    expect(() => splitBill(x('100'), x('0'), x('0'))).toThrow()
  })
})

describe('the same rounding in the other money and number tools', () => {
  it('unit converter: 12 digits, the smallest decimals kept, and a flag when digits are dropped', () => {
    expect(formatSig(12345678901)).toBe('12,345,678,901')
    expect(formatSig(convertUnit('length', 1, 'm', 'mi'))).toBe('0.000621371192237')
    expect(isRounded(12345678901, 8)).toBe(true)
    expect(isRounded(12345678901, 12)).toBe(false)
    expect(isRounded(1 / 3, 12)).toBe(true)
    expect(isRounded(0.1 + 0.2, 12)).toBe(false)
    expect(isRounded(0.1 + 0.2, 15)).toBe(false)
    expect(isRounded(convertUnit('length', 1, 'mi', 'mm'), 12)).toBe(false)
  })

  it('unit converter: temperatures near an offset stay clean at 12 digits', () => {
    expect(formatSig(convertUnit('temperature', 273.151, 'k', 'c'))).toBe('0.001')
    expect(formatSig(convertUnit('temperature', 32.00018, 'f', 'c'))).toBe('0.0001')
    expect(isRounded(convertUnit('temperature', 273.16, 'k', 'c'), 12)).toBe(false)
  })

  it('exchange: small results keep four figures and a swap can be undone', () => {
    expect(formatAmount(0.0117, 'USD', 'en')).toBe('0.0117 USD')
    expect(formatAmount(0.5, 'USD', 'en')).toBe('0.50 USD')
    expect(formatAmount(1234.5, 'USD', 'en')).toBe('1,234.50 USD')
    expect(formatAmount(1000, 'JPY', 'en')).toBe('1,000 JPY')
    expect(formatAmount(0, 'INR', 'en')).toBe('0.00 INR')
    for (const rate of [83.12, 0.0117, 1.1, 90.4567, 3.6725, 151.23, 0.0066])
      expect(swappedRate(swappedRate(rate))).toBe(rate)
  })

  it('formula tools: billions in full and small unit prices to four figures', () => {
    expect(formatQuantity(1_770_000_000, 2)).toBe('1,770,000,000')
    expect(formatQuantity(3.49 / 750)).toBe('0.004653')
    expect(formatQuantity(0.0469, 2)).toBe('0.05')
    expect(formatQuantity(9e16)).toBe('9.0000e+16')
    const simple = WORKSHOP_FORMULAS.find((formula) => formula.id === 'simple')!
    expect(simple.run({ p: '1500000000', r: '6', t: '3' }).map((row) => row.value)).toEqual([
      '270,000,000',
      '1,770,000,000',
    ])
  })

  it('calculator: long whole numbers and paise survive', () => {
    expect(formatNumber(1234567890124, { group: true })).toBe('1,234,567,890,124')
    expect(formatNumber(12345678901.24)).toBe('12345678901.24')
    expect(formatNumber(1 / 300000, { group: true })).toBe('0.00000333333333333')
    expect(formatNumber(10.1 - 10)).toBe('0.1')
  })
})
