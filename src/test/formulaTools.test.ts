import { afterEach, describe, expect, it } from 'vitest'
import { dateFormulas } from '../lib/dateMath'
import { NUMBER_FORMULAS } from '../lib/deskNumbers'
import { copyableValue, formatMoney, readNumber, samplesOf, type Formula } from '../lib/formula'
import { formulasIn } from '../lib/formulaHi'
import { setNumberStyle } from '../lib/numberStyle'
import { PHYSICS_FORMULAS } from '../lib/physics'
import { cupToGrams, WORKSHOP_FORMULAS } from '../lib/workshop'

const DESKS = { numbers: NUMBER_FORMULAS, workshop: WORKSHOP_FORMULAS, physics: PHYSICS_FORMULAS }
const formula = (list: Formula[], id: string) => list.find((item) => item.id === id)!
const run = (id: string, raw: Record<string, string>) => {
  const item = formula(WORKSHOP_FORMULAS, id)
  return Object.fromEntries(item.run({ ...samplesOf(item), ...raw }).map((row) => [row.label, row.value]))
}

afterEach(() => setNumberStyle('auto'))

describe('large amounts of money', () => {
  it('are written in full, in lakhs and crores for India', () => {
    setNumberStyle('indian')
    expect(run('inflation', { amount: '1000000000', rate: '6', years: '10' })['Future cost']).toBe('1,79,08,47,696.54')
    expect(run('save', { goal: '500000000000', rate: '0', years: '5' })['Each month']).toBe('8,33,33,33,333.33')
    setNumberStyle('international')
    expect(run('inflation', { amount: '1000000000', rate: '6', years: '10' })['Future cost']).toBe('1,790,847,696.54')
    expect(run('simple', { p: '20000000000000000', r: '10', t: '1' }).Interest).toBe('2,000,000,000,000,000')
  })

  it('never use powers of ten below a sextillion, in any money row', () => {
    const large = { goal: '9e17', amount: '9e17', p: '9e17', bill: '9e17', start: '1000', end: '9e17', fixed: '9e17' }
    for (const id of ['tip', 'margin', 'roi', 'simple', 'save', 'inflation', 'npv', 'even'])
      for (const [label, value] of Object.entries(run(id, { ...large, initial: '9e17' })))
        if (!/%|Units/.test(label + value)) expect(value, `${id} ${label}`).not.toMatch(/e\+?\d/)
  })

  it('show paise only when there are any', () => {
    expect(formatMoney(98.9)).toBe('98.90')
    expect(formatMoney(100)).toBe('100')
    expect(formatMoney(0.005)).toBe('0.01')
    expect(formatMoney(99.999)).toBe('100')
    expect(formatMoney(-0.001)).toBe('0')
    expect(formatMoney(-12.5)).toBe('-12.50')
    expect(formatMoney(Infinity)).toBe('—')
  })
})

describe('copying a result', () => {
  it('leaves the commas out of a lone number only', () => {
    expect(copyableValue({ label: '', value: '1,79,08,47,696.54' })).toBe('1790847696.54')
    expect(copyableValue({ label: '', value: '-1,234' })).toBe('-1234')
    expect(copyableValue({ label: '', value: '1, 2, 3' })).toBe('1, 2, 3')
    expect(copyableValue({ label: '', value: '1,234 : 12' })).toBe('1,234 : 12')
    expect(copyableValue({ label: '', value: '2 cups\n3 eggs' })).toBe('2 cups\n3 eggs')
  })
})

describe('the phone keyboard', () => {
  it('has letters and signs wherever the example needs them', () => {
    for (const list of [...Object.values(DESKS), dateFormulas('en'), dateFormulas('hi')])
      for (const item of list)
        for (const field of item.fields) {
          if (field.area || field.date || field.options) continue
          const words = !/^-?[\d.,]*$/.test(field.sample ?? '')
          if (words) expect(field.text, `${item.id}/${field.id}`).toBe(true)
        }
    const typed = [...NUMBER_FORMULAS, ...WORKSHOP_FORMULAS].flatMap((item) =>
      item.fields.filter((field) => field.text),
    )
    expect(typed.map((field) => field.id)).toEqual(expect.arrayContaining(['value', 'ingredient', 'unit', 'ps']))
    expect(formula(WORKSHOP_FORMULAS, 'tip').fields.some((field) => field.text)).toBe(false)
  })

  it('reads Hindi digits and Hindi names', () => {
    expect(readNumber('१२,५००.५', 'x')).toBe(12500.5)
    expect(cupToGrams('चीनी', 2)).toBe(400)
    expect(cupToGrams(' Brown  Sugar ', 1)).toBe(220)
    expect(() => cupToGrams('constructor', 1)).toThrow(/Known ingredients/)
  })
})

describe('formula tools in Hindi', () => {
  const hindi = /[\u0900-\u097f]/
  // Signs and letters that are the same in both languages.
  const same = /^(?:[a-z][₁₂]?|n!|nCr|nPr|P[\d.]+|Q[13]|IQR|ROI|NPV|PPI)$/
  const odd = ['', '0', '-1', '-100', '0.5', '5000', 'x', '1/0', 'IIII']

  for (const [desk, list] of Object.entries(DESKS)) {
    it(`${desk}: every word and message`, () => {
      formulasIn('hi', list).forEach((item, index) => {
        const names = [
          item.label,
          item.hint,
          ...item.fields.flatMap((f) => [f.label, ...(f.options ?? []).map((o) => o.label)]),
        ]
        const samples = samplesOf(item)
        const tries = [samples]
        for (const field of item.fields)
          for (const value of [...odd, ...(field.options ?? []).map((option) => option.value)])
            tries.push({ ...samples, [field.id]: value })
        for (const raw of tries) {
          try {
            names.push(...item.run(raw).map((row) => row.label))
          } catch (error) {
            const text = (error as Error).message
            expect(text, item.id).toMatch(hindi)
            expect(text.replace(/“.*”|: [a-z, ]+।/, ''), item.id).not.toMatch(/[a-z]{3}/)
          }
        }
        for (const text of names) if (!same.test(text)) expect(text, item.id).toMatch(hindi)
        const plain = list[index]
        expect(item.run(samples).map((row) => copyableValue(row))).toHaveLength(plain.run(samples).length)
      })
    })
  }

  it('leaves English alone', () => expect(formulasIn('en', NUMBER_FORMULAS)).toBe(NUMBER_FORMULAS))
})
