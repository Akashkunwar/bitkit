/**
 * How each game is scored, for the statistics page and for filing results.
 * The key is the first part of the id the game passes to GameShell. A game
 * missing here still works: it is filed by its best score mode.
 */

type Pair = readonly [en: string, hi: string]

/**
 * 'score': a run that ends, with points to beat. 'solve': a puzzle that is
 * finished or given up. 'versus': a game against someone, won, lost or drawn.
 */
export type GameKind = 'score' | 'solve' | 'versus'

/** How the stored best number is written out. */
export type BestFormat = 'number' | 'time' | 'tenths' | 'percent' | 'left' | 'money' | 'level' | 'ms' | 'wpm' | 'persec'

export type GameInfo = {
  kind: GameKind
  /** Format of the stored best, or none when the game keeps no best. */
  best?: BestFormat
  bestLabel?: Pair
  /** Levels or sizes that keep their own numbers, by the rest of the id. */
  levels?: Record<string, Pair>
  /** Names for levels that are only a size, such as `fifteen.4`. */
  levelName?: (part: string) => Pair
  /** Formats that differ between levels. */
  levelBest?: Record<string, BestFormat>
}

const EASY: Pair = ['Easy', 'आसान']
const MEDIUM: Pair = ['Medium', 'मध्यम']
const HARD: Pair = ['Hard', 'कठिन']
const DAILY: Pair = ['Daily', 'रोज़ का']
const FREE: Pair = ['Free play', 'खुला खेल']
const FRIEND: Pair = ['2 players', '2 खिलाड़ी']
const BEST_TIME: Pair = ['Best time', 'सबसे कम समय']
const VERSUS_LEVELS = { easy: EASY, medium: MEDIUM, hard: HARD, friend: FRIEND }
const BY_LINK: Pair = ['By link', 'लिंक से']
const LINK_LEVELS = { ...VERSUS_LEVELS, link: BY_LINK }

/** Numbers and signs read the same in both languages. */
const same = (text: string): Pair => [text, text]

const score = (best: BestFormat = 'number', bestLabel?: Pair): GameInfo => ({ kind: 'score', best, bestLabel })
const versus = (levels: GameInfo['levels'] = VERSUS_LEVELS): GameInfo => ({ kind: 'versus', levels })

