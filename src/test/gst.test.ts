import { describe, expect, it } from 'vitest'
import { add, exact, toMoney } from '../lib/exact'
import { gstBill, readAmount, readRate, rupees } from '../lib/gst'

const bill = (amount: string, rate: string, inside = false, sameState = true) => {
  const { base, tax, total, half } = gstBill(readAmount(amount)!, readRate(rate)!, { inside, sameState })
  return [base, tax, total, half].map((value) => value && toMoney(value))
}

describe('GST', () => {
  it('adds it, and splits it in two inside a state', () => {
    expect(bill('1000', '18')).toEqual(['1000.00', '180.00', '1180.00', '90.00'])
    expect(bill('1000', '18', false, false)).toEqual(['1000.00', '180.00', '1180.00', null])
    expect(bill('2,499', '5')).toEqual(['2499.00', '124.96', '2623.96', '62.48'])
  })

  it('takes it out of a price that has it', () => {
    expect(bill('1180', '18', true)).toEqual(['1000.00', '180.00', '1180.00', '90.00'])
    expect(bill('1180', '18', true, false)).toEqual(['1000.00', '180.00', '1180.00', null])
    expect(bill('100', '0', true)).toEqual(['100.00', '0.00', '100.00', '0.00'])
  })

  it('always adds up to the last paisa', () => {
    for (let paise = 1; paise < 700; paise += 1) {
      for (const rate of ['0.25', '3', '5', '18', '40', '33.3']) {
        for (const inside of [true, false]) {
          for (const sameState of [true, false]) {
            const got = gstBill(exact(paise / 100), readRate(rate)!, { inside, sameState })
            expect(toMoney(add(got.base, got.tax))).toBe(toMoney(got.total))
            if (got.half) expect(toMoney(add(got.half, got.half))).toBe(toMoney(got.tax))
          }
        }
      }
    }
  })

  it('reads amounts as people type them, and refuses what it cannot be sure of', () => {
    const read = (text: string) => {
      const value = readAmount(text)
      return value && toMoney(value)
    }
    expect(read('1,00,000')).toBe('100000.00')
    expect(read('₹ 1,234.5')).toBe('1234.50')
    expect(read('Rs. 99')).toBe('99.00')
    expect(read('१२०')).toBe('120.00')
    for (const wrong of ['', '12,5', '-5', 'ten', '1e9', '1 000']) expect(read(wrong), wrong).toBeNull()
    expect(readRate('18%')).not.toBeNull()
    for (const wrong of ['101', '-1', '']) expect(readRate(wrong), wrong).toBeNull()
  })

  it('writes rupees the Indian way', () => {
    expect(rupees(readAmount('1234567.5')!)).toBe('₹12,34,567.50')
    expect(rupees(exact(0))).toBe('₹0.00')
    expect(rupees(exact(999))).toBe('₹999.00')
    expect(rupees(exact(1000))).toBe('₹1,000.00')
  })
})
