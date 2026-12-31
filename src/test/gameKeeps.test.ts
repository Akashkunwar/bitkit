import { describe, expect, it } from 'vitest'
import { dealBlackjack, freshBlackjack, hitBlackjack, standBlackjack } from '../lib/games/blackjack'
import { cpuBoxes, freshBoxes } from '../lib/games/boxes'
import { cpuConnect, freshConnect } from '../lib/games/connect4'
import { cpuDraughts, freshDraughts } from '../lib/games/draughts'
import { fifteenSolved, freshFifteen, solvedFifteen } from '../lib/games/fifteen'
import { cpuFive, freshFive } from '../lib/games/five'
import { GUESS_ROWS, isGuessWord } from '../lib/games/guess'
import { HANGMAN_LIVES, HANGMAN_WORDS } from '../lib/games/hangman'
import { callHigher, freshHigher } from '../lib/games/higher'
import {
  isBoxesKeep,
  isConnectKeep,
  isDraughtsKeep,
  isFiveKeep,
  isReversiKeep,
  isShipsKeep,
  isTicKeep,
} from '../lib/games/keep/boards'
import { isBlackjackKeep, isHigherKeep, isMasterKeep, isYachtKeep } from '../lib/games/keep/cards'
import { isKlondikeKeep, packKlondike, unpackKlondike } from '../lib/games/keep/klondike'
import { isMazeKeep } from '../lib/games/keep/maze'
import { isMinesKeep, packMask, unpackMask } from '../lib/games/keep/mines'
import { isPushKeep } from '../lib/games/keep/push'
import { isSudokuKeep, packGrid, packNotes, unpackGrid, unpackNotes } from '../lib/games/keep/sudoku'
import {
  isFifteenKeep,
  isLightsKeep,
  isMemoryKeep,
  isPegsKeep,
  isSlideKeep,
  isTowersKeep,
  settleTiles,
  type SlideRun,
} from '../lib/games/keep/tiles'
import { isGuessKeep, isHangmanKeep } from '../lib/games/keep/words'
import { autoStep, drawKlondike, freshKlondike } from '../lib/games/klondike'
import { lightsLevel, toggleLight } from '../lib/games/lights'
import { freshMaster, guessMaster } from '../lib/games/master'
import { freshMaze, mazePath } from '../lib/games/maze'
import { deck } from '../lib/games/memory'
import { emptyMask, MINES_LEVELS, placeMines, reveal } from '../lib/games/mines'
import { freshPegs, PEG_CENTRE, playPeg } from '../lib/games/pegs'
import { freshPush, LEVELS, stepPush } from '../lib/games/push'
import { mulberry32 as seededRandom } from '../lib/games/random'
import { cpuReversi, freshReversi } from '../lib/games/reversi'
import { packSaved, unpackSaved, type Test } from '../lib/games/saved'
import { cpuShoot, FLEET, fleetGrid, freshShips, placementsOf, randomPlacements, shootThem } from '../lib/games/ships'
import { freshSudoku } from '../lib/games/sudoku'
import { freshTowers, moveDisc } from '../lib/games/towers'
import { freshYacht, rollYacht, takeYacht } from '../lib/games/yacht'

/** Through JSON and back, as it is kept between visits. */
const kept = <T>(valid: Test<T>, state: unknown) =>
  unpackSaved(JSON.parse(JSON.stringify(packSaved(state, 1))), valid)?.state ?? null

/** Every copy of `state` with one value inside it replaced by nonsense. */
function* damaged(state: unknown): Generator<unknown> {
  for (const junk of [null, undefined, 'x', -7, 1e12, 0.5, [], {}]) yield junk
  if (typeof state !== 'object' || state === null) return
  const keys = Object.keys(state)
  // A long list is damaged at both ends rather than at every entry.
  for (const key of keys.length > 12 ? [...keys.slice(0, 4), ...keys.slice(-4)] : keys)
    for (const bad of damaged((state as Record<string, unknown>)[key])) {
      const copy = structuredClone(state) as Record<string, unknown>
      copy[key] = bad
      yield copy
    }
}

