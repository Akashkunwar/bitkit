/** Per-game numbers kept on this device: how many, how many won, streaks and time. */

/** 'done' is a finished run with nothing to win; 'none' is played but not counted for anyone (two players). */
export type GameResult = 'win' | 'loss' | 'draw' | 'done' | 'none'

export type GameRun = { at: number; result: GameResult; score: number | null; seconds: number }

export type GameStats = {
  played: number
  won: number
  lost: number
  drawn: number
  /** Wins in a row right now, and the longest such run. */
  streak: number
  bestStreak: number
  /** Seconds spent playing, unfinished games included. */
  seconds: number
  /** When it was last played, or 0. */
  last: number
  /** The latest runs, newest last. */
  runs: GameRun[]
}

export const RUNS_KEPT = 50

export const NO_STATS: GameStats = {
  played: 0,
  won: 0,
  lost: 0,
  drawn: 0,
  streak: 0,
  bestStreak: 0,
  seconds: 0,
  last: 0,
  runs: [],
}

const count = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0

const RESULTS: GameResult[] = ['win', 'loss', 'draw', 'done', 'none']

/** Reads what was stored, field by field, so one bad value never loses the rest. */
export function readStats(raw: unknown): GameStats {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return { ...NO_STATS, runs: [] }
  const from = raw as Record<string, unknown>
  const runs = Array.isArray(from.runs) ? from.runs : []
  const streak = count(from.streak)
  return {
    played: Math.max(count(from.played), count(from.won) + count(from.lost) + count(from.drawn)),
    won: count(from.won),
    lost: count(from.lost),
    drawn: count(from.drawn),
    streak,
    bestStreak: Math.max(streak, count(from.bestStreak)),
    seconds: count(from.seconds),
    last: count(from.last),
    runs: runs
      .filter(
        (run): run is GameRun =>
          typeof run === 'object' && run !== null && RESULTS.includes(run.result) && count(run.at) > 0,
      )
      .map((run) => ({
        at: count(run.at),
        result: run.result,
        score: typeof run.score === 'number' && Number.isFinite(run.score) ? run.score : null,
        seconds: count(run.seconds),
      }))
      .slice(-RUNS_KEPT),
  }
}

/** Adds a finished run. Its time was already counted by `addTime` as it was played. */
export function addRun(stats: GameStats, run: GameRun): GameStats {
  const streak =
    run.result === 'win' ? stats.streak + 1 : run.result === 'done' || run.result === 'none' ? stats.streak : 0
  return {
    ...stats,
    played: stats.played + 1,
    won: stats.won + (run.result === 'win' ? 1 : 0),
    lost: stats.lost + (run.result === 'loss' ? 1 : 0),
    drawn: stats.drawn + (run.result === 'draw' ? 1 : 0),
    streak,
    bestStreak: Math.max(stats.bestStreak, streak),
    last: Math.max(stats.last, run.at),
    runs: [...stats.runs, run].slice(-RUNS_KEPT),
  }
}

export function addTime(stats: GameStats, seconds: number, at: number): GameStats {
  if (!(seconds > 0)) return stats
  return { ...stats, seconds: stats.seconds + Math.round(seconds), last: Math.max(stats.last, at) }
}

/** Adds up the levels of one game. The current streak is that of the level played last. */
export function joinStats(parts: GameStats[]): GameStats {
  const out = { ...NO_STATS, runs: [] as GameRun[] }
  let latest = -1
  for (const part of parts) {
    out.played += part.played
    out.won += part.won
    out.lost += part.lost
    out.drawn += part.drawn
    out.seconds += part.seconds
    out.bestStreak = Math.max(out.bestStreak, part.bestStreak)
    if (part.last > latest) {
      latest = part.last
      out.streak = part.streak
    }
    out.last = Math.max(out.last, part.last)
    out.runs = out.runs.concat(part.runs)
  }
  out.runs = out.runs.sort((a, b) => a.at - b.at).slice(-RUNS_KEPT)
  return out
}

/** Share of decided games that were won, 0 to 100, or null before any was decided. */
export function winRate(stats: Pick<GameStats, 'won' | 'lost' | 'drawn'>): number | null {
  const decided = stats.won + stats.lost + stats.drawn
  return decided ? Math.round((stats.won / decided) * 100) : null
}
