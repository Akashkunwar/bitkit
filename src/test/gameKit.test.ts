import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  dailyLevel,
  dailySeed,
  dailyStreak,
  dayNumber,
  dayParts,
  finishDay,
  monthGrid,
  readDailyLog,
} from '../lib/games/daily'
import { padSide } from '../lib/games/frame'
import { callHigher, freshHigher, higherOdds } from '../lib/games/higher'
import { HOW_TO as EN } from '../lib/games/howto/en'
import { GRIDS } from '../lib/games/howto/grids'
import { HOW_TO as HI } from '../lib/games/howto/hi'
import { freshKlondike, drawKlondike, klondikeWon, autoStep, toFoundation, toTableau } from '../lib/games/klondike'
import { dailyKlondike, solveKlondike } from '../lib/games/klondikeSolve'
import { clearsWithoutGuessing, dailyMines } from '../lib/games/minesLogic'
import { GAME_ROSTER, gameRoot, levelName } from '../lib/games/roster'
import { isInt, isList, isShape, packSaved, unpackSaved } from '../lib/games/saved'
import { shareBar, shareGrid, shareText } from '../lib/games/share'
import {
  addRun,
  addTime,
  joinStats,
  NO_STATS,
  readStats,
  RUNS_KEPT,
  winRate,
  type GameResult,
} from '../lib/games/stats'
import { formatBest, formatSpent, overall, statKeys, summarize } from '../lib/games/summary'
import { tools } from '../registry'

const DAY = dayNumber(new Date(2026, 11, 23))

describe('room beside the stage for touch buttons', () => {
  const span = (left: number, right: number) => ({ left, right })

  it('counts the buttons, not a row that spans the pad', () => {
    // Turf Loop on an 844 by 390 phone: two turn buttons, a boost, and the row that holds them.
    const pad = span(27, 817)
    const buttons = [span(27, 81), span(89, 144), span(763, 817)]
    expect(padSide(pad, buttons)).toBe(117)
    expect(padSide(pad, [span(27, 817), ...buttons])).toBe(117)
  })

  it('leaves no room for a pad that is only a line of text', () => {
    expect(padSide(span(27, 817), [span(27, 817)])).toBe(0)
    expect(padSide(span(27, 817), [])).toBe(0)
    expect(padSide(span(0, 0), [span(0, 0)])).toBe(0)
  })

  it('takes the deeper of the two sides', () => {
    expect(padSide(span(27, 817), [span(27, 259), span(580, 817)])).toBe(237)
  })
})

describe('saved games', () => {
  const valid = isShape<{ moves: number; tiles: number[] }>({ moves: isInt(0), tiles: isList(isInt(0, 15), 16, 16) })
  const state = { moves: 3, tiles: Array.from({ length: 16 }, (_, at) => at) }

  it('comes back as it was packed', () => {
    expect(unpackSaved(JSON.parse(JSON.stringify(packSaved(state, 5))), valid)).toEqual({ at: 5, state })
  })

  it('treats anything else as nothing saved', () => {
    const packed = packSaved(state, 5)
    for (const raw of [
      null,
      undefined,
      7,
      'x',
      [],
      {},
      { ...packed, v: 99 },
      { ...packed, at: 'today' },
      { ...packed, state: null },
      { ...packed, state: { ...state, moves: -1 } },
      { ...packed, state: { ...state, moves: 1.5 } },
      { ...packed, state: { ...state, tiles: state.tiles.slice(1) } },
      { ...packed, state: [state] },
    ])
      expect(unpackSaved(raw, valid)).toBeNull()
  })

  it('does not break when a check trips over nonsense', () => {
    const throws = (value: unknown): value is string => (value as { a: { b: string } }).a.b === ''
    expect(unpackSaved(packSaved(3, 1), throws)).toBeNull()
  })
})