function survives<T>(valid: Test<T>, state: unknown) {
  expect(kept(valid, state)).toEqual(JSON.parse(JSON.stringify(state)))
  for (const broken of damaged(state)) expect(() => kept(valid, broken)).not.toThrow()
  // Whatever is wrong at the top level, it is not offered.
  for (const key of Object.keys(state as object))
    expect(kept(valid, { ...(state as object), [key]: { nonsense: true } }), key).toBeNull()
}

describe('unfinished tile puzzles', () => {
  const run: SlideRun = {
    tiles: [
      { id: 1, value: 2, row: 0, col: 0, kind: 'new' },
      { id: 2, value: 4, row: 0, col: 1, kind: 'gone' },
      { id: 3, value: 8, row: 3, col: 3, kind: 'merged' },
    ] as SlideRun['tiles'],
    score: 24,
    seed: 9,
    nextId: 4,
    moves: 6,
    over: false,
    won: false,
    onward: false,
  }

  it('2048', () => {
    const settled = settleTiles(run)
    expect(settled.tiles).toEqual([
      { id: 1, value: 2, row: 0, col: 0 },
      { id: 3, value: 8, row: 3, col: 3 },
    ])
    survives(isSlideKeep, { run: settled, prev: null })
    const spoil = (tiles: unknown[]) => kept(isSlideKeep, { run: { ...settled, tiles }, prev: null })
    expect(spoil([{ id: 1, value: 3, row: 0, col: 0 }])).toBeNull()
    expect(spoil([{ id: 9, value: 2, row: 0, col: 0 }])).toBeNull()
    expect(
      spoil([
        { id: 1, value: 2, row: 0, col: 0 },
        { id: 2, value: 2, row: 0, col: 0 },
      ]),
    ).toBeNull()
  })

  it('15 puzzle, only when it can still be solved', () => {
    const tiles = freshFifteen(seededRandom(4), 4)
    survives(isFifteenKeep(4), { tiles, moves: 4, seconds: 9 })
    const swapped = solvedFifteen(4)
    ;[swapped[0], swapped[1]] = [swapped[1], swapped[0]]
    expect(kept(isFifteenKeep(4), { tiles: swapped, moves: 4, seconds: 9 })).toBeNull()
    expect(fifteenSolved(solvedFifteen(4))).toBe(true)
    expect(kept(isFifteenKeep(4), { tiles: solvedFifteen(4), moves: 4, seconds: 9 })).toBeNull()
    expect(kept(isFifteenKeep(3), { tiles, moves: 4, seconds: 9 })).toBeNull()
  })

  it('Switch Off', () => {
    const start = lightsLevel(3)
    survives(isLightsKeep, { level: 3, board: toggleLight(start, 7), history: [start], moves: 1, hints: 0 })
    expect(
      kept(isLightsKeep, { level: 3, board: Array(25).fill(false), history: [start], moves: 1, hints: 0 }),
    ).toBeNull()
  })

  it('Peg Solitaire', () => {
    const start = freshPegs()
    const next = playPeg(playPeg(start, 10), PEG_CENTRE)
    expect(next.cells).not.toEqual(start.cells)
    survives(isPegsKeep, { cells: next.cells, history: [start.cells] })
    expect(kept(isPegsKeep, { cells: next.cells.slice().reverse().fill('O'), history: [start.cells] })).toBeNull()
  })

  it('Tower of Hanoi', () => {
    const { pegs } = freshTowers(4)
    survives(isTowersKeep(4), { pegs: moveDisc(pegs, 0, 1), history: [pegs], seconds: 3 })
    expect(kept(isTowersKeep(4), { pegs: [[1, 2, 3, 4], [], []], history: [pegs], seconds: 3 })).toBeNull()
    expect(kept(isTowersKeep(5), { pegs: moveDisc(pegs, 0, 1), history: [pegs], seconds: 3 })).toBeNull()
  })

  it('matching pairs, only in whole pairs', () => {
    const cards = deck(8, 77)
    const mate = cards.findIndex((face, at) => at > 0 && face === cards[0])
    const state = { seed: 77, up: [], matched: [0, mate], moves: 4, seconds: 20 }
    survives(isMemoryKeep(8), state)
    const other = cards.findIndex((face) => face !== cards[0])
    expect(kept(isMemoryKeep(8), { ...state, matched: [0, other] })).toBeNull()
    expect(kept(isMemoryKeep(8), { ...state, up: [0] })).toBeNull()
  })

  it('Crate Push, with every crate still there', () => {
    const start = freshPush(0)
    const next = [
      [0, 1],
      [0, -1],
      [1, 0],
      [-1, 0],
    ]
      .map(([dr, dc]) => stepPush(start, dr, dc))
      .find((state) => state.moves > 0)
    if (!next) throw new Error('No first move')
    const state = {
      level: 0,
      rows: next.rows,
      moves: next.moves,
      pushes: next.pushes,
      history: [{ rows: start.rows, moves: 0, pushes: 0 }],
    }
    survives(isPushKeep(LEVELS), state)
    expect(kept(isPushKeep(LEVELS), { ...state, level: 1 })).toBeNull()
    expect(kept(isPushKeep(LEVELS), { ...state, rows: next.rows.map((row) => row.replace('$', ' ')) })).toBeNull()
  })
})

