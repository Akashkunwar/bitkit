import type { ToolMeta } from './types'

/**
 * How the games are sorted on /games. Add a new game's id to the group it fits
 * best, near games of the same popularity: the lists are also the display order.
 * The first group a game is in is its section on the page; it can be in a
 * second one as well, and then that filter finds it too.
 */
export type GameGroup = 'Puzzle' | 'Cards' | 'Board' | 'Word' | 'Arcade' | 'Skill' | 'Party'

type Words = { en: string; hi: string }
/** `short` is the name on a filter button. */
type GroupInfo = Words & { short: Words; ids: string[] }

const list = (ids: string) => ids.split(' ')

export const GAME_GROUPS: Record<GameGroup, GroupInfo> = {
  Puzzle: {
    en: 'Puzzles',
    hi: 'पहेलियाँ',
    short: { en: 'Puzzles', hi: 'पहेलियाँ' },
    ids: list('sudoku slide mines fifteen maze master lights pegs towers push'),
  },
  Cards: {
    en: 'Cards and dice',
    hi: 'ताश और पासे',
    short: { en: 'Cards', hi: 'ताश' },
    ids: list('klondike blackjack yacht higher'),
  },
  Board: {
    en: 'Board games',
    hi: 'बोर्ड गेम',
    short: { en: 'Board', hi: 'बोर्ड' },
    ids: list('draughts connect tictactoe reversi ships five boxes clock'),
  },
  Word: {
    en: 'Words and quizzes',
    hi: 'शब्द और क्विज़',
    short: { en: 'Words', hi: 'शब्द' },
    ids: list('guess hangman fuse show'),
  },
  Arcade: {
    en: 'Arcade',
    hi: 'आर्केड',
    short: { en: 'Arcade', hi: 'आर्केड' },
    ids: list(
      'snake blocks breakout flap stack hopper muncher bound catch mole pins blob wyrm pit turf ' +
        'pong cycles invaders asteroids squadron missile lander runner ledge climb haul rally ' +
        'raid brawl ring tanks blast',
    ),
  },
  Skill: {
    en: 'Reflexes and memory',
    hi: 'फुर्ती और याददाश्त',
    short: { en: 'Reflexes', hi: 'फुर्ती' },
    ids: list('bench play memory repeat'),
  },
  Party: {
    en: 'Party',
    hi: 'पार्टी',
    short: { en: 'Party', hi: 'पार्टी' },
    ids: list('playroom party fuse'),
  },
}

/** Two people can play it together on this device. */
const TWO_PLAYERS = new Set(list('tictactoe draughts connect reversi five boxes pong cycles fuse clock'))

/**
 * Plays well on a phone held upright: controlled by a tap, a swipe or a drag, on
 * a board that fills the width with targets a finger can hit. Leave out games
 * with a wide, short scene, small squares, or several buttons to hold at once.
 */
const PHONE = new Set(
  list(
    'sudoku slide mines fifteen maze master lights pegs towers push klondike blackjack yacht higher ' +
      'draughts connect tictactoe reversi ships boxes clock guess hangman snake blocks breakout flap stack hopper ' +
      'muncher bound catch mole pins blob wyrm pit turf squadron bench play memory repeat playroom',
  ),
)

export const GROUP_NAMES = Object.keys(GAME_GROUPS) as GameGroup[]

export const isTwoPlayer = (id: string): boolean => TWO_PLAYERS.has(id)
export const isPhoneGame = (id: string): boolean => PHONE.has(id)

/** The games of one group, in order. */
export function gamesIn(group: GameGroup, games: ToolMeta[]): ToolMeta[] {
  return GAME_GROUPS[group].ids
    .map((id) => games.find((game) => game.id === id))
    .filter((game): game is ToolMeta => !!game)
}

/** Pages in the Games category that are not games to play. */
const ABOUT_YOU = list('gamestats')

export type GameSection = { id: string; title: Words; games: ToolMeta[] }

/** Every game once, under the first group it belongs to. Games nobody has sorted yet come last. */
export function gameSections(games: ToolMeta[]): GameSection[] {
  const placed = new Set(ABOUT_YOU)
  const sections = GROUP_NAMES.map((group): GameSection => {
    const list = gamesIn(group, games).filter((game) => !placed.has(game.id))
    for (const game of list) placed.add(game.id)
    return { id: group.toLowerCase(), title: GAME_GROUPS[group], games: list }
  })
  sections.push(
    { id: 'more', title: { en: 'More games', hi: 'और गेम' }, games: games.filter((game) => !placed.has(game.id)) },
    {
      id: 'you',
      title: { en: 'Your scores', hi: 'आपके स्कोर' },
      games: games.filter((game) => ABOUT_YOU.includes(game.id)),
    },
  )
  return sections.filter((section) => section.games.length > 0)
}