describe('game statistics', () => {
  const run = (result: GameResult, at = 1) => ({ at, result, score: null, seconds: 10 })
  const after = (...results: GameResult[]) =>
    results.reduce((stats, result, at) => addRun(stats, run(result, at + 1)), { ...NO_STATS, runs: [] })

  it('counts wins, losses and streaks', () => {
    const stats = after('win', 'win', 'loss', 'win')
    expect(stats).toMatchObject({ played: 4, won: 3, lost: 1, streak: 1, bestStreak: 2, last: 4 })
    expect(winRate(stats)).toBe(75)
  })

  it('ends a streak with a draw, and leaves it alone for a two-player game', () => {
    expect(after('win', 'draw').streak).toBe(0)
    expect(after('win', 'none', 'done')).toMatchObject({ streak: 1, played: 3 })
    expect(winRate(after('none', 'done'))).toBeNull()
  })

  it('keeps the latest runs only', () => {
    const many = after(...Array<GameResult>(RUNS_KEPT + 7).fill('done'))
    expect(many.runs).toHaveLength(RUNS_KEPT)
    expect(many.runs[0].at).toBe(8)
    expect(many.played).toBe(RUNS_KEPT + 7)
  })

  it('reads damaged numbers without losing the good ones', () => {
    const stats = readStats({
      played: 'x',
      won: 4,
      lost: -2,
      seconds: NaN,
      bestStreak: 3,
      runs: [null, { at: 3 }, run('win')],
    })
    expect(stats).toMatchObject({ played: 4, won: 4, lost: 0, seconds: 0, bestStreak: 3 })
    expect(stats.runs).toEqual([run('win')])
    for (const raw of [null, 3, 'x', []]) expect(readStats(raw)).toEqual(NO_STATS)
  })

  it('adds up levels and takes the streak of the one played last', () => {
    const easy = addTime(after('win', 'win'), 61, 2)
    const hard = { ...after('win', 'win', 'win'), last: 9 }
    expect(joinStats([easy, hard])).toMatchObject({ played: 5, won: 5, streak: 3, seconds: 61, last: 9 })
    expect(joinStats([hard, easy]).streak).toBe(3)
  })
})

describe('statistics page', () => {
  const store: Record<string, unknown> = {
    'snake.stats': { ...NO_STATS, played: 12, seconds: 640, last: 50 },
    'snake.best': 57,
    'sudoku.easy.stats': { ...NO_STATS, played: 5, won: 4, lost: 1, streak: 2, bestStreak: 3, last: 10 },
    'sudoku.easy.best': 262,
    'sudoku.daily.stats': { ...NO_STATS, played: 2, won: 2, streak: 2, bestStreak: 2, last: 20 },
    'sudoku.daily.best': 301,
    'sudoku.easy.saved': {},
    'pong.record': { win: 5, loss: 2, draw: 0 },
    'pong.1p.stats': { ...NO_STATS, played: 1, won: 1, last: 5 },
    'guess.stats.daily': { played: 20, wins: 18, streak: 3, best: 11 },
    'maze.best': { small: 84, medium: 331 },
    'push.best': { 0: 9, 1: 14, 2: 20 },
    'draughts.hard.record': 'broken',
    'nosuchgame.stats': { played: 4 },
    'sound.muted': true,
  }
  const read = (key: string) => store[key] ?? null
  const games = summarize(Object.keys(store), read)
  const game = (id: string) => games.find((entry) => entry.id === id)

  it('lists each game played once, and nothing else', () => {
    expect(games.map((entry) => entry.id).sort()).toEqual(['guess', 'maze', 'pong', 'push', 'snake', 'sudoku'])
  })

  it('joins levels and shows the best of the one played last', () => {
    expect(game('sudoku')?.stats).toMatchObject({ played: 7, won: 6, lost: 1, streak: 2, bestStreak: 3 })
    expect(game('sudoku')?.best).toMatchObject({ id: 'sudoku.daily', best: 301, name: ['Daily', 'रोज़ का'] })
    expect(game('sudoku')?.levels.map((level) => level.id)).toEqual(['sudoku.easy', 'sudoku.daily'])
  })

  it('counts games from before the page existed, once', () => {
    expect(game('pong')?.stats).toMatchObject({ played: 7, won: 5, lost: 2 })
    expect(game('guess')?.stats).toMatchObject({ played: 20, won: 18, lost: 2, streak: 3, bestStreak: 11 })
    expect(game('maze')?.levels.map((level) => [level.id, level.best])).toEqual([
      ['maze.small', 84],
      ['maze.medium', 331],
    ])
    expect(game('push')?.best?.best).toBe(3)
  })

  it('adds everything up', () => {
    expect(overall(games)).toMatchObject({ played: 46, won: 29, lost: 5, bestStreak: 11, seconds: 640 })
    expect(overall([]).played).toBe(0)
  })

  it('clears counts and bests but not unfinished games, settings or the daily calendar', () => {
    const keys = [...Object.keys(store), 'sudoku.daily.log', 'sudoku.pencil', 'hangman.streak']
    expect(statKeys('sudoku', keys)).toEqual([
      'sudoku.easy.stats',
      'sudoku.easy.best',
      'sudoku.daily.stats',
      'sudoku.daily.best',
    ])
    expect(statKeys('guess', keys)).toEqual(['guess.stats.daily'])
    expect(statKeys('hangman', keys)).toEqual(['hangman.streak'])
  })

  it('writes numbers the way the games do', () => {
    expect(formatBest(262, 'time')).toBe('4:22')
    expect(formatBest(331, 'tenths')).toBe('0:33.1')
    expect(formatBest(412, 'percent')).toBe('41.2%')
    expect(formatBest(29, 'left')).toBe('3')
    expect(formatBest(1234567, 'number')).toBe('1,234,567')
    expect(formatSpent(42)).toBe('42 s')
    expect(formatSpent(7200)).toBe('2 h')
    expect(formatSpent(11520)).toBe('3 h 12 min')
    expect(formatSpent(300, true)).toBe('5 मिनट')
  })
})