describe('unfinished board games', () => {
  /** Lets the computer play both sides and checks that every position on the way could be kept. */
  function plays<S>(
    valid: Test<{ game: S; history: S[]; first: 'you' | 'cpu' }>,
    start: S,
    step: (state: S) => S,
    over: (state: S) => boolean,
  ) {
    const history: S[] = []
    let game = start
    let moves = 0
    while (!over(game) && moves < 60) {
      const state = { game, history: history.slice(-3), first: 'cpu' as const }
      expect(kept(valid, state), `move ${moves}`).toEqual(JSON.parse(JSON.stringify(state)))
      history.push(game)
      game = step(game)
      moves += 1
    }
    expect(moves).toBeGreaterThan(6)
    if (over(game)) expect(kept(valid, { game, history: [], first: 'you' })).toBeNull()
    survives(valid, { game: history[4], history: history.slice(0, 4), first: 'you' })
  }

  it('Checkers', () =>
    plays(
      isDraughtsKeep,
      freshDraughts(),
      (s) => cpuDraughts(s, 'easy'),
      (s) => s.over !== 0,
    ))
  it('Four in a Row', () =>
    plays(
      isConnectKeep,
      freshConnect(),
      (s) => cpuConnect(s, 'easy'),
      (s) => s.winner !== 0,
    ))
  it('Reversi', () =>
    plays(
      isReversiKeep,
      freshReversi(),
      (s) => cpuReversi(s, 'easy'),
      (s) => s.over,
    ))
  it('Five in a Row', () =>
    plays(
      isFiveKeep,
      freshFive(),
      (s) => cpuFive(s, 'easy'),
      (s) => s.winner !== 0,
    ))
  it('Dots and Boxes', () => {
    plays(
      isBoxesKeep(4),
      freshBoxes(4),
      (s) => cpuBoxes(s, 'easy'),
      (s) => s.over,
    )
    expect(kept(isBoxesKeep(5), { game: freshBoxes(4), history: [], first: 'you' })).toBeNull()
  })

  it('Tic-tac-toe', () => {
    const state = { board: ['X', null, null, null, 'O', null, null, null, null], first: 'you' }
    survives(isTicKeep, state)
    expect(kept(isTicKeep, { ...state, board: ['X', 'X', 'X', null, null, null, null, null, null] })).toBeNull()
  })

  it('Sea Battle, with your fleet drawn where you put it', () => {
    const rand = seededRandom(12)
    const places = randomPlacements(rand)
    let game = freshShips(5, fleetGrid(places))
    for (let turn = 0; turn < 6; turn += 1) {
      game =
        game.turn === 'you'
          ? shootThem(
              game,
              game.yourShots.findIndex((shot) => shot === 0),
            )
          : cpuShoot(game, 'easy', rand)
    }
    survives(isShipsKeep(FLEET), { game, first: 'you' })
    // The board draws ships from their placement, so a resumed game needs that back too.
    expect(placementsOf(game.you)).toEqual(places)
    expect(kept(isShipsKeep(FLEET), { game: { ...game, them: game.them.map(() => 0) }, first: 'you' })).toBeNull()
  })
})

