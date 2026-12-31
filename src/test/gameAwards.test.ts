import { describe, expect, it } from 'vitest'
import {
  BADGES,
  freshBadges,
  freshOverall,
  longestRun,
  OVERALL_BADGES,
  readBadges,
  type BadgeRun,
} from '../lib/games/badges'
import { gameLevel, GAME_ROSTER } from '../lib/games/roster'
import { awardKeys } from '../lib/games/summary'
import {
  addScore,
  addWin,
  cleanName,
  countsWins,
  placeOf,
  readNames,
  readTop,
  rememberName,
  takeBack,
  type TopEntry,
} from '../lib/games/topTen'
import { mergeGameValue, rightGameShape } from '../lib/gameMerge'

type Stored = Record<string, unknown>
const reach = (id: string, stored: Stored, run: BadgeRun | null = null) =>
  freshBadges(id, Object.keys(stored), (key) => stored[key], run).map((badge) => badge.id)
const played = (more: object = {}) => ({ played: 1, won: 0, lost: 0, drawn: 0, runs: [], ...more })
const run = (id: string, more: Partial<BadgeRun> = {}): BadgeRun => ({
  id,
  result: 'win',
  cleared: true,
  hints: null,
  ...more,
})

describe('badges', () => {
  it('has a few for every game, each with a name and a goal in both languages', () => {
    const goals = Object.entries(BADGES)
    expect(goals.map(([root]) => root).sort()).toEqual(Object.keys(GAME_ROSTER).sort())
    for (const [root, list] of [...goals, ['all', OVERALL_BADGES] as const]) {
      expect(list.length, root).toBeGreaterThanOrEqual(3)
      expect(new Set(list.map((badge) => badge.id)).size, root).toBe(list.length)
      for (const badge of list) {
        for (const text of [...badge.name, ...badge.how]) expect(text.trim(), `${root}.${badge.id}`).not.toBe('')
        expect(badge.how[1], `${root}.${badge.id}`).toMatch(/[\u0900-\u097f]/)
        // A level that is not in the roster would leave a gap in the words.
        expect([...badge.name, ...badge.how].join(' '), `${root}.${badge.id}`).not.toMatch(/ {2}|^ | $|undefined/)
      }
    }
  })

  it('gives nothing to someone who has not played, and never the same one twice', () => {
    for (const root of Object.keys(BADGES)) expect(reach(root, {}), root).toEqual([])
    expect(reach('snake', { 'snake.best': 31 })).toEqual(['bronze', 'silver'])
    expect(reach('snake', { 'snake.best': 31, 'snake.badges': { bronze: 5 } })).toEqual(['silver'])
  })

  it('gives the Sudoku badge for a hard puzzle without hints only', () => {
    const stored = { 'sudoku.hard.stats': played({ won: 1 }), 'sudoku.easy.stats': played({ won: 1 }) }
    expect(reach('sudoku.hard', stored, run('sudoku.hard', { hints: 1 }))).not.toContain('nohint')
    expect(reach('sudoku.easy', stored, run('sudoku.easy', { hints: 0 }))).not.toContain('nohint')
    expect(reach('sudoku.hard', stored, run('sudoku.hard', { hints: 0 }))).toContain('nohint')
  })

  it('gives the seven-day badge for seven days in a row, also long ago', () => {
    const days = (list: number[]) => Object.fromEntries(list.map((day) => [String(day), 60]))
    expect(longestRun(days([1, 2, 3, 5, 6, 7, 8]))).toBe(4)
    expect(reach('sudoku', { 'sudoku.daily.log': days([10, 11, 12, 13, 14, 15]) })).not.toContain('week')
    expect(reach('sudoku', { 'sudoku.daily.log': days([10, 11, 12, 13, 14, 15, 16, 90]) })).toContain('week')
  })

  it('takes the last stage only from a run that began on the first', () => {
    const stored = { 'climb.stats': played() }
    expect(reach('climb', stored, run('climb', { result: 'done', cleared: false }))).not.toContain('end')
    expect(reach('climb', stored, run('climb', { result: 'done' }))).toContain('end')
  })

  it('counts a small number as the better one for times', () => {
    expect(reach('bench', { 'bench.reaction.best': 251 })).not.toContain('fast')
    expect(reach('bench', { 'bench.reaction.best': 250 })).toContain('fast')
  })

  it('has goals across all games', () => {
    const stored: Stored = {}
    for (const root of Object.keys(GAME_ROSTER).slice(0, 10)) stored[`${root}.stats`] = played({ played: 10 })
    const goals = freshOverall(Object.keys(stored), (key) => stored[key]).map((badge) => badge.id)
    expect(goals).toEqual(['tried-10', 'played-100'])
  })

  it('reads damaged data as nothing earned', () => {
    for (const raw of [null, 'x', 7, [1], { a: 'b', c: Number.NaN }]) expect(readBadges(raw)).toEqual({})
  })
})

const entry = (name: string, score: number, at = score): TopEntry => ({ name, score, at })

