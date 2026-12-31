import type { Boxes } from '../boxes'
import type { Connect } from '../connect4'
import type { Draughts } from '../draughts'
import type { Five } from '../five'
import type { Reversi } from '../reversi'
import { isInt, isList, isMaybe, isOneOf, isShape, type Test } from '../saved'
import type { Ships } from '../ships'
import type { Mark } from '../tictactoe'

/** Unfinished games on a board, against the computer or a friend. */

/** `first` decides which colour is yours in some games, so it comes back with the board. */
export type BoardKeep<T> = {
  game: T
  history: T[]
  first: 'you' | 'cpu'
  /** Every move so far, for looking back afterwards. Older saves have none. */
  moves?: number[]
  hints?: number
}

/** Positions kept for Undo. */
export const UNDO_KEPT = 60

const isFirst = isOneOf('you', 'cpu')
const isCells = (count: number, min: number, max: number) => isList(isInt(min, max), count, count)
const board = <T>(test: Test<T>): Test<BoardKeep<T>> =>
  isShape<BoardKeep<T>>({
    game: test,
    history: isList(test, 0, UNDO_KEPT),
    first: isFirst,
    moves: isMaybe(isList(isInt(0, 4095), 0, 600)),
    hints: isMaybe(isInt(0, 600)),
  })

// Only unfinished positions are kept, so a finished one is not a save.

export const isDraughtsKeep = board<Draughts>(
  isShape<Draughts>({
    cells: isCells(64, -2, 2),
    turn: isOneOf(1, -1),
    over: isOneOf(0) as Test<Draughts['over']>,
    chain: isInt(-1, 63),
    quiet: isMaybe(isInt(0, 1000)),
  }),
)

export const isConnectKeep = board<Connect>(
  isShape<Connect>({
    cells: isCells(42, 0, 2),
    turn: isOneOf(1, 2),
    winner: isOneOf(0) as Test<Connect['winner']>,
  }),
)

export const isReversiKeep = board<Reversi>(
  isShape<Reversi>({
    cells: isCells(64, -1, 1),
    turn: isOneOf(1, -1),
    over: isOneOf(false) as Test<boolean>,
    passed: isMaybe(isOneOf(0, 1, -1)),
  }),
)

export const isFiveKeep = board<Five>(
  isShape<Five>({
    cells: isCells(225, 0, 2),
    turn: isOneOf(1, 2),
    winner: isOneOf(0) as Test<Five['winner']>,
  }),
)

export const isBoxesKeep = (n: number): Test<BoardKeep<Boxes>> =>
  board<Boxes>(
    isShape<Boxes>({
      n: isOneOf(n),
      h: isCells(n * (n + 1), 0, 2),
      v: isCells(n * (n + 1), 0, 2),
      owner: isCells(n * n, 0, 2),
      turn: isOneOf(1, 2),
      score: isCells(2, 0, n * n) as Test<Boxes['score']>,
      over: isOneOf(false) as Test<boolean>,
    }),
  )

// ----- Tic-tac-toe -----

export type TicKeep = { board: Mark[]; first: 'you' | 'cpu' }

export const isTicKeep: Test<TicKeep> = (value): value is TicKeep => {
  if (!isShape<TicKeep>({ board: isList(isOneOf('X', 'O', null), 9, 9), first: isFirst })(value)) return false
  const count = (mark: Mark) => value.board.filter((cell) => cell === mark).length
  const ahead = count('X') - count('O')
  return ahead === 0 || ahead === 1
}

// ----- Sea battle -----

export type ShipsKeep = { game: Ships; first: 'you' | 'cpu' }

export const isShipsKeep =
  (fleet: readonly { len: number }[]): Test<ShipsKeep> =>
  (value): value is ShipsKeep => {
    const sea = isCells(100, 0, fleet.length)
    const shots = isCells(100, 0, 3)
    const shaped = isShape<ShipsKeep>({
      first: isFirst,
      game: isShape<Ships>({
        you: sea,
        them: sea,
        yourShots: shots,
        theirShots: shots,
        turn: isOneOf('you', 'them'),
        over: isOneOf(0) as Test<Ships['over']>,
      }),
    })
    if (!shaped(value)) return false
    // Every ship is whole, on both sides.
    return [value.game.you, value.game.them].every((side) =>
      fleet.every((ship, at) => side.filter((cell) => cell === at + 1).length === ship.len),
    )
  }
