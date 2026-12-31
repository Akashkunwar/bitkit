import { afterEach, describe, expect, it } from 'vitest'
import { calcMessage, calculate } from '../lib/calc'
import { packExact, showOutcome, tryWorkOut, unpackExact, workOut } from '../lib/calcExact'
import { setNumberStyle } from '../lib/numberStyle'

const shown = (sum: string, options = {}) => showOutcome(workOut(sum), options).text

afterEach(() => setNumberStyle('auto'))

describe('the e key', () => {
  it('is Euler’s number even before a plus or a minus', () => {
    expect(calculate('2ℯ+3')).toBeCloseTo(2 * Math.E + 3, 12)
    expect(calculate('2ℯ-3')).toBeCloseTo(2 * Math.E - 3, 12)
    expect(calculate('2ℯ3')).toBeCloseTo(6 * Math.E, 12)
    expect(calculate('ℯ^2')).toBeCloseTo(Math.E ** 2, 12)
    expect(calculate('ln(ℯ)')).toBe(1)
  })

  it('leaves a typed 2e+3 as two thousand', () => {
    expect(calculate('2e+3')).toBe(2000)
    expect(calculate('1.5e-3')).toBe(0.0015)
  })
})

describe('percent in words', () => {
  it('reads “of” and “off”', () => {
    expect(calculate('10% of 200')).toBe(20)
    expect(calculate('10% OF 200 + 5')).toBe(25)
    expect(calculate('200 + 10% of 50')).toBe(205)
    expect(calculate('1/2 of 30')).toBe(15)
    expect(calculate('10% off 200')).toBe(180)
    expect(calculate('200 का 10%')).toBe(20)
    expect(calculate('२०० का १०%')).toBe(20)
  })

  it('explains a stray “of” and “off”', () => {
    expect(() => calculate('of 200')).toThrow(/of/)
    expect(() => calculate('10 off 200')).toThrow(/after a percent/)
    expect(() => calculate('10% of')).toThrow(/too early/)
  })
})

describe('commas', () => {
  it('group digits in both styles, and separate values inside a function', () => {
    expect(calculate('1,234.5 + 1')).toBe(1235.5)
    expect(calculate('12,34,567 * 2')).toBe(2469134)
    expect(calculate('max(1,200)')).toBe(200)
    expect(calculate('round(3.14159, 2)')).toBe(3.14)
    expect(calculate('(1,200) + 1')).toBe(1201)
    expect(() => calculate('1,2')).toThrow(/comma/)
  })
})

describe('writing as in books', () => {
  it('knows bars, sin² and sin 2π', () => {
    expect(calculate('|-3| + 2|1-5|')).toBe(11)
    expect(calculate('||-3|-5|')).toBe(2)
    expect(calculate('sin^2(30)')).toBeCloseTo(0.25, 12)
    expect(calculate('sin^-1(1)')).toBeCloseTo(90, 12)
    expect(calculate('sin 2π', { angle: 'rad' })).toBe(0)
    expect(calculate('sin 30 cos 60')).toBeCloseTo(0.25, 12)
    expect(calculate('ans3', { ans: 5 })).toBe(15)
  })
})

describe('exact answers', () => {
  it('keeps every digit of a long product', () => {
    expect(shown('123456789 × 987654321')).toBe('121932631112635269')
    expect(shown('2^64')).toBe('18446744073709551616')
    expect(shown('25!/23!')).toBe('600')
    expect(shown('200!/198!')).toBe('39800')
    expect(shown('nCr(60, 30)')).toBe('118264581564861424')
    expect(shown('0.1+0.2')).toBe('0.3')
    expect(shown('1/3*3')).toBe('1')
    expect(shown('10 mod 3')).toBe('1')
    expect(shown('-7 mod 3')).toBe('2')
    expect(shown('sqrt(144)/5')).toBe('2.4')
  })

  it('groups long answers in lakhs or in millions', () => {
    setNumberStyle('indian')
    expect(shown('123456789 × 987654321', { group: true })).toBe('1,21,93,26,31,11,26,35,269')
    expect(shown('1234567.25', { group: true })).toBe('12,34,567.25')
    setNumberStyle('international')
    expect(shown('123456789 × 987654321', { group: true })).toBe('121,932,631,112,635,269')
  })

  it('shortens a very long whole number and offers all of it', () => {
    const outcome = workOut('100!')
    const short = showOutcome(outcome)
    expect(short).toEqual({ text: '9.33262154439e157', rounded: true, more: 158 })
    const all = showOutcome(outcome, { full: true })
    expect(all.text).toHaveLength(158)
    expect(all.text.startsWith('93326215443944152681')).toBe(true)
    expect(all.rounded).toBe(false)
  })

  it('says when an answer goes on', () => {
    expect(showOutcome(workOut('1/3'))).toEqual({ text: '0.333333333333', rounded: true, more: 0 })
    expect(shown('1/3', { full: true })).toBe(`0.${'3'.repeat(40)}`)
    expect(showOutcome(workOut('√2')).rounded).toBe(true)
    expect(shown('√2', { full: true })).toBe('1.4142135623731')
    expect(showOutcome(workOut('sin 30'))).toEqual({ text: '0.5', rounded: false, more: null })
  })

  it('goes on from an exact previous answer', () => {
    const third = workOut('1/3')
    expect(showOutcome(workOut('ans*3', { ans: third.value, ansExact: third.exact })).text).toBe('1')
    expect(unpackExact(packExact(third.exact))).toEqual(third.exact)
    expect(unpackExact('1/0')).toBeNull()
    expect(unpackExact({})).toBeNull()
  })

  it('agrees with the ordinary calculator', () => {
    const sums = ['200 + 10%', '200 - 12.5%', '2^-3', '(-2)^3', 'round(-2.5)', 'round(1234.567, -2)', 'floor(-2.5)']
    sums.push('ceil(2.1)', 'min(3, 1/2, 2)', 'max(1, 7/3)', 'gcd(12, 18, 27)', 'lcm(4, 6)', 'lcm(0, 0)', 'pow(3, 4)')
    sums.push('abs(-4.5)', 'sign(-3)', 'nPr(5, 2)', 'fact(6)', '7.5 mod 2', '1e3 + 1', '50%', '-2^2')
    for (const sum of sums) expect(workOut(sum).value, sum).toBeCloseTo(calculate(sum), 10)
  })

  it('does not freeze or lie on enormous sums', () => {
    const start = performance.now()
    for (const sum of ['9^9^9', '99999999!', '1000!^50', '10^9999*10^9999']) expect(tryWorkOut(sum)).toBeNull()
    expect(() => workOut('9^9^9')).toThrow(/too large/)
    expect(performance.now() - start).toBeLessThan(1500)
    expect(shown('1000!', { full: true })).toHaveLength(2568)
  })
})

describe('messages', () => {
  it('come in Hindi too', () => {
    for (const sum of [
      '',
      '1/0',
      '2+',
      ')',
      'foo(2)',
      'sqrt(-1)',
      '2 $ 3',
      '(1 2',
      'max()',
      'ncr(1.5, 2)',
      'sin(1, 2)',
      '9^9^9',
    ]) {
      try {
        workOut(sum)
        if (sum !== '(1 2') expect.unreachable(sum)
      } catch (error) {
        expect(calcMessage(error, 'hi'), sum).toMatch(/[\u0900-\u097f]/)
        expect(calcMessage(error, 'en'), sum).not.toMatch(/[\u0900-\u097f]/)
      }
    }
  })
})
