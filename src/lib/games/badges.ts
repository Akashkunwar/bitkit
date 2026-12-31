import { dailyStreak, readDailyLog } from './daily'
import { formatBest, summarize, type GameSummary, type LevelSummary } from './summary'
import { GAME_ROSTER, gameRoot, levelName } from './roster'
import type { GameResult } from './stats'

/**
 * Badges: a few goals for each game beyond a best score. Most are read from
 * the numbers a game keeps anyway, so scores from before badges existed
 * count too. Only a few need the run that just ended, such as winning
 * without a hint. A badge once earned stays, also when a best is cleared.
 */

type Pair = readonly [en: string, hi: string]

/** What the run that just ended was like. */
export type BadgeRun = {
  /** The full id the game was played under, such as `sudoku.hard`. */
  id: string
  result: GameResult
  /** Played to its good end: the board solved, the last stage cleared. False for a run that skipped stages. */
  cleared: boolean
  /** How many hints were taken, or null for a game that does not count them. */
  hints: number | null
}

export type BadgeFacts = {
  /** The stored numbers of this game; nothing before the first one is finished. */
  game: GameSummary | undefined
  /** Null when only looking at what is stored. */
  run: BadgeRun | null
  /** The longest row of daily boards finished. */
  days: number
}

export type Badge = { id: string; name: Pair; how: Pair; got: (facts: BadgeFacts) => boolean }

const level = (facts: BadgeFacts, part: string): LevelSummary | undefined =>
  facts.game?.levels.find((entry) => entry.id === (part ? `${facts.game?.id}.${part}` : facts.game?.id))

/** The best numbers of every level, for games where all levels count the same way. */
const bests = (facts: BadgeFacts): number[] =>
  (facts.game?.levels ?? []).flatMap((entry) => (entry.best === null ? [] : [entry.best]))

const TIER_NAMES: Pair[] = [
  ['Bronze', 'कांस्य'],
  ['Silver', 'रजत'],
  ['Gold', 'स्वर्ण'],
]

/** Three scores to reach in one game. */
function tiers(root: string, steps: readonly [number, number, number], lower = false): Badge[] {
  const format = GAME_ROSTER[root]?.best ?? 'number'
  return steps.map((step, index) => ({
    id: ['bronze', 'silver', 'gold'][index],
    name: TIER_NAMES[index],
    how: lower
      ? [`Finish with ${formatBest(step, format)} or better`, `${formatBest(step, format, true)} या उससे अच्छा करें`]
      : [`Reach ${formatBest(step, format)} in one game`, `एक खेल में ${formatBest(step, format, true)} तक पहुँचें`],
    got: (facts) => bests(facts).some((best) => (lower ? best <= step : best >= step)),
  }))
}

/** Win on one level, or solve one size. */
function won(root: string, part: string, verb: 'beat' | 'solve'): Badge {
  const [en, hi] = levelName(part ? `${root}.${part}` : root) ?? ['', '']
  return {
    id: `won-${part || 'free'}`,
    name: verb === 'beat' ? [`${en} beaten`, `${hi} को हराया`] : [`${en} solved`, `${hi} पूरा`],
    how: verb === 'beat' ? [`Win on ${en}`, `${hi} पर जीतें`] : [`Finish ${en}`, `${hi} पूरा करें`],
    got: (facts) => {
      const kept = level(facts, part)
      return !!kept && (kept.stats.won > 0 || kept.best !== null)
    },
  }
}

const inTime = (root: string, part: string, seconds: number, perSecond = 1): Badge => {
  const [en, hi] = levelName(`${root}.${part}`) ?? ['', '']
  const time = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
  return {
    id: 'quick',
    name: ['Quick', 'तेज़'],
    how: [`Finish ${en} in ${time} or less`, `${hi} को ${time} या उससे कम में पूरा करें`],
    got: (facts) => {
      const best = level(facts, part)?.best
      return typeof best === 'number' && best <= seconds * perSecond
    },
  }
}

