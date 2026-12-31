import { describe, expect, it } from 'vitest'
import { HABITS_KEY, readHabits, type Habit } from '../lib/habits'
import { mergeLists, undoMerge } from '../lib/savedListFile'

const habit = (days: string[], id = 'a'): Habit => ({ id, name: id, goal: 7, days, created: 1 })

describe('opening a backup of habits', () => {
  it('says so when it ticks days of a habit that is here already, and can take that back', () => {
    const mine = [habit(['2026-12-30']), habit([], 'b')]
    const theirs = [habit(['2026-12-29']), habit([], 'b')]
    const { list, counts } = mergeLists(HABITS_KEY, mine, theirs, readHabits)
    expect(list[0].days).toEqual(['2026-12-29', '2026-12-30'])
    expect(counts).toEqual({ updated: 1, same: 1 })
    expect(undoMerge(list, mine, list)).toEqual(mine)
  })

  it('counts nothing as changed when nothing did', () => {
    const mine = [habit(['2026-12-30'])]
    expect(mergeLists(HABITS_KEY, mine, mine, readHabits).counts).toEqual({ same: 1 })
  })
})
