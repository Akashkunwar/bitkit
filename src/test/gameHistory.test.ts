import { describe, expect, it } from 'vitest'
import { lastResults, scoredRuns, trendOf } from '../lib/games/history'
import type { GameRun } from '../lib/games/stats'

const run = (result: GameRun['result'], score: number | null = null): GameRun => ({ at: 1, result, score, seconds: 5 })

describe('past results', () => {
  it('draws no trend from fewer than two scores', () => {
    expect(trendOf([], false)).toBeNull()
    expect(trendOf([4], false)).toBeNull()
  })

  it('puts better results higher and marks the first best one', () => {
    const trend = trendOf([2, 10, 6, 10], false)!
    expect(trend.points.map((point) => point.y)).toEqual([0, 1, 0.5, 1])
    expect(trend.points.map((point) => point.x)).toEqual([0, 1 / 3, 2 / 3, 1])
    expect(trend.best).toBe(1)
  })

  it('turns the line over where a smaller number is better', () => {
    const trend = trendOf([90, 60, 75], true)!
    expect(trend.points.map((point) => point.y)).toEqual([0, 1, 0.5])
    expect(trend.best).toBe(1)
  })

  it('draws equal scores as a level line in the middle', () => {
    expect(trendOf([3, 3], false)!.points.map((point) => point.y)).toEqual([0.5, 0.5])
    expect(trendOf([3, 3], true)!.points.map((point) => point.y)).toEqual([0.5, 0.5])
  })

  it('keeps only scored runs, and only games won, lost or drawn', () => {
    const runs = [run('win'), run('done', 0), run('loss'), run('none'), run('draw')]
    expect(scoredRuns(runs).map((one) => one.score)).toEqual([0])
    expect(lastResults(runs, 2)).toEqual(['loss', 'draw'])
  })
})