describe('unfinished card, dice and code games', () => {
  it('Blackjack, only while a hand is being played', () => {
    let seed = 1
    let game = dealBlackjack(freshBlackjack(seed), 25)
    while (game.phase !== 'player') game = dealBlackjack(freshBlackjack((seed += 1)), 25)
    survives(isBlackjackKeep, game)
    const hit = hitBlackjack(game)
    if (hit.phase === 'player') expect(kept(isBlackjackKeep, hit)).not.toBeNull()
    expect(kept(isBlackjackKeep, freshBlackjack(1))).toBeNull()
    const stood = standBlackjack(game)
    if (stood.phase === 'dealer') expect(kept(isBlackjackKeep, stood)).not.toBeNull()
    // A half chip from a three to two payout is a real bank.
    expect(kept(isBlackjackKeep, { ...game, bank: 1012.5 })).not.toBeNull()
    expect(kept(isBlackjackKeep, { ...game, active: 3 })).toBeNull()
  })

  it('Higher or Lower', () => {
    let game = freshHigher(3)
    const start = game.current
    for (const guess of [true, false]) {
      const next = callHigher(game, guess)
      if (!next.over) game = next
    }
    const state = { game, trail: [start] }
    survives(isHigherKeep, state)
    // The same card twice means the pack is not a pack.
    expect(kept(isHigherKeep, { game: { ...game, deck: [game.current, ...game.deck] }, trail: [] })).toBeNull()
  })

  it('Yacht Dice, before and after the first roll', () => {
    const rand = seededRandom(8)
    survives(isYachtKeep, rollYacht(freshYacht(), rand))
    const next = takeYacht(rollYacht(freshYacht(), rand), 'chance')
    expect(kept(isYachtKeep, next)).not.toBeNull()
    expect(kept(isYachtKeep, { ...rollYacht(freshYacht(), rand), dice: [0, 0, 0, 0, 0] })).toBeNull()
  })

  it('Code Breaker, only when the marks fit the code', () => {
    const start = freshMaster(seededRandom(2))
    const wrong = start.secret.map((peg) => (peg + 1) % start.colors)
    const game = guessMaster(start, wrong)
    const state = { game, draft: [1, null, null, null] }
    survives(isMasterKeep(start.colors), state)
    const cheat = { ...game, guesses: [{ ...game.guesses[0], exact: 3, color: 1 }] }
    expect(kept(isMasterKeep(start.colors), { ...state, game: cheat })).toBeNull()
    expect(kept(isMasterKeep(start.colors + 2), state)).toBeNull()
  })

  it('Solitaire, with all 52 cards once each', () => {
    let game = freshKlondike(44)
    for (let turn = 0; turn < 8; turn += 1) game = autoStep(game) ?? drawKlondike(game, 1)
    expect(unpackKlondike(packKlondike(game))).toEqual(game)
    const text = packKlondike(game)
    survives(isKlondikeKeep, {
      seed: 44,
      game: text,
      moves: 8,
      history: [[packKlondike(freshKlondike(44)), 0]],
      seconds: 30,
    })
    expect(unpackKlondike(text.slice(2))).toBeNull()
    expect(unpackKlondike(text.slice(2, 4) + text.slice(2))).toBeNull()
    expect(unpackKlondike('')).toBeNull()
  })
})