const wins = (count: number, solve = false): Badge => ({
  id: `wins-${count}`,
  name: count === 1 ? ['First win', 'पहली जीत'] : [`${count} wins`, `${count} जीत`],
  how: solve
    ? count === 1
      ? ['Finish one', 'एक पूरा करें']
      : [`Finish ${count} of them`, `${count} पूरे करें`]
    : count === 1
      ? ['Win a game', 'एक खेल जीतें']
      : [`Win ${count} games`, `${count} खेल जीतें`],
  got: (facts) => (facts.game?.stats.won ?? 0) >= count,
})

const HOT: Badge = {
  id: 'row',
  name: ['On a roll', 'लगातार जीत'],
  how: ['Win 5 games in a row on one level', 'एक ही स्तर पर लगातार 5 खेल जीतें'],
  got: (facts) => (facts.game?.levels ?? []).some((entry) => entry.stats.bestStreak >= 5),
}

const WEEK: Badge = {
  id: 'week',
  name: ['Seven days', 'सात दिन'],
  how: ['Finish the daily board seven days in a row', 'लगातार सात दिन रोज़ का बोर्ड पूरा करें'],
  got: (facts) => facts.days >= 7,
}

const TO_THE_END: Badge = {
  id: 'end',
  name: ['To the end', 'आख़िर तक'],
  how: ['Clear the last stage, starting from the first', 'पहली स्टेज से शुरू करके आख़िरी स्टेज पूरी करें'],
  got: ({ run }) => run?.cleared ?? false,
}

const REGULAR: Badge = {
  id: 'regular',
  name: ['Regular', 'पक्का खिलाड़ी'],
  how: ['Finish 25 games', '25 खेल पूरे करें'],
  got: (facts) => (facts.game?.stats.played ?? 0) >= 25,
}

const noHint = (part: string, how: Pair, kept?: (facts: BadgeFacts) => boolean): Badge => ({
  id: 'nohint',
  name: ['No help', 'बिना मदद'],
  how,
  got: (facts) =>
    (!!facts.run && facts.run.id === part && facts.run.cleared && facts.run.hints === 0) || (kept?.(facts) ?? false),
})

/** Against the computer: each strength once, and the strongest without a hint where the game has hints. */
const against = (root: string, hints: boolean): Badge[] => [
  won(root, 'easy', 'beat'),
  won(root, 'medium', 'beat'),
  won(root, 'hard', 'beat'),
  ...(hints ? [noHint(`${root}.hard`, ['Win on Hard without a hint', 'कठिन पर बिना संकेत जीतें'])] : []),
  HOT,
]

const bestAt = (id: string, part: string, name: Pair, how: Pair, step: number, lower = false): Badge => ({
  id,
  name,
  how,
  got: (facts) => {
    const best = level(facts, part)?.best
    return typeof best === 'number' && (lower ? best <= step : best >= step)
  },
})

/** Score games: the three scores, and whether there is a last stage to reach. */
const SCORES: Record<string, { steps: readonly [number, number, number]; end?: boolean }> = {
  snake: { steps: [10, 30, 60] },
  blocks: { steps: [2000, 15000, 60000] },
  breakout: { steps: [1000, 5000, 15000] },
  asteroids: { steps: [2000, 8000, 20000] },
  repeat: { steps: [5, 10, 15] },
  flap: { steps: [10, 20, 40] },
  hopper: { steps: [500, 2500, 8000] },
  invaders: { steps: [500, 2000, 5000] },
  catch: { steps: [500, 3000, 10000] },
  lander: { steps: [200, 800, 2500] },
  mole: { steps: [500, 1500, 3000] },
  blackjack: { steps: [1500, 3000, 10000] },
  runner: { steps: [300, 1000, 3000] },
  stack: { steps: [10, 25, 50] },
  yacht: { steps: [150, 200, 250] },
  higher: { steps: [4, 7, 12] },
  missile: { steps: [1000, 5000, 20000] },
  muncher: { steps: [2000, 10000, 30000] },
  ledge: { steps: [2000, 10000, 25000], end: true },
  raid: { steps: [2000, 8000, 20000], end: true },
  rally: { steps: [800, 3500, 5000] },
  tanks: { steps: [2000, 8000, 20000], end: true },
  blast: { steps: [1000, 5000, 15000] },
  brawl: { steps: [1000, 4000, 10000], end: true },
  squadron: { steps: [5000, 20000, 50000], end: true },
  climb: { steps: [3000, 10000, 25000], end: true },
  pins: { steps: [5000, 25000, 100000] },
  ring: { steps: [500, 2500, 8000], end: true },
  haul: { steps: [300, 1000, 3000] },
  bound: { steps: [500, 2000, 5000] },
  fuse: { steps: [5, 15, 30] },
  blob: { steps: [100, 500, 1500] },
  wyrm: { steps: [500, 2000, 6000] },
  pit: { steps: [100, 500, 1500] },
  turf: { steps: [100, 300, 600] },
}