export const GAME_ROSTER: Record<string, GameInfo> = {
  snake: score(),
  blocks: score(),
  pong: versus({ '1p': ['Against the computer', 'कंप्यूटर से'], '2p': FRIEND }),
  breakout: score(),
  mines: {
    kind: 'solve',
    best: 'time',
    bestLabel: BEST_TIME,
    levels: { beginner: ['Beginner', 'शुरुआती'], intermediate: MEDIUM, expert: ['Expert', 'माहिर'], daily: DAILY },
  },
  slide: { kind: 'solve', best: 'number' },
  memory: {
    kind: 'solve',
    best: 'number',
    bestLabel: ['Fewest moves', 'सबसे कम चालें'],
    levelName: (part) => same(part.replace('x', ' × ')),
  },
  tictactoe: versus({ easy: EASY, hard: ['Unbeatable', 'अजेय'], friend: FRIEND, link: BY_LINK }),
  asteroids: score(),
  ships: versus(),
  cycles: versus({ duel: ['1 rival', '1 विरोधी'], pack: ['3 rivals', '3 विरोधी'], friend: FRIEND }),
  draughts: versus(LINK_LEVELS),
  repeat: score(),
  flap: score(),
  five: versus(LINK_LEVELS),
  hopper: score(),
  invaders: score(),
  lights: { kind: 'solve', best: 'level', bestLabel: ['Top level', 'सबसे ऊँचा लेवल'] },
  catch: score(),
  lander: score(),
  mole: score(),
  connect: versus(LINK_LEVELS),
  klondike: { kind: 'solve', best: 'time', bestLabel: BEST_TIME, levels: { '': FREE, daily: DAILY } },
  fifteen: { kind: 'solve', best: 'time', bestLabel: BEST_TIME, levelName: (part) => same(`${part} × ${part}`) },
  blackjack: { kind: 'score', best: 'money', bestLabel: ['Best cash-out', 'सबसे बड़ी रकम'] },
  runner: score(),
  stack: score(),
  towers: {
    kind: 'solve',
    best: 'time',
    bestLabel: BEST_TIME,
    levelName: (part) => [`${part} discs`, `${part} डिस्क`],
  },
  master: { kind: 'solve', best: 'number', bestLabel: ['Fewest guesses', 'सबसे कम अंदाज़े'] },
  reversi: versus(LINK_LEVELS),
  hangman: { kind: 'solve', best: 'number', bestLabel: ['Best streak', 'सबसे लंबा सिलसिला'] },
  push: { kind: 'solve', best: 'number', bestLabel: ['Levels solved', 'पूरे किए लेवल'] },
  yacht: score(),
  guess: { kind: 'solve', levels: { daily: DAILY, free: ['Unlimited', 'जितना चाहें'] } },
  boxes: versus(LINK_LEVELS),
  higher: score('number', ['Best streak', 'सबसे लंबा सिलसिला']),
  sudoku: {
    kind: 'solve',
    best: 'time',
    bestLabel: BEST_TIME,
    levels: { easy: EASY, medium: MEDIUM, hard: HARD, daily: DAILY },
  },
  missile: score(),
  maze: {
    kind: 'solve',
    best: 'tenths',
    bestLabel: BEST_TIME,
    levels: { small: ['Small', 'छोटा'], medium: MEDIUM, large: ['Large', 'बड़ा'], daily: DAILY },
  },
  pegs: { kind: 'solve', best: 'left', bestLabel: ['Fewest left', 'सबसे कम बचे'] },
  muncher: score(),
  ledge: score(),
  raid: score(),
  rally: score(),
  tanks: score(),
  blast: score(),
  brawl: score(),
  squadron: score(),
  climb: score(),
  pins: score(),
  ring: score(),
  haul: score(),
  bound: score(),
  fuse: score(),
  blob: score('number', ['Best mass', 'सबसे बड़ा आकार']),
  wyrm: score(),
  pit: score(),
  turf: score('percent'),
  bench: {
    kind: 'score',
    best: 'number',
    levels: {
      reaction: ['Reaction', 'फुर्ती'],
      sequence: ['Sequence', 'क्रम याद रखना'],
      aim: ['Aim', 'निशाना'],
      number: ['Number memory', 'संख्या याद रखना'],
      verbal: ['Word memory', 'शब्द याद रखना'],
      chimp: ['Number order', 'संख्या क्रम'],
      visual: ['Visual memory', 'देखकर याद रखना'],
      typing: ['Typing', 'टाइपिंग'],
    },
    levelBest: { reaction: 'ms', aim: 'ms', typing: 'wpm' },
  },
  play: {
    kind: 'score',
    best: 'ms',
    levels: {
      'reaction.colour': ['Reaction, colour', 'फुर्ती, रंग देखकर'],
      'reaction.sound': ['Reaction, sound', 'फुर्ती, आवाज़ सुनकर'],
      lights: ['Five lights', 'पाँच बत्तियाँ'],
      'cps.5': ['Clicks, 5 s', 'क्लिक, 5 सेकंड'],
      'cps.10': ['Clicks, 10 s', 'क्लिक, 10 सेकंड'],
      'cps.30': ['Clicks, 30 s', 'क्लिक, 30 सेकंड'],
      breath: ['Breathing', 'साँस'],
    },
    levelBest: { 'cps.5': 'persec', 'cps.10': 'persec', 'cps.30': 'persec' },
  },
  show: {
    kind: 'score',
    best: 'number',
    levels: { '': ['Ten clues', 'दस सुराग'], rival: ['Against a rival', 'विरोधी से'] },
  },
}

/** `sudoku.easy` belongs to `sudoku`. */
export const gameRoot = (id: string) => id.split('.')[0]

/** What follows the game in an id: `easy` in `sudoku.easy`, or nothing. */
export const gameLevel = (id: string) => id.split('.').slice(1).join('.')

/** The name of a level from its full id, or null for a game without levels. */
export function levelName(id: string): Pair | null {
  const root = gameRoot(id)
  const part = gameLevel(id)
  const info = GAME_ROSTER[root]
  if (!info) return null
  return info.levels?.[part] ?? (part && info.levelName ? info.levelName(part) : null)
}

export function gameKind(id: string, bestMode: 'high' | 'low' | 'none'): GameKind {
  return GAME_ROSTER[gameRoot(id)]?.kind ?? (bestMode === 'high' ? 'score' : bestMode === 'low' ? 'solve' : 'versus')
}