describe('unfinished puzzles', () => {
  it('Sudoku', () => {
    const { puzzle, solution } = freshSudoku(seededRandom(6), 'easy')
    const notes = Array<number>(81).fill(0)
    const at = puzzle.indexOf(0)
    notes[at] = 0b101000001
    expect(unpackNotes(packNotes(notes))).toEqual(notes)
    expect(unpackGrid(packGrid(puzzle))).toEqual(puzzle)
    const state = {
      solution: packGrid(solution),
      given: puzzle.map((value: number) => (value ? 1 : 0)).join(''),
      grid: packGrid(puzzle),
      notes: packNotes(notes),
      history: [[packGrid(puzzle), packNotes(notes)]],
      mistakes: 1,
      hints: 0,
      seconds: 75,
    }
    survives(isSudokuKeep, state)
    expect(kept(isSudokuKeep, { ...state, grid: state.solution })).toBeNull()
    expect(kept(isSudokuKeep, { ...state, solution: '1'.repeat(81) })).toBeNull()
  })

  it('Minesweeper, upright or turned on its side, but never lost or won', () => {
    const size = MINES_LEVELS.expert
    const mines = placeMines(size.cols, size.rows, size.mines, 5, 5, 3)
    const { opened } = reveal(mines, emptyMask(size.cols, size.rows, false), 5, 5)
    const state = {
      cols: size.cols,
      rows: size.rows,
      mines: packMask(mines),
      opened: packMask(opened),
      flags: packMask(emptyMask(size.cols, size.rows, false)),
      seconds: 12,
    }
    expect(unpackMask(state.mines, size.cols)).toEqual(mines)
    survives(isMinesKeep(size), state)
    expect(kept(isMinesKeep(size), { ...state, cols: size.rows, rows: size.cols })).not.toBeNull()
    expect(kept(isMinesKeep(size), { ...state, cols: 1, rows: size.cols * size.rows })).toBeNull()
    expect(kept(isMinesKeep(size), { ...state, opened: state.mines })).toBeNull()
    const won = [...state.mines].map((mine) => (mine === '1' ? '0' : '1')).join('')
    expect(kept(isMinesKeep(size), { ...state, opened: won })).toBeNull()
    expect(kept(isMinesKeep(MINES_LEVELS.beginner), state)).toBeNull()
  })

  it('Maze, only along open passages', () => {
    const [w, h] = [15, 11]
    const maze = freshMaze(21, w, h)
    const path = mazePath(maze).map(({ r, c }) => r * w + c)
    const trail = path[0] === 0 ? path.slice(0, 6) : [0, ...path.slice(0, 5)]
    const state = { seed: 21, at: trail[trail.length - 1], frames: 300, hints: 1, trail, visited: trail }
    survives(isMazeKeep(w, h), state)
    expect(kept(isMazeKeep(w, h), { ...state, at: 40, trail: [0, 40] })).toBeNull()
  })

  it('Hangman and Five Letters', () => {
    const category = Object.keys(HANGMAN_WORDS)[0] as keyof typeof HANGMAN_WORDS
    const word = HANGMAN_WORDS[category][0]
    const valid = isHangmanKeep(HANGMAN_WORDS, HANGMAN_LIVES)
    const state = { word, category, guessed: [word[0]] }
    survives(valid, state)
    expect(kept(valid, { ...state, word: 'NOT IN THE LIST' })).toBeNull()
    expect(kept(valid, { ...state, category: 'toString' })).toBeNull()
    expect(kept(valid, { ...state, guessed: [...new Set(word.replace(/[^A-Z]/g, ''))] })).toBeNull()

    const guesses = isGuessKeep(isGuessWord, GUESS_ROWS)
    survives(guesses, { word: 'CRANE', guesses: ['MOIST'] })
    expect(kept(guesses, { word: 'CRANE', guesses: ['CRANE'] })).toBeNull()
    expect(kept(guesses, { word: 'CRANE', guesses: ['ZZZZZ'] })).toBeNull()
    expect(kept(guesses, { word: 'CRANE', guesses: [] })).toBeNull()
  })
})