const scoreBadges = Object.fromEntries(
  Object.entries(SCORES).map(([root, { steps, end }]) => [
    root,
    [...tiers(root, steps), ...(end ? [TO_THE_END] : []), REGULAR],
  ]),
)

export const BADGES: Record<string, Badge[]> = {
  ...scoreBadges,
  sudoku: [
    wins(1, true),
    {
      ...inTime('sudoku', 'easy', 300),
      // A best time is only kept for a puzzle solved without hints.
      how: ['Finish Easy in 5:00 or less, without a hint', 'आसान को बिना संकेत 5:00 या उससे कम में पूरा करें'],
    },
    noHint(
      'sudoku.hard',
      ['Solve a Hard puzzle without a hint', 'कठिन पहेली बिना संकेत पूरी करें'],
      (facts) => typeof level(facts, 'hard')?.best === 'number',
    ),
    WEEK,
    wins(25, true),
  ],
  mines: [
    won('mines', 'beginner', 'solve'),
    won('mines', 'intermediate', 'solve'),
    won('mines', 'expert', 'solve'),
    inTime('mines', 'beginner', 30),
    WEEK,
  ],
  slide: [...tiers('slide', [2000, 8000, 20000]), wins(1), REGULAR],
  memory: [
    won('memory', '4x3', 'solve'),
    won('memory', '6x5', 'solve'),
    bestAt(
      'sharp',
      '4x4',
      ['Sharp', 'तेज़ याददाश्त'],
      ['Finish 4 × 4 in 14 moves or fewer', '4 × 4 को 14 या उससे कम चालों में पूरा करें'],
      14,
      true,
    ),
    REGULAR,
  ],
  klondike: [
    wins(1),
    {
      id: 'quick',
      name: ['Quick', 'तेज़'],
      how: ['Win in 5:00 or less', '5:00 या उससे कम में जीतें'],
      got: (facts) => bests(facts).some((best) => best <= 300),
    },
    WEEK,
    wins(10),
  ],
  fifteen: [
    won('fifteen', '3', 'solve'),
    won('fifteen', '4', 'solve'),
    won('fifteen', '5', 'solve'),
    inTime('fifteen', '4', 120),
  ],
  towers: [
    won('towers', '3', 'solve'),
    won('towers', '5', 'solve'),
    won('towers', '8', 'solve'),
    inTime('towers', '5', 60),
  ],
  master: [
    wins(1, true),
    bestAt(
      'sharp',
      '',
      ['Sharp', 'तेज़ दिमाग'],
      ['Crack a code in 4 guesses or fewer', '4 या उससे कम अंदाज़ों में कोड खोलें'],
      4,
      true,
    ),
    wins(10, true),
    REGULAR,
  ],
  lights: tiers('lights', [5, 15, 30]).map((badge, index) => ({
    ...badge,
    how: [`Solve level ${[5, 15, 30][index]}`, `लेवल ${[5, 15, 30][index]} पूरा करें`] as Pair,
  })),
  hangman: [
    wins(1, true),
    ...[3, 10].map((step): Badge => ({
      id: `row-${step}`,
      name: [`${step} in a row`, `लगातार ${step}`],
      how: [`Find ${step} words in a row`, `लगातार ${step} शब्द पहचानें`],
      got: (facts) => bests(facts).some((best) => best >= step),
    })),
    REGULAR,
  ],
  push: [3, 8, 15].map((step, index) => ({
    id: ['bronze', 'silver', 'gold'][index],
    name: TIER_NAMES[index],
    how:
      step === 15
        ? ['Solve all 15 levels', 'सभी 15 लेवल पूरे करें']
        : [`Solve ${step} levels`, `${step} लेवल पूरे करें`],
    got: (facts) => bests(facts).some((best) => best >= step),
  })),
  guess: [
    wins(1, true),
    {
      ...WEEK,
      how: ['Find the word of the day seven days in a row', 'लगातार सात दिन रोज़ का शब्द पहचानें'],
      got: (facts) => (level(facts, 'daily')?.stats.bestStreak ?? 0) >= 7,
    },
    wins(25, true),
  ],
  pegs: [
    ...(
      [
        ['bronze', 5],
        ['silver', 3],
        ['gold', 1],
      ] as const
    ).map(([id, left], index): Badge => ({
      id,
      name: TIER_NAMES[index],
      how:
        left === 1
          ? ['Finish with one peg left', 'सिर्फ़ एक खूँटी बचाकर पूरा करें']
          : [`Finish with ${left} pegs or fewer`, `${left} या उससे कम खूँटियाँ बचाएँ`],
      // Kept as pegs removed from the 32 at the start.
      got: (facts) => bests(facts).some((best) => best >= 32 - left),
    })),
    REGULAR,
  ],
  maze: [
    won('maze', 'small', 'solve'),
    won('maze', 'medium', 'solve'),
    won('maze', 'large', 'solve'),
    noHint('maze.large', ['Finish a Large maze without a hint', 'बड़ी भूलभुलैया बिना संकेत पूरी करें']),
    WEEK,
  ],
  tictactoe: [
    won('tictactoe', 'easy', 'beat'),
    {
      id: 'held',
      name: ['Not beaten', 'हार नहीं मानी'],
      how: ['Draw with the unbeatable computer', 'अजेय कंप्यूटर से बराबरी करें'],
      got: (facts) => {
        const hard = level(facts, 'hard')?.stats
        return !!hard && hard.drawn + hard.won > 0
      },
    },
    REGULAR,
  ],
  draughts: against('draughts', true),
  connect: against('connect', true),
  reversi: against('reversi', true),
  five: against('five', true),
  boxes: against('boxes', true),
  ships: against('ships', false),
  pong: [wins(1), wins(10), HOT],
  cycles: [won('cycles', 'duel', 'beat'), won('cycles', 'pack', 'beat'), HOT, wins(25)],
  bench: [
    bestAt(
      'fast',
      'reaction',
      ['Fast hands', 'तेज़ हाथ'],
      ['Average 250 ms in Reaction', 'फुर्ती में औसत 250 ms लाएँ'],
      250,
      true,
    ),
    bestAt(
      'steady',
      'aim',
      ['Steady aim', 'पक्का निशाना'],
      ['Average 450 ms in Aim', 'निशाना में औसत 450 ms लाएँ'],
      450,
      true,
    ),
    bestAt('digits', 'number', ['Long number', 'लंबी संख्या'], ['Remember 9 digits', '9 अंक याद रखें'], 9),
    bestAt(
      'typist',
      'typing',
      ['Typist', 'टाइपिस्ट'],
      ['Type at 60 words a minute', 'एक मिनट में 60 शब्द टाइप करें'],
      60,
    ),
    {
      id: 'all',
      name: ['All eight', 'सभी आठ'],
      how: ['Finish each of the eight tests', 'आठों टेस्ट पूरे करें'],
      got: (facts) => (facts.game?.levels ?? []).filter((entry) => entry.stats.played > 0).length >= 8,
    },
  ],
  play: [
    bestAt(
      'fast',
      'reaction.colour',
      ['Fast hands', 'तेज़ हाथ'],
      ['Average 250 ms in Reaction by colour', 'रंग वाली फुर्ती में औसत 250 ms लाएँ'],
      250,
      true,
    ),
    bestAt(
      'start',
      'lights',
      ['Clean start', 'सही शुरुआत'],
      ['Go within 250 ms of lights out', 'बत्तियाँ बुझने के 250 ms के अंदर दबाएँ'],
      250,
      true,
    ),
    bestAt(
      'clicks',
      'cps.5',
      ['Quick finger', 'तेज़ उँगली'],
      ['Reach 8 clicks a second over 5 seconds', '5 सेकंड तक हर सेकंड 8 क्लिक करें'],
      80,
    ),
  ],
  show: [
    ...([40, 70, 90] as const).map((step, index): Badge => ({
      id: ['bronze', 'silver', 'gold'][index],
      name: TIER_NAMES[index],
      how: [`Score ${step} in Ten clues`, `दस सुराग में ${step} अंक लाएँ`],
      got: (facts) => (level(facts, '')?.best ?? 0) >= step,
    })),
    won('show', 'rival', 'beat'),
  ],
}

