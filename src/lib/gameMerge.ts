import { GAME_ROSTER, gameLevel, gameRoot } from './games/roster'
import { addScore, countsWins, readNames, readTop, sameName, type TopEntry } from './games/topTen'

/**
 * How a game's saved number, tally or half-finished game joins the one on this
 * device. The better or further one always wins, so nobody is asked about it.
 */

export const GAME_PREFIX = 'bitkit.game.'

type Obj = Record<string, unknown>

const isObject = (value: unknown): value is Obj => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const num = (value: unknown): number => (isNumber(value) ? value : 0)

/** Counted moves and guesses. Times are known by their format. */
const FEWEST = new Set(['memory', 'master'])

/** Whether a smaller best is the better one. `id` is what the game passes to GameShell, such as `mines.expert`. */
export function lowerIsBetter(id: string): boolean {
  const root = gameRoot(id)
  const info = GAME_ROSTER[root]
  const format = info?.levelBest?.[gameLevel(id)] ?? info?.best
  return FEWEST.has(root) || ['time', 'tenths', 'ms'].includes(format ?? '')
}

/** Splits `mines.expert.best` into the game and what is being kept. */
function partsOf(key: string): { id: string; what: string } {
  const name = key.slice(GAME_PREFIX.length)
  // The word game keeps its tallies as guess.stats.daily and guess.stats.free.
  if (name.startsWith('guess.stats.')) return { id: name, what: 'stats' }
  const at = name.lastIndexOf('.')
  return { id: name.slice(0, at), what: name.slice(at + 1) }
}

/** The larger of two, by the first measure that tells them apart. */
function further(mine: Obj, theirs: Obj, measures: ((value: Obj) => number)[]): Obj {
  for (const measure of measures) {
    const gap = measure(theirs) - measure(mine)
    if (gap) return gap > 0 ? theirs : mine
  }
  return mine
}

const played = (value: Obj) => num(value.played)
const rounds = (value: Obj) => num(value.win) + num(value.loss) + num(value.draw)

/** False for a value the game could not read. */
export function rightGameShape(key: string, value: unknown): boolean {
  const { what } = partsOf(key)
  if (what === 'best') return isNumber(value) || (isObject(value) && Object.values(value).every(isNumber))
  if (what === 'stats' || what === 'record') return isObject(value)
  if (what === 'saved') return isObject(value) && isNumber(value.at)
  if (what === 'badges') return isObject(value)
  if (what === 'matches' || what === 'top' || what === 'names') return Array.isArray(value)
  return value !== undefined
}

/**
 * Two top tens as one. Scores that are on both devices count once. Where the
 * list counts wins, a name keeps the larger count: adding them up would count
 * the same games twice each time a backup is read.
 */
function mergeTop(id: string, mine: unknown, theirs: unknown): TopEntry[] {
  const lower = lowerIsBetter(id)
  const here = readTop(mine, lower)
  const there = readTop(theirs, lower)
  if (countsWins(id)) {
    const joined = [...here]
    for (const entry of there) {
      const at = joined.findIndex((other) => sameName(other.name, entry.name))
      if (at < 0) joined.push(entry)
      else if (entry.score > joined[at].score) joined[at] = { ...entry, name: joined[at].name }
    }
    return readTop(joined, false)
  }
  return there
    .filter((entry) => !here.some((own) => own.at === entry.at && own.score === entry.score))
    .reduce((list, entry) => addScore(list, entry, lower), here)
}

/** Which of the two to keep. Anything that is only a choice, such as the level, stays as it is on this device. */
export function mergeGameValue(key: string, mine: unknown, theirs: unknown): unknown {
  if (!rightGameShape(key, mine)) return theirs
  const { id, what } = partsOf(key)
  if (what === 'top') return mergeTop(id, mine, theirs)
  if (what === 'names') return readNames([...readNames(mine), ...readNames(theirs)])
  if (what === 'badges' && isObject(mine) && isObject(theirs)) {
    // Every badge from both, each with the day it was first earned.
    const all = { ...theirs, ...mine }
    for (const badge of Object.keys(theirs)) all[badge] = Math.min(num(all[badge]), num(theirs[badge]))
    return all
  }
  if (what === 'best') {
    if (isNumber(mine) && isNumber(theirs)) return lowerIsBetter(id) ? Math.min(mine, theirs) : Math.max(mine, theirs)
    if (!isObject(mine) || !isObject(theirs)) return mine
    // One best for each size or level: fewest seconds in the maze, fewest moves in the crate puzzle.
    const all = { ...theirs, ...mine }
    for (const level of Object.keys(theirs)) all[level] = Math.min(num(theirs[level]), num(all[level]))
    return all
  }
  if (isObject(mine) && isObject(theirs)) {
    if (what === 'stats') {
      const kept = further(mine, theirs, [played, (value) => num(value.seconds)])
      return isNumber(mine.bestStreak) || isNumber(theirs.bestStreak)
        ? { ...kept, bestStreak: Math.max(num(mine.bestStreak), num(theirs.bestStreak)) }
        : kept
    }
    if (what === 'record') return further(mine, theirs, [rounds])
    if (what === 'saved') return further(mine, theirs, [(value) => num(value.at)])
    if (what === 'daily') {
      const guesses = (value: Obj) => (Array.isArray(value.guesses) ? value.guesses.length : 0)
      return further(mine, theirs, [(value) => num(value.day), guesses])
    }
  }
  // Games by link: both devices' lists, and the further one of a game that is on both.
  if (what === 'matches' && Array.isArray(mine) && Array.isArray(theirs)) {
    const games = new Map<unknown, Obj>()
    for (const game of [...theirs, ...mine].filter(isObject)) {
      const known = games.get(game.match)
      const length = (value: Obj) => (Array.isArray(value.moves) ? value.moves.length : 0)
      if (!known || length(game) >= length(known)) games.set(game.match, game)
    }
    return [...games.values()].sort((a, b) => num(b.at) - num(a.at))
  }
  if ((what === 'unlocked' || what === 'farthest') && isNumber(mine) && isNumber(theirs)) return Math.max(mine, theirs)
  return mine
}
