import { describe, expect, it } from 'vitest'
import { fitText, savedSize } from '../lib/photoEdit'

describe('photo editor, what fits', () => {
  it('says the size that is saved, sides in proportion', () => {
    expect(savedSize({ width: 600, height: 400 })).toEqual({ width: 600, height: 400 })
    // Cutting each side at the limit would say 8192 × 6826.
    expect(savedSize({ width: 10922, height: 6826 })).toEqual({ width: 8192, height: 5120 })
    expect(savedSize({ width: 90000, height: 2 })).toEqual({ width: 8192, height: 1 })
  })

  it('makes the letters of a long text smaller until all of it is on the picture', () => {
    const measure = (line: string, height: number) => line.length * height * 0.5
    expect(fitText('short', 400, 300, 40, measure)).toEqual({ lines: ['short'], height: 40 })
    const text = 'a rather long text for one picture '.repeat(20).trim()
    const { lines, height } = fitText(text, 400, 300, 40, measure)
    expect(height).toBeLessThan(40)
    expect(height).toBeGreaterThan(8)
    expect(lines.length * height * 1.3).toBeLessThanOrEqual(300)
    expect(lines.join(' ')).toBe(text)
  })

  it('ends even when nothing helps', () => {
    expect(fitText('x\n'.repeat(500), 10, 5, 30, () => 1).height).toBe(1)
  })
})