/** Goals across every game, kept under the name `all`. */
export type OverallFacts = { games: GameSummary[]; days: number }

export type OverallBadge = { id: string; name: Pair; how: Pair; got: (facts: OverallFacts) => boolean }

const sum = (games: GameSummary[], of: (game: GameSummary) => number) =>
  games.reduce((total, game) => total + of(game), 0)

export const OVERALL_BADGES: OverallBadge[] = [
  {
    id: 'tried-10',
    name: ['Curious', 'जिज्ञासु'],
    how: ['Finish a game in 10 different games', '10 अलग-अलग खेलों में एक-एक खेल पूरा करें'],
    got: ({ games }) => games.filter((game) => game.stats.played > 0).length >= 10,
  },
  {
    id: 'tried-30',
    name: ['Explorer', 'खोजी'],
    how: ['Finish a game in 30 different games', '30 अलग-अलग खेलों में एक-एक खेल पूरा करें'],
    got: ({ games }) => games.filter((game) => game.stats.played > 0).length >= 30,
  },
  {
    id: 'played-100',
    name: ['A hundred games', 'सौ खेल'],
    how: ['Finish 100 games in all', 'कुल 100 खेल पूरे करें'],
    got: ({ games }) => sum(games, (game) => game.stats.played) >= 100,
  },
  {
    id: 'week',
    name: ['Seven days', 'सात दिन'],
    how: [
      'Finish the daily board of one game seven days in a row',
      'किसी एक खेल का रोज़ का बोर्ड लगातार सात दिन पूरा करें',
    ],
    got: ({ days }) => days >= 7,
  },
]

