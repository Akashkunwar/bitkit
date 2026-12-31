import { describe, expect, it } from 'vitest'
import { amountInWords, sip } from '../lib/finance'
import { goalPlan, lumpsum, stepUpSip, withdrawPlan } from '../lib/invest'

describe('investment plans', () => {
  it('a rise of nothing is the plain SIP', () => {
    const plain = sip(10_000, 12, 10)
    const same = stepUpSip(10_000, 0, 12, 10)
    expect(same.value).toBeCloseTo(plain.value, 4)
    expect(same.invested).toBe(plain.invested)
  })

  it('raises the amount once a year', () => {
    const plan = stepUpSip(10_000, 10, 0, 3)
    expect(plan.invested).toBeCloseTo(12 * (10_000 + 11_000 + 12_100), 6)
    expect(plan.value).toBeCloseTo(plan.invested, 6)
    expect(plan.yearly).toHaveLength(3)
  })

  it('grows one sum by the yearly return', () => {
    expect(lumpsum(100_000, 12, 10).value).toBeCloseTo(310_584.82, 1)
    expect(lumpsum(100_000, 12, 2.5).yearly.map((row) => row.year)).toEqual([1, 2, 3])
  })

  it('takes money out at the end of each month', () => {
    const plan = withdrawPlan(500_000, 12_000, 0, 8, 5)
    const i = 0.08 / 12
    const g = (1 + i) ** 60
    expect(plan.emptyAfter).not.toBeNull()
    const small = withdrawPlan(500_000, 5_000, 0, 8, 5)
    expect(small.left).toBeCloseTo(500_000 * g - (5_000 * (g - 1)) / i, 4)
    expect(small.taken).toBe(300_000)
    expect(small.emptyAfter).toBeNull()
  })

  it('says when the money runs out and what would last', () => {
    const plan = withdrawPlan(12_000, 1_000, 0, 0, 2)
    expect(plan.emptyAfter).toBe(12)
    expect(plan.taken).toBe(12_000)
    expect(plan.sustainable).toBeCloseTo(500, 6)
    const exactly = withdrawPlan(500_000, withdrawPlan(500_000, 1, 5, 8, 10).sustainable, 5, 8, 10)
    expect(exactly.left).toBe(0)
    expect(exactly.emptyAfter).toBeNull()
  })

  it('works back from a target', () => {
    const goal = goalPlan(10_000_000, 15, 12, 10, 6)
    expect(goal.needed).toBeCloseTo(10_000_000 * 1.06 ** 15, 2)
    expect(goal.plan.value).toBeCloseTo(goal.needed, 2)
    expect(goal.once * 1.12 ** 15).toBeCloseTo(goal.needed, 2)
  })

  it('refuses nonsense instead of hanging', () => {
    expect(() => stepUpSip(0, 0, 12, 10)).toThrow()
    expect(() => stepUpSip(100, 0, 12, 1e9)).toThrow(/100 years/)
    expect(() => stepUpSip(1e12, 100, 100, 100)).not.toThrow(TypeError)
    expect(() => lumpsum(1e12, 1e6, 100)).toThrow(/any number/)
  })
})

describe('amounts in words', () => {
  it('speak the language of the page', () => {
    expect(amountInWords(1_250_000, 'en-IN')).toBe('12.5 lakh')
    expect(amountInWords(1_250_000, 'en-IN', 'hi')).toBe('12.5 लाख')
    expect(amountInWords(32_000_000, 'en-IN', 'hi')).toBe('3.2 करोड़')
    expect(amountInWords(Infinity, 'en-IN')).toBe('')
  })
})
