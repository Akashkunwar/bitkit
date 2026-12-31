import { GAME_ROSTER, gameLevel, gameRoot, levelName, type BestFormat, type GameInfo } from './roster'
import { joinStats, NO_STATS, readStats, type GameStats } from './stats'
import { showNumber } from '../numberStyle'

/** Turns everything the games keep on this device into one line per game for the statistics page. */

type Pair = readonly [en: string, hi: string]

export type LevelSummary = { id: string; name: Pair | null; stats: GameStats; best: number | null; format: BestFormat }

export type GameSummary = {
  id: string
  info: GameInfo
  stats: GameStats
  best: LevelSummary | null
  /** One entry per level played, or a single one for a game without levels. */
  levels: LevelSummary[]
}

type Read = (key: string) => unknown

const whole = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0)
const fields = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {}

/** Wins and losses some games counted before there was a statistics page. */
function older(id: string, read: Read): Partial<GameStats> {
  if (gameRoot(id) === 'guess') {
    const kept = fields(read(id === 'guess.daily' ? 'guess.stats.daily' : 'guess.stats.free'))
    const won = whole(kept.wins)
    return {
      won,
      lost: Math.max(0, whole(kept.played) - won),
      drawn: 0,
      streak: whole(kept.streak),
      bestStreak: whole(kept.best),
    }
  }
  // These two kept one record for the whole game, but only counted games against the computer.
  if (id === 'pong' || id === 'show') return {}
  const home: Record<string, string> = { 'pong.1p': 'pong', 'show.rival': 'show' }
  const kept = fields(read(`${home[id] ?? id}.record`))
  return { won: whole(kept.win), lost: whole(kept.loss), drawn: whole(kept.draw) }
}

/** The larger of the two counts: from now on both are kept, so adding them would count games twice. */
function withOlder(stats: GameStats, past: Partial<GameStats>): GameStats {
  const won = Math.max(stats.won, past.won ?? 0)
  const lost = Math.max(stats.lost, past.lost ?? 0)
  const drawn = Math.max(stats.drawn, past.drawn ?? 0)
  return {
    ...stats,
    won,
    lost,
    drawn,
    played: Math.max(stats.played, won + lost + drawn),
    streak: Math.max(stats.streak, past.streak ?? 0),
    bestStreak: Math.max(stats.bestStreak, past.bestStreak ?? 0),
  }
}

function bestOf(id: string, read: Read): number | null {
  const [root, level = ''] = id.split('.')
  if (root === 'maze') {
    const time = fields(read('maze.best'))[level]
    return typeof time === 'number' && Number.isFinite(time) ? time : null
  }
  if (root === 'push') return Object.keys(fields(read('push.best'))).length || null
  const best = read(`${id}.best`)
  return typeof best === 'number' && Number.isFinite(best) ? best : null
}

const played = (level: LevelSummary) => level.stats.played > 0 || level.stats.seconds > 0 || level.best !== null

/** Every game with something to show, in the order of the roster. `keys` are the stored names without their prefix. */
export function summarize(keys: string[], read: Read): GameSummary[] {
  const ids = new Map<string, Set<string>>()
  const add = (id: string) => {
    const root = gameRoot(id)
    if (!GAME_ROSTER[root]) return
    ids.set(root, (ids.get(root) ?? new Set()).add(id))
  }
  for (const key of keys) {
    const match = /^([a-z0-9]+(?:\.[a-z0-9]+){0,2})\.(stats|record|best)$/i.exec(key)
    if (match) add(match[1])
    if (key === 'guess.stats.daily') add('guess.daily')
    if (key === 'guess.stats.free') add('guess.free')
    if (key === 'maze.best') for (const level of Object.keys(fields(read('maze.best')))) add(`maze.${level}`)
    if (key === 'pong.record') add('pong.1p')
    if (key === 'show.record') add('show.rival')
  }

  return Object.entries(GAME_ROSTER).flatMap(([root, info]) => {
    const order = Object.keys(info.levels ?? {}).map((part) => (part ? `${root}.${part}` : root))
    const rank = (id: string) => (order.includes(id) ? order.indexOf(id) : order.length)
    const levels = [...(ids.get(root) ?? [])]
      .sort((a, b) => rank(a) - rank(b) || a.localeCompare(b, 'en', { numeric: true }))
      .map((id): LevelSummary => ({
        id,
        name: levelName(id),
        stats: withOlder(readStats(read(`${id}.stats`)), older(id, read)),
        best: bestOf(id, read),
        format: info.levelBest?.[gameLevel(id)] ?? info.best ?? 'number',
      }))
      .filter(played)
    if (!levels.length) return []
    // Bests of different levels cannot be compared, so the card shows the level played last.
    const recent = levels
      .filter((level) => level.best !== null)
      .sort((a, b) => b.stats.last - a.stats.last || b.stats.played - a.stats.played)
    return [{ id: root, info, stats: joinStats(levels.map((level) => level.stats)), best: recent[0] ?? null, levels }]
  })
}

/** All games together. */
export function overall(games: GameSummary[]): GameStats {
  return games.length ? joinStats(games.map((game) => game.stats)) : { ...NO_STATS, runs: [] }
}

/** The stored names that hold one game's counts, times and bests; unfinished games and settings are not among them. */
export function statKeys(root: string, keys: string[]): string[] {
  const extra: Record<string, string[]> = {
    guess: ['guess.stats.daily', 'guess.stats.free'],
    hangman: ['hangman.streak'],
  }
  return keys.filter(
    (key) => (gameRoot(key) === root && /\.(stats|record|best)$/.test(key)) || (extra[root]?.includes(key) ?? false),
  )
}

/** The stored names that hold badges, top ten lists and the names people typed for them. */
export function awardKeys(keys: string[]): string[] {
  return keys.filter((key) => key === 'names' || /\.(badges|top)$/.test(key))
}

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`

/** A stored best the way its own game shows it. */
export function formatBest(value: number, format: BestFormat, hi = false): string {
  switch (format) {
    case 'time':
      return clock(value)
    case 'tenths':
      return `${clock(Math.floor(value / 10))}.${Math.round(value) % 10}`
    case 'percent':
      // Kept in tenths of a percent.
      return `${(value / 10).toFixed(1)}%`
    case 'left':
      // Kept as pegs removed; the label already says "left".
      return String(32 - value)
    case 'money':
      return `$${showNumber(value, { maximumFractionDigits: 2 })}`
    case 'level':
      return hi ? `लेवल ${value}` : `Level ${value}`
    case 'ms':
      return `${value} ms`
    case 'persec':
      // Kept in tenths.
      return hi ? `${(value / 10).toFixed(1)}/सेकंड` : `${(value / 10).toFixed(1)} /s`
    case 'wpm':
      return hi ? `${value} शब्द/मिनट` : `${value} wpm`
    default:
      return showNumber(value)
  }
}

/** Time spent playing, in the two largest units: "3 h 12 min". */
export function formatSpent(seconds: number, hi = false): string {
  const total = Math.max(0, Math.round(seconds))
  if (total < 60) return hi ? `${total} सेकंड` : `${total} s`
  const minutes = Math.floor(total / 60)
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  if (!h) return hi ? `${m} मिनट` : `${m} min`
  if (!m) return hi ? `${h} घंटे` : `${h} h`
  return hi ? `${h} घं ${m} मि` : `${h} h ${m} min`
}
