import { describe, expect, it } from 'vitest'
import { mergePref } from '../lib/backupMerge'
import { calendarMarks, cleanStarts, cycleLength, planCycle, startProblem, STARTS_KEY } from '../lib/cycle'
import { toInput } from '../lib/dates'

const today = new Date(2026, 0, 12)

describe('cycle estimate', () => {
  it('counts back 14 days from the next period, and five more for the fertile window', () => {
    const plan = planCycle(['2026-01-01'], 28, 5, today)!
    const [first, second] = plan.cycles
    expect(plan.day).toBe(12)
    expect(plan.late).toBe(-17)
    expect(toInput(first.fertileFrom)).toBe('2026-01-10')
    expect(toInput(first.ovulation)).toBe('2026-01-15')
    expect(toInput(first.start)).toBe('2026-01-29')
    expect(toInput(first.end)).toBe('2026-02-02')
    expect(toInput(second.start)).toBe('2026-02-26')
    expect(plan.range).toBeNull()
  })

  it('uses the average of logged cycles instead of the typed length', () => {
    const starts = ['2025-10-01', '2025-10-30', '2025-11-29', '2025-12-30']
    expect(cycleLength(starts, 28)).toEqual({ days: 30, from: 3, shortest: 29, longest: 31, skipped: 0 })
    expect(toInput(planCycle(starts, 28, 5, today)!.cycles[0].start)).toBe('2026-01-29')
  })

  it('leaves a missed entry out of the average', () => {
    const length = cycleLength(['2025-09-01', '2025-09-29', '2025-12-01', '2025-12-29'], 30)
    expect(length).toMatchObject({ days: 28, from: 2, skipped: 1 })
    expect(cycleLength(['2025-01-01', '2025-12-29'], 30)).toMatchObject({ days: 30, from: 0, skipped: 1 })
  })

  it('gives a range when past cycles differ', () => {
    const { range } = planCycle(['2025-11-01', '2025-11-27', '2025-12-30'], 28, 5, today)!
    expect(toInput(range!.from)).toBe('2026-01-25')
    expect(toInput(range!.to)).toBe('2026-02-01')
  })

  it('keeps a late period in the plan and on the calendar', () => {
    const starts = ['2025-12-10']
    const late = planCycle(starts, 28, 5, today)!
    expect(late.late).toBe(5)
    expect(late.day).toBe(34)
    expect(late.cycles.slice(0, 2).map((cycle) => toInput(cycle.start))).toEqual(['2026-01-07', '2026-02-04'])
    expect(calendarMarks(starts, late, 5).get('2026-01-07')).toBe('period')
  })

  it('marks today when the period is due today', () => {
    const starts = ['2025-12-15']
    const plan = planCycle(starts, 28, 5, today)!
    expect(plan.late).toBe(0)
    expect(calendarMarks(starts, plan, 5).get('2026-01-12')).toBe('period')
  })

  it('rolls on to the cycle today falls in once a period was probably not written down', () => {
    expect(toInput(planCycle(['2025-11-24'], 28, 5, today)!.cycles[0].start)).toBe('2025-12-22')
    expect(toInput(planCycle(['2025-11-23'], 28, 5, today)!.cycles[0].start)).toBe('2026-01-18')
  })

  it('has nothing to say without a date', () => {
    expect(planCycle([], 28, 5, today)).toBeNull()
  })

  it('stays on the right day through a clock change', () => {
    const plan = planCycle(['2026-03-01'], 28, 5, new Date(2026, 3, 2))!
    expect(plan.day).toBe(33)
    expect(plan.cycles.slice(0, 2).map((cycle) => toInput(cycle.start))).toEqual(['2026-03-29', '2026-04-26'])
  })
})

describe('adding a date', () => {
  it('explains what is wrong with it', () => {
    const starts = ['2026-01-01']
    expect(startProblem('2026-01-13', starts, today)).toBe('future')
    expect(startProblem('2026-01-01', starts, today)).toBe('same')
    expect(startProblem('2026-01-05', starts, today)).toBe('close')
    expect(startProblem('2019-01-05', starts, today)).toBe('old')
    expect(startProblem('2026-02-31', starts, today)).toBe('invalid')
    expect(startProblem('2025-12-03', starts, today)).toBeNull()
    expect(startProblem('2026-01-12', [], today)).toBeNull()
  })

  it('ignores damaged saved values', () => {
    expect(cleanStarts(null)).toEqual([])
    expect(cleanStarts(['2026-01-01', 5, 'x', '2026-02-30', '2025-12-01', '2026-01-01'])).toEqual([
      '2025-12-01',
      '2026-01-01',
    ])
  })
})

describe('calendar', () => {
  it('marks every kind of day, and logged days win', () => {
    const starts = ['2026-01-01']
    const marks = calendarMarks(starts, planCycle(starts, 28, 5, today), 5)
    expect(marks.get('2026-01-01')).toBe('logged')
    expect(marks.get('2026-01-05')).toBe('logged')
    expect(marks.get('2026-01-06')).toBeUndefined()
    expect(marks.get('2026-01-10')).toBe('fertile')
    expect(marks.get('2026-01-15')).toBe('ovulation')
    expect(marks.get('2026-01-16')).toBeUndefined()
    expect(marks.get('2026-02-02')).toBe('period')
  })
})

describe('restoring a backup', () => {
  it('joins the dates from both sides', () => {
    const merged = mergePref(STARTS_KEY, ['2025-12-01'], ['2025-12-01', '2026-01-01'], 'device')
    expect(merged.value).toEqual(['2025-12-01', '2026-01-01'])
  })
})