export const OVERALL = 'all'

type Read = (key: string) => unknown

/** The longest row of finished days in a calendar, however long ago it was. */
export function longestRun(raw: unknown): number {
  const log = readDailyLog(raw)
  return Object.keys(log).reduce((most, day) => Math.max(most, dailyStreak(log, Number(day))), 0)
}

/** Earned badges of one game, by id, with the time each was earned. */
export function readBadges(raw: unknown): Record<string, number> {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {}
  return Object.fromEntries(
    Object.entries(raw).filter(
      (entry): entry is [string, number] => typeof entry[1] === 'number' && Number.isFinite(entry[1]),
    ),
  )
}

/** Badges of one game that are reached now and were not earned before. */
export function freshBadges(id: string, keys: string[], read: Read, run: BadgeRun | null): Badge[] {
  const root = gameRoot(id)
  const all = BADGES[root]
  if (!all) return []
  const have = readBadges(read(`${root}.badges`))
  if (all.every((badge) => have[badge.id])) return []
  const facts: BadgeFacts = {
    game: summarize(
      keys.filter((key) => gameRoot(key) === root),
      read,
    )[0],
    run,
    days: longestRun(read(`${root}.daily.log`)),
  }
  return all.filter((badge) => !have[badge.id] && badge.got(facts))
}

/** The same for the goals across every game. */
export function freshOverall(keys: string[], read: Read): OverallBadge[] {
  const have = readBadges(read(`${OVERALL}.badges`))
  if (OVERALL_BADGES.every((badge) => have[badge.id])) return []
  const facts: OverallFacts = {
    games: summarize(keys, read),
    days: Math.max(0, ...keys.filter((key) => key.endsWith('.daily.log')).map((key) => longestRun(read(key)))),
  }
  return OVERALL_BADGES.filter((badge) => !have[badge.id] && badge.got(facts))
}