describe('game roster', () => {
  const dir = 'src/tools/games'
  /** Every id a game gives to GameShell, read from the source so a new game cannot be forgotten. */
  const roots = new Set<string>()
  for (const file of readdirSync(dir).filter((name) => name.endsWith('.tsx'))) {
    const text = readFileSync(`${dir}/${file}`, 'utf8')
    for (const shell of text.split('<GameShell').slice(1)) {
      const id = /\bid=(?:"([a-z0-9]+)|\{`([a-z0-9]+)|\{[^?`}]*\?\s*['"]([a-z0-9]+))/.exec(shell)
      const root = id?.[1] ?? id?.[2] ?? id?.[3]
      if (root) roots.add(root)
    }
  }

  it('finds the games in the source', () => {
    expect(roots.size).toBeGreaterThan(55)
  })

  it('knows every game and points at a page that exists', () => {
    const known = Object.keys(GAME_ROSTER)
    expect([...roots].filter((root) => !known.includes(root))).toEqual([])
    const ids = new Set(tools.map((tool) => tool.id))
    expect(known.filter((root) => !ids.has(root))).toEqual([])
  })

  it('names levels in both languages', () => {
    expect(gameRoot('sudoku.daily')).toBe('sudoku')
    expect(levelName('fifteen.4')).toEqual(['4 × 4', '4 × 4'])
    expect(levelName('towers.5')).toEqual(['5 discs', '5 डिस्क'])
    expect(levelName('snake')).toBeNull()
    expect(levelName('nosuch.easy')).toBeNull()
  })
})

describe('how to play', () => {
  const ids = Object.keys(GAME_ROSTER)

  it('covers every game in both languages', () => {
    // Skill Tests is one page with a guide for each test.
    const covered = new Set(Object.keys(EN).map(gameRoot))
    expect(ids.filter((id) => !covered.has(id))).toEqual([])
    const drills = Object.keys(GAME_ROSTER.bench.levels ?? {})
    expect(drills.filter((drill) => !EN[`bench.${drill}`])).toEqual([])
    expect(Object.keys(HI).sort()).toEqual(Object.keys(EN).sort())
  })

  it.each(Object.keys(EN))('%s has an aim, rules, touch controls and an example', (id) => {
    for (const text of [EN[id], HI[id]]) {
      expect(text.goal.length).toBeGreaterThan(10)
      expect(text.rules.length).toBeGreaterThanOrEqual(2)
      expect(text.touch.length).toBeGreaterThanOrEqual(1)
      expect(text.example.length).toBeGreaterThan(20)
      expect([text.goal, text.example, ...text.rules, ...text.touch].join(' ')).not.toMatch(/—|TODO/)
    }
    expect(HI[id].rules).toHaveLength(EN[id].rules.length)
    expect(HI[id].touch).toHaveLength(EN[id].touch.length)
    expect(HI[id].goal).toMatch(/[ऀ-ॿ]/)
  })

  it('draws example boards with even rows', () => {
    for (const [id, grid] of Object.entries(GRIDS)) {
      expect(EN[id], id).toBeDefined()
      expect(new Set(grid.rows.map((row) => row.length)).size, id).toBe(1)
    }
  })
})

