import { describe, expect, it } from 'vitest'
import { compareTax, isMetro, type TaxInput } from '../lib/tax'

const person = (gross: number, more: Partial<TaxInput> = {}): TaxInput => ({
  gross,
  salaried: false,
  age: 'below60',
  resident: true,
  basic: 0,
  hraReceived: 0,
  rentPaid: 0,
  metro: false,
  oldDeductions: 0,
  ...more,
})

describe('surcharge with marginal relief', () => {
  it('rises by no more than the income above the line', () => {
    expect(compareTax(person(5_010_000)).new.total).toBe(1_133_600)
    expect(compareTax(person(10_000_001)).new.total).toBe(2_951_521)
  })

  it('never lets one more rupee cost more than a few rupees', () => {
    for (const line of [5_000_000, 10_000_000, 20_000_000, 50_000_000]) {
      const at = compareTax(person(line))
      const above = compareTax(person(line + 1))
      for (const regime of ['old', 'new'] as const) {
        expect(above[regime].total - at[regime].total, `${regime} ${line}`).toBeLessThanOrEqual(3)
        expect(above[regime].total).toBeGreaterThanOrEqual(at[regime].total)
      }
    }
  })

  it('stops once the full surcharge is the smaller one', () => {
    const far = compareTax(person(7_500_000)).new
    expect(far.relief).toBe(0)
    expect(far.surcharge).toBe(Math.round((far.slabTax * 10) / 100))
    // The old regime goes up to 37%, the new one stops at 25%.
    const top = compareTax(person(100_000_000))
    expect(top.old.surcharge / top.old.slabTax).toBeCloseTo(0.37, 6)
    expect(top.new.surcharge / top.new.slabTax).toBeCloseTo(0.25, 6)
  })
})

describe('older people', () => {
  it('get the higher limit only when resident', () => {
    expect(compareTax(person(500_000, { age: 'super' })).old.total).toBe(0)
    expect(compareTax(person(500_000, { age: 'super', resident: false })).old.total).toBe(13_000)
    expect(compareTax(person(500_000, { age: 'senior', resident: false })).old.total).toBe(13_000)
    expect(compareTax(person(800_000, { age: 'senior' })).old.slabTax).toBe(70_000)
  })
})

describe('cities for house rent', () => {
  it('has four more from the tax year 2026-27', () => {
    expect(isMetro('first', '2025-26')).toBe(true)
    expect(isMetro('added', '2025-26')).toBe(false)
    expect(isMetro('added', '2026-27')).toBe(true)
    expect(isMetro('other', '2026-27')).toBe(false)
  })
})
