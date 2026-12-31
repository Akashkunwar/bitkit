import { describe, expect, it } from 'vitest'
import { isPrivate } from '../lib/deviceData'
import { keepAnswers, PROGRESS_KEY, type KeptForm } from '../tools/forms/useFormProgress'

const DAY = 86_400_000
const now = Date.UTC(2026, 11, 1)
const kept = (id: string, at: number): KeptForm => ({ id, name: `${id}.pdf`, at, values: { a: '1' } })

describe('answers of a form kept on the device', () => {
  it('stores the answers only, not the open PDF', () => {
    // A function cannot be stored, and an open PDF is full of them.
    const open = { id: 'x', name: 'x.pdf', doc: { getPage: () => null } }
    const list = keepAnswers([], open, { name: 'आशा राव' }, now)
    expect(structuredClone(list)).toEqual([{ id: 'x', name: 'x.pdf', at: now, values: { name: 'आशा राव' } }])
  })

  it('replaces the earlier answers, and drops them when nothing is filled in', () => {
    const list = [kept('x', now - DAY), kept('y', now - DAY)]
    expect(keepAnswers(list, { id: 'x', name: 'x.pdf' }, { a: '2' }, now).map(({ id }) => id)).toEqual(['x', 'y'])
    expect(keepAnswers(list, { id: 'x', name: 'x.pdf' }, {}, now).map(({ id }) => id)).toEqual(['y'])
  })

  it('forgets forms after 90 days and holds no more than 20', () => {
    const list = [kept('new', now - 89 * DAY), kept('old', now - 91 * DAY)]
    expect(keepAnswers(list, { id: 'x', name: 'x' }, {}, now).map(({ id }) => id)).toEqual(['new'])
    const many = Array.from({ length: 30 }, (_, i) => kept(`f${i}`, now))
    expect(keepAnswers(many, { id: 'x', name: 'x' }, { a: '1' }, now)).toHaveLength(20)
  })

  it('is left out of a plain backup', () => {
    expect(isPrivate(PROGRESS_KEY, [])).toBe(true)
  })
})
