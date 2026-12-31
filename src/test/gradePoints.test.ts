import { describe, expect, it } from 'vitest'
import {
  cgpaToPercent,
  gpa,
  percentToCgpa,
  PERCENT_RULES,
  shortPoint,
  weightedAverage,
  type Converted,
} from '../lib/figures'

const text = (value: Converted) => (typeof value === 'string' ? value : shortPoint(value))

describe('SGPA and CGPA on the ten-point scale', () => {
  it('weighs every course by its credits', () => {
    // (4 x 9 + 3 x 8 + 2 x 10) / 9 = 80 / 9
    const rows = [
      { credits: '4', points: '9' },
      { credits: '3', points: '8' },
      { credits: '2', points: '10' },
    ]
    expect(weightedAverage(rows, 10)).toEqual({ average: '8.89', credits: 9, counted: 3, weighted: true })
  })

  it('counts a failed course as zero and always shows two decimals', () => {
    const rows = [
      { credits: '4', points: '8' },
      { credits: '4', points: '0' },
    ]
    expect(weightedAverage(rows, 10)).toMatchObject({ average: '4.00' })
  })

  it('averages semesters plainly without credits, and by credits with them', () => {
    const plain = [
      { points: '7', credits: '' },
      { points: '9', credits: '' },
      { points: '', credits: '' },
    ]
    expect(weightedAverage(plain, 10, 'optional')).toMatchObject({ average: '8.00', counted: 2, weighted: false })
    const weighed = [
      { points: '7', credits: '30' },
      { points: '9', credits: '10' },
    ]
    expect(weightedAverage(weighed, 10, 'optional')).toMatchObject({ average: '7.50', credits: 40, weighted: true })
  })

  it('says what is missing instead of guessing', () => {
    const one = (points: string, credits: string) => weightedAverage([{ points, credits }], 10, 'optional')
    expect(one('', '')).toBe('empty')
    expect(one('11', '')).toBe('points')
    expect(one('8,5', '')).toBe('points')
    expect(one('', '4')).toBe('points')
    expect(one('8', '0')).toBe('credits')
    expect(
      weightedAverage(
        [
          { points: '8', credits: '20' },
          { points: '9', credits: '' },
        ],
        10,
        'optional',
      ),
    ).toBe('some-credits')
  })

  it('reads Hindi digits', () => {
    expect(weightedAverage([{ points: '८.५', credits: '४' }], 10)).toMatchObject({ average: '8.50' })
  })

  it('knows every letter of the US scale', () => {
    expect(gpa([{ credits: 3, grade: 'A+' }])).toBe(4)
    expect(gpa([{ credits: 3, grade: 'D+' }])).toBe(1.3)
    expect(gpa([{ credits: 3, grade: 'D-' }])).toBe(0.7)
  })
})

describe('CGPA to percentage', () => {
  it('follows each rule', () => {
    expect(text(cgpaToPercent('8.2', PERCENT_RULES.cbse))).toBe('77.9')
    expect(text(cgpaToPercent('8.2', PERCENT_RULES.ten))).toBe('82')
    expect(text(cgpaToPercent('6.25', PERCENT_RULES.aicte))).toBe('55')
    expect(text(cgpaToPercent('6.75', PERCENT_RULES.aicte))).toBe('60')
    expect(text(cgpaToPercent('8', { minus: '0', times: '7.1', plus: '11' }))).toBe('67.8')
  })

  it('goes back to the same CGPA', () => {
    for (const rule of Object.values(PERCENT_RULES)) {
      const percent = text(cgpaToPercent('7.5', rule))
      expect(text(percentToCgpa(`${percent}%`, rule))).toBe('7.5')
    }
  })

  it('refuses numbers that do not belong on the scale', () => {
    expect(cgpaToPercent('10.1', PERCENT_RULES.ten)).toBe('number')
    expect(cgpaToPercent('', PERCENT_RULES.ten)).toBe('number')
    expect(cgpaToPercent('0.5', PERCENT_RULES.aicte)).toBe('low')
    expect(percentToCgpa('98', PERCENT_RULES.cbse)).toBe('high')
    expect(percentToCgpa('101', PERCENT_RULES.ten)).toBe('number')
    expect(cgpaToPercent('8', { minus: '', times: 'x', plus: '' })).toBe('rule')
    expect(cgpaToPercent('8', { minus: '', times: '0', plus: '' })).toBe('rule')
  })
})