describe('daily challenge', () => {
  it('counts days by the calendar, not by hours', () => {
    expect(dayNumber(new Date(2026, 0, 1, 0, 1))).toBe(0)
    expect(dayNumber(new Date(2026, 0, 1, 23, 59))).toBe(0)
    expect(dayNumber(new Date(2026, 11, 31))).toBe(364)
    expect(dayParts(DAY)).toEqual({ year: 2026, month: 11, date: 23, weekday: 3 })
  })

  it('gives each game and day its own fixed seed', () => {
    expect(dailySeed('sudoku', DAY)).toBe(dailySeed('sudoku', DAY))
    const seeds = new Set(
      ['sudoku', 'maze', 'mines', 'klondike'].flatMap((game) =>
        Array.from({ length: 400 }, (_, day) => dailySeed(game, day)),
      ),
    )
    expect(seeds.size).toBe(1600)
    // Everyone gets the same board only while this never changes.
    expect([dailySeed('sudoku', 0), dailySeed('maze', 100)]).toMatchInlineSnapshot(`
      [
        2966412617,
        1161030329,
      ]
    `)
  })

  it('gets harder towards the weekend', () => {
    expect(dailyLevel(dayNumber(new Date(2026, 11, 21)))).toBe('easy')
    expect(dailyLevel(DAY)).toBe('medium')
    expect(dailyLevel(dayNumber(new Date(2026, 11, 26)))).toBe('hard')
  })

  it('marks a day finished and keeps the quicker time', () => {
    const log = finishDay(finishDay({}, 5, 90.4), 5, 120)
    expect(log).toEqual({ 5: 90 })
    expect(finishDay(log, 5, 60)).toEqual({ 5: 60 })
  })

  it('counts days in a row, with today open until midnight', () => {
    const log = readDailyLog({ 7: 50, 8: 40, 9: 61, 3: 10 })
    expect(dailyStreak(log, 9)).toBe(3)
    expect(dailyStreak(log, 10)).toBe(3)
    expect(dailyStreak(log, 11)).toBe(0)
    expect(dailyStreak({}, 0)).toBe(0)
  })

  it('ignores damage in the stored calendar', () => {
    expect(readDailyLog({ 4: 12.6, x: 3, '-2': 5, 6: 'late', 8: null, 9: -1 })).toEqual({ 4: 13 })
    for (const raw of [null, [], 'x', 4]) expect(readDailyLog(raw)).toEqual({})
  })

  it('lays a month out in weeks from Monday', () => {
    const weeks = monthGrid(2026, 11)
    expect(weeks).toHaveLength(5)
    expect(weeks[0]).toEqual([null, 334, 335, 336, 337, 338, 339])
    expect(weeks.flat().filter((day) => day !== null)).toHaveLength(31)
    expect(monthGrid(2027, 1)[0][0]).toBe(dayNumber(new Date(2027, 1, 1)))
  })

  it('deals a minefield that opens without guessing', () => {
    for (let day = DAY; day < DAY + 21; day += 1) {
      const { mines, x, y, level } = dailyMines(day)
      expect(clearsWithoutGuessing(mines, x, y)).toBe(true)
      expect(mines.flat().filter(Boolean)).toHaveLength(level === 'beginner' ? 10 : 40)
    }
    expect(dailyMines(DAY)).toEqual(dailyMines(DAY))
  })

  it('deals a Solitaire that can be won, checked move by move by the game itself', () => {
    const code = (card: { suit: number; rank: number }) => card.suit * 13 + card.rank - 1
    for (let day = DAY; day < DAY + 7; day += 1) {
      let game = freshKlondike(dailyKlondike(day))
      const steps = solveKlondike(game, 500)
      expect(steps).not.toBeNull()
      for (const step of steps ?? []) {
        if (step.from === 'stock')
          for (let turns = 0; !game.waste.length || code(game.waste[game.waste.length - 1]) !== step.card; turns += 1) {
            if (turns > 60) throw new Error(`Card ${step.card} never turned up on day ${day}`)
            game = drawKlondike(game, 1)
          }
        const from =
          step.from === 'stock'
            ? ({ kind: 'waste' } as const)
            : ({ kind: 'tableau', pile: step.from, index: game.tableau[step.from].length - step.count } as const)
        const next = step.to === 'home' ? toFoundation(game, from) : toTableau(game, from, step.to)
        if (!next) throw new Error(`Illegal move on day ${day}`)
        game = next
      }
      for (let more = 0; more < 200 && !klondikeWon(game); more += 1) game = autoStep(game) ?? drawKlondike(game, 1)
      expect(klondikeWon(game)).toBe(true)
    }
  }, 20_000)
})

describe('shared result', () => {
  it('leaves out what is missing', () => {
    expect(shareText({ title: 'Maze', lines: ['Out in 0:33', null, false, ' '] })).toBe('Maze\nOut in 0:33')
    expect(
      shareText({
        title: 'Five Letters',
        mode: 'Daily 23 Dec',
        lines: ['3/6'],
        grid: ['ab', 'cd'],
        url: 'https://x.test/guess',
      }),
    ).toBe('Five Letters · Daily 23 Dec\n3/6\n\nab\ncd\n\nhttps://x.test/guess')
  })

  it('draws bars and grids', () => {
    expect([...shareBar(3, 10)].filter((square) => square === '\u{1F7E9}')).toHaveLength(3)
    expect([...shareBar(50, 10)]).toHaveLength(10)
    expect([...shareBar(1, 0)].every((square) => square === '\u2B1C')).toBe(true)
    expect(shareGrid([['a', 'b']], { a: 'A' })).toEqual(['A\u2B1C'])
  })
})

describe('Higher or Lower', () => {
  it('shows honest odds', () => {
    let survived = 0
    let expected = 0
    for (let seed = 1; seed <= 4000; seed += 1) {
      const game = freshHigher(seed * 7919)
      const { higher, lower, same, total } = higherOdds(game)
      const up = higher >= lower
      expected += ((up ? higher : lower) + same) / total
      survived += callHigher(game, up).miss ? 0 : 1
    }
    expect(Math.abs(survived - expected) / 4000).toBeLessThan(0.03)
  })
})