describe('top ten', () => {
  it('lists every game and level one way or the other', () => {
    expect(countsWins('draughts.hard')).toBe(true)
    expect(countsWins('snake')).toBe(false)
    expect(countsWins('sudoku.easy')).toBe(false)
    expect(gameLevel('sudoku.easy')).toBe('easy')
  })

  it('keeps ten, best first, and says which place a score would take', () => {
    let list: TopEntry[] = []
    for (let score = 1; score <= 12; score++) list = addScore(list, entry('A', score), false)
    expect(list.map((item) => item.score)).toEqual([12, 11, 10, 9, 8, 7, 6, 5, 4, 3])
    expect(placeOf(list, 3, false)).toBeNull()
    expect(placeOf(list, 4, false)).toBe(10)
    expect(placeOf(list, 99, false)).toBe(1)
    // For a time, the smaller number leads.
    expect(placeOf([entry('A', 30), entry('B', 40)], 35, true)).toBe(2)
  })

  it('puts an equal score below the one that was there first', () => {
    expect(placeOf([entry('A', 30)], 30, false)).toBe(2)
    expect(addScore([entry('A', 30, 1)], entry('B', 30, 2), false).map((item) => item.name)).toEqual(['A', 'B'])
  })

  it('counts wins on one line per person, whatever case they type', () => {
    let list = addWin([], 'Asha', 1)
    list = addWin(list, 'ASHA', 2)
    list = addWin(list, 'Ravi', 3)
    expect(list.map((item) => [item.name, item.score])).toEqual([
      ['ASHA', 2],
      ['Ravi', 1],
    ])
    for (let index = 0; index < 12; index++) list = addWin(list, `P${index}`, 10 + index)
    expect(list).toHaveLength(10)
    expect(list[0].name).toBe('ASHA')
    expect(list.some((item) => item.name === 'P11')).toBe(true)
  })

  it('takes a line back for another name, and leaves other changes to the list alone', () => {
    const list = [entry('A', 30, 1), entry('B', 20, 2)]
    const next = addScore(list, entry('C', 25, 9), false)
    expect(takeBack(next, { name: 'C', at: 9 }, [], false)).toEqual(list)
    // A was removed by hand meanwhile, and stays gone.
    expect(takeBack(next.slice(1), { name: 'C', at: 9 }, [], false)).toEqual([list[1]])
    // The whole list was cleared: nothing comes back.
    expect(takeBack([], { name: 'C', at: 9 }, [entry('D', 1)], false)).toEqual([])
    // Wins counted before this one are still that person's.
    const wins = addWin([entry('Asha', 3, 1)], 'Asha', 9)
    expect(takeBack(wins, { name: 'Asha', at: 9 }, [entry('Asha', 3, 1)], false)).toEqual([entry('Asha', 3, 1)])
  })

  it('cleans a name without cutting a letter in half', () => {
    expect(cleanName('  a\n\tb  ')).toBe('a b')
    expect(cleanName('\u202eevil')).toBe('evil')
    expect(cleanName('   ')).toBe('')
    expect(cleanName('क्षत्रिय'.repeat(9)).endsWith('्')).toBe(false)
    const family = '👨‍👩‍👧'
    expect(cleanName(family.repeat(20))).toBe(family.repeat(12))
  })

  it('leaves out what it cannot read', () => {
    expect(readTop('x', false)).toEqual([])
    expect(readTop([null, 3, { name: 'A' }, { name: '', score: 2 }, { name: 'B', score: 5 }], false)).toEqual([
      { name: 'B', score: 5, at: 0 },
    ])
    expect(readNames(['A', 4, 'a', ' '])).toEqual(['A'])
    expect(rememberName(['B', 'a'], 'A')).toEqual(['A', 'B'])
  })
})

describe('badges and names in a backup', () => {
  it('joins two top tens without counting a score twice', () => {
    const mine = [entry('A', 30, 1), entry('B', 20, 2)]
    const theirs = [entry('A', 30, 1), entry('C', 25, 3)]
    expect(mergeGameValue('bitkit.game.snake.top', mine, theirs)).toEqual([
      entry('A', 30, 1),
      entry('C', 25, 3),
      entry('B', 20, 2),
    ])
  })

  it('keeps the larger count of wins, not the sum', () => {
    const merged = mergeGameValue('bitkit.game.draughts.hard.top', [entry('A', 3, 1)], [entry('a', 5, 2)])
    expect(merged).toEqual([{ name: 'A', score: 5, at: 2 }])
  })

  it('keeps every badge with its first day', () => {
    expect(mergeGameValue('bitkit.game.snake.badges', { a: 5, b: 9 }, { b: 3, c: 7 })).toEqual({ a: 5, b: 3, c: 7 })
    expect(rightGameShape('bitkit.game.snake.badges', [1])).toBe(false)
    expect(rightGameShape('bitkit.game.snake.top', { a: 1 })).toBe(false)
  })

  it('finds everything that clearing all scores has to remove', () => {
    const keys = ['names', 'all.badges', 'snake.badges', 'sudoku.hard.top', 'sudoku.hard.saved', 'prefs']
    expect(awardKeys(keys)).toEqual(['names', 'all.badges', 'snake.badges', 'sudoku.hard.top'])
  })
})
