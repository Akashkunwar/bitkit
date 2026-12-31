import type { GameResult, GameRun } from './stats'

/** Past results of one game or level, for the small trend on the result screen and the list behind it. */

export type ScoredRun = GameRun & { score: number }

export const scoredRuns = (runs: GameRun[]): ScoredRun[] => runs.filter((run): run is ScoredRun => run.score !== null)

/** Games against someone, or puzzles without a number: how the last ones went, newest last. */
export function lastResults(runs: GameRun[], count: number): Exclude<GameResult, 'none' | 'done'>[] {
  return runs
    .map((run) => run.result)
    .filter((result): result is 'win' | 'loss' | 'draw' => result === 'win' || result === 'loss' || result === 'draw')
    .slice(-count)
}

export type Trend = {
  /** 0 to 1 across, 0 to 1 up. Better is always higher, also where a smaller number is the better one. */
  points: { x: number; y: number }[]
  /** Which point is the best one. The first of equals: that is when it was reached. */
  best: number
}

/** Places scores on a small line. Null for fewer than two: one dot is not a trend. */
export function trendOf(scores: number[], lowerIsBetter: boolean): Trend | null {
  if (scores.length < 2) return null
  const low = Math.min(...scores)
  const high = Math.max(...scores)
  const span = high - low
  return {
    points: scores.map((score, index) => {
      const up = span ? (score - low) / span : 0.5
      return { x: index / (scores.length - 1), y: lowerIsBetter && span ? 1 - up : up }
    }),
    best: scores.indexOf(lowerIsBetter ? low : high),
  }
}
