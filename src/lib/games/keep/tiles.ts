import { fifteenSolvable, fifteenSolved } from '../fifteen'
import { solveLights } from '../lights'
import { deck } from '../memory'
import { freshPegs } from '../pegs'
import { isBool, isInt, isList, isNullOr, isOneOf, isShape, type Test } from '../saved'
import type { Tile } from '../slide'

/** Unfinished tile and peg puzzles: what is kept, and whether it can be carried on from. */

const COUNT = isInt(0, 1e7)

// ----- 2048 -----

export type SlideRun = {
  tiles: Tile[]
  score: number
  seed: number
  nextId: number
  moves: number
  over: boolean
  /** Reached 2048 at some point. */
  won: boolean
  /** Chose to play on after 2048. */
  onward: boolean
  /** Ended once and was taken back, so its next ending is not counted again. */
  again?: boolean
}
export type SlideKeep = { run: SlideRun; prev: SlideRun | null }

/** Drops tiles already merged away and the marks that animate the last move. */
export function settleTiles(run: SlideRun): SlideRun {
  return {
    ...run,
    tiles: run.tiles.filter((tile) => tile.kind !== 'gone').map(({ id, value, row, col }) => ({ id, value, row, col })),
  }
}

const isSlideTile = isShape<Pick<Tile, 'id' | 'value' | 'row' | 'col'>>({
  id: isInt(1),
  value: (value): value is number => isInt(2, 131072)(value) && Number.isInteger(Math.log2(value)),
  row: isInt(0, 3),
  col: isInt(0, 3),
})

const isSlideRun: Test<SlideRun> = (value): value is SlideRun => {
  const shaped = isShape<Omit<SlideRun, 'again'>>({
    tiles: isList(isSlideTile, 1, 16) as Test<Tile[]>,
    score: COUNT,
    seed: isInt(0),
    nextId: isInt(1),
    moves: COUNT,
    over: isBool,
    won: isBool,
    onward: isBool,
  })
  if (!shaped(value)) return false
  const { tiles, nextId } = value
  return (
    new Set(tiles.map((tile) => tile.row * 4 + tile.col)).size === tiles.length &&
    new Set(tiles.map((tile) => tile.id)).size === tiles.length &&
    tiles.every((tile) => tile.id < nextId)
  )
}

export const isSlideKeep: Test<SlideKeep> = isShape<SlideKeep>({ run: isSlideRun, prev: isNullOr(isSlideRun) })

// ----- 15 puzzle -----

export type FifteenKeep = { tiles: number[]; moves: number; seconds: number }

export const isFifteenKeep =
  (size: number): Test<FifteenKeep> =>
  (value): value is FifteenKeep =>
    isShape<FifteenKeep>({
      tiles: isList(isInt(0, size * size - 1), size * size, size * size),
      moves: COUNT,
      seconds: COUNT,
    })(value) &&
    new Set(value.tiles).size === size * size &&
    fifteenSolvable(value.tiles) &&
    !fifteenSolved(value.tiles)

// ----- Switch Off -----

export type LightsKeep = { level: number; board: boolean[]; history: boolean[][]; moves: number; hints: number }

const isLights = isList(isBool, 25, 25)

export const isLightsKeep: Test<LightsKeep> = (value): value is LightsKeep =>
  isShape<LightsKeep>({
    level: isInt(1, 100000),
    board: isLights,
    history: isList(isLights),
    moves: COUNT,
    hints: COUNT,
  })(value) &&
  value.board.some(Boolean) &&
  !!solveLights(value.board, 5)

// ----- Peg solitaire -----

export type PegsKeep = { cells: string[]; history: string[][] }

const PEG_SHAPE = freshPegs().cells
const isPegBoard: Test<string[]> = (value): value is string[] =>
  isList(isOneOf('.', 'O', '*'), 49, 49)(value) && value.every((cell, at) => (cell === '.') === (PEG_SHAPE[at] === '.'))

export const isPegsKeep: Test<PegsKeep> = isShape<PegsKeep>({
  cells: isPegBoard,
  history: isList(isPegBoard, 1, 31),
})

// ----- Tower of Hanoi -----

export type TowersKeep = { pegs: number[][]; history: number[][][]; seconds: number }

const isTowerSet =
  (n: number): Test<number[][]> =>
  (value): value is number[][] =>
    isList(isList(isInt(1, n), 0, n), 3, 3)(value) &&
    new Set(value.flat()).size === n &&
    value.flat().length === n &&
    value.every((peg) => peg.every((disc, at) => at === 0 || disc < peg[at - 1]))

export const isTowersKeep = (n: number): Test<TowersKeep> =>
  isShape<TowersKeep>({ pegs: isTowerSet(n), history: isList(isTowerSet(n), 1, 20000), seconds: COUNT })

// ----- Matching pairs -----

export type MemoryKeep = { seed: number; up: number[]; matched: number[]; moves: number; seconds: number }

/** `matched` lists the found cards; they must be whole pairs of the deck `seed` deals. */
export const isMemoryKeep =
  (pairs: number): Test<MemoryKeep> =>
  (value): value is MemoryKeep => {
    const card = isInt(0, pairs * 2 - 1)
    const shaped = isShape<MemoryKeep>({
      seed: isInt(0),
      up: isList(card, 0, 1),
      matched: isList(card, 0, pairs * 2 - 2),
      moves: COUNT,
      seconds: COUNT,
    })
    if (!shaped(value)) return false
    const found = new Set(value.matched)
    if (found.size !== value.matched.length || value.up.some((at) => found.has(at))) return false
    const cards = deck(pairs, value.seed)
    return cards.every((face, at) => cards.every((other, to) => other !== face || found.has(at) === found.has(to)))
  }
