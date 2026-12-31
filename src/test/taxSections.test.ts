import { describe, expect, it } from 'vitest'
import { compareTax, type TaxClaims, type TaxInput } from '../lib/tax'
import { splitDeductions, TAX_ALL } from '../lib/taxSettings'

const person = (claims: Partial<TaxClaims>, more: Partial<TaxInput> = {}) =>
  compareTax({
    gross: 1_500_000,
    salaried: true,
    age: 'below60',
    resident: true,
    basic: 600_000,
    hraReceived: 0,
    rentPaid: 0,
    metro: true,
    oldDeductions: 0,
    claims,
    ...more,
  })
const counted = (result: ReturnType<typeof person>['old']) =>
  Object.fromEntries(result.deductions.map((item) => [item.id, item.counted]))

describe('deductions by section', () => {
  it('stops at the limit of each section', () => {
    const { old } = person({
      c80: 200_000,
      ownNps: 80_000,
      health: 30_000,
      parentsHealth: 60_000,
      homeLoan: 350_000,
      professionalTax: 2_600,
    })
    expect(counted(old)).toEqual({
      c80: 150_000,
      ownNps: 50_000,
      health: 25_000,
      parentsHealth: 25_000,
      homeLoan: 200_000,
      professionalTax: 2_500,
    })
    // 15,00,000 less 50,000 and 4,52,500 is 9,97,500: 12,500 + 99,500 = 1,12,000, and 4% on top.
    expect(old.taxable).toBe(997_500)
    expect(old.total).toBe(116_480)
  })

  it('doubles the health limit from the age of 60, for residents', () => {
    const claims = { health: 60_000, parentsHealth: 60_000 }
    expect(counted(person(claims, { age: 'senior' }).old).health).toBe(50_000)
    expect(counted(person(claims, { age: 'senior', resident: false }).old).health).toBe(25_000)
    expect(counted(person({ ...claims, parentsSenior: true }).old).parentsHealth).toBe(50_000)
  })

  it('counts only the employer’s NPS in the new regime, up to 14% of basic pay', () => {
    const claims = { c80: 150_000, homeLoan: 200_000, employerNps: 100_000 }
    const { old, new: next } = person(claims)
    expect(counted(next)).toEqual({ employerNps: 84_000 })
    expect(next.taxable).toBe(1_500_000 - 75_000 - 84_000)
    expect(counted(old).employerNps).toBe(60_000)
    expect(counted(person({ ...claims, government: true }).old).employerNps).toBe(84_000)
    // Without a salary there is no employer.
    expect(person(claims, { salaried: false }).new.deductions).toEqual([])
  })

  it('never takes off more than the income', () => {
    const { old } = person({ c80: 150_000, ownNps: 50_000 }, { gross: 180_000 })
    expect(old.taxable).toBe(0)
    expect(old.otherDeductions).toBe(130_000)
  })
})

describe('the slab table', () => {
  it('adds up to the slab tax and the taxable income', () => {
    for (const gross of [0, 400_000, 1_275_000, 1_500_000, 3_333_333, 60_000_000]) {
      const result = person({ c80: 90_000 }, { gross })
      for (const side of [result.old, result.new]) {
        const sum = (key: 'amount' | 'tax') => side.slabs.reduce((all, line) => all + line[key], 0)
        expect(sum('amount')).toBeCloseTo(side.taxable, 0)
        expect(Math.round(sum('tax'))).toBe(side.slabTax)
        expect(side.slabTax - side.rebate + side.surcharge + side.cess).toBe(side.total)
      }
    }
    expect(
      person({})
        .new.slabs.slice(0, 5)
        .map(({ rate, amount, tax }) => [rate, amount, Math.round(tax)]),
    ).toEqual([
      [0, 400_000, 0],
      [0.05, 400_000, 20_000],
      [0.1, 400_000, 40_000],
      [0.15, 225_000, 33_750],
      [0.2, 0, 0],
    ])
  })
})

describe('settings saved before the sections', () => {
  it('give the same tax as before', () => {
    expect(splitDeductions({ c80: -1, oldDeductions: 325_000 })).toEqual({ c80: 150_000, oldDeductions: 175_000 })
    expect(splitDeductions({ c80: -1, oldDeductions: 90_000 })).toEqual({ c80: 90_000, oldDeductions: 0 })
    expect(splitDeductions({ c80: 0, oldDeductions: 90_000 })).toEqual({ c80: 0, oldDeductions: 90_000 })
    const s = { ...TAX_ALL, oldDeductions: 325_000 }
    const split = splitDeductions(s)
    expect(person({ c80: split.c80 }, { oldDeductions: split.oldDeductions }).old.total).toBe(
      person({}, { oldDeductions: 325_000 }).old.total,
    )
  })
})
