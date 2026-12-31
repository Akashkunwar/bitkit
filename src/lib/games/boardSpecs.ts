import { bestBoxesEdge, freshBoxes, playBoxes, type Boxes } from './boxes'
import type { Rated } from './boardReview'
import { bestConnectColumn, dropConnect, dropRow, freshConnect, rateConnect, type Connect } from './connect4'
import {
  bestDraughtTurn,
  DRAUGHTS_DRAW,
  freshDraughts,
  playDraughts,
  rateDraughts,
  stepCode,
  type Draughts,
} from './draughts'
import { bestFiveMove, FIVE_N, freshFive, playFive, rateFive, type Five } from './five'
import { bestReversiMove, freshReversi, playReversi, rateReversi, reversiScore, type Reversi } from './reversi'
import { bestMove, winner, type Mark } from './tictactoe'

/**
 * What the board games have in common, so that one piece of code can send any
 * of them as a link, give a hint, and look back over a finished game. A move is
 * one whole number and a game is the list of its moves.
 */
export type BoardSpec<S> = {
  id: string
  /** The first position. `opts` is what was chosen before the game, such as the board size. */
  start: (opts: string) => S | null
  /** The position after a move, or null when the rules do not allow it. */
  play: (state: S, move: number) => S | null
  /** Who moves next: 0 for the side that goes first in a game by link, 1 for the other. */
  turn: (state: S) => 0 | 1
  /** 0 or 1 for the side that won, 2 for a draw, null while the game goes on. */
  end: (state: S) => 0 | 1 | 2 | null
  /** One more than the largest move. */
  size: number
  /** A strong move for the side to move, or -1. */
  best: (state: S) => number
  /** How the choices would turn out; games without it have no review. */
  rate?: (state: S, played: number) => Rated[]
  /** The squares to light up for a move. */
  squares: (move: number, state: S) => number[]
  /** A move in words, in the position it was played from. */
  name: (move: number, L: (en: string, hi: string) => string) => string
}

const other = (condition: boolean): 0 | 1 => (condition ? 0 : 1)
const changed = <S>(before: S, after: S): S | null => (after === before ? null : after)

const square = (index: number) => `${'ABCDEFGH'[index & 7]}${8 - (index >> 3)}`

export const DRAUGHTS_SPEC: BoardSpec<Draughts> = {
  id: 'draughts',
  start: (opts) => (opts === '1' ? freshDraughts(1) : opts === '2' ? freshDraughts(-1) : null),
  play: (state, move) => changed(state, playDraughts(state, { from: move >> 6, to: move & 63, capture: -1 })),
  turn: (state) => other(state.turn === 1),
  end: (state) => (!state.over ? null : state.over === DRAUGHTS_DRAW ? 2 : other(state.over === 1)),
  size: 4096,
  best: (state) => {
    const [step] = bestDraughtTurn(state)
    return step ? stepCode(step) : -1
  },
  rate: (state) => rateDraughts(state),
  squares: (move) => [move >> 6, move & 63],
  name: (move, L) => L(`${square(move >> 6)} to ${square(move & 63)}`, `${square(move >> 6)} से ${square(move & 63)}`),
}

export const CONNECT_SPEC: BoardSpec<Connect> = {
  id: 'connect',
  start: (opts) => (opts === '1' ? freshConnect(1) : opts === '2' ? freshConnect(2) : null),
  play: (state, move) => changed(state, dropConnect(state, move)),
  turn: (state) => other(state.turn === 1),
  end: (state) => (!state.winner ? null : state.winner === 3 ? 2 : other(state.winner === 1)),
  size: 7,
  best: (state) => bestConnectColumn(state),
  rate: (state) => rateConnect(state),
  squares: (move, state) => {
    const row = dropRow(state.cells, move)
    return row < 0 ? [] : [row * 7 + move]
  },
  name: (move, L) => L(`column ${move + 1}`, `कॉलम ${move + 1}`),
}

export const REVERSI_SPEC: BoardSpec<Reversi> = {
  id: 'reversi',
  start: (opts) => (opts === '1' ? freshReversi() : null),
  play: (state, move) => changed(state, playReversi(state, move)),
  turn: (state) => other(state.turn === 1),
  end: (state) => {
    if (!state.over) return null
    const { you, them } = reversiScore(state.cells)
    return you === them ? 2 : other(you > them)
  },
  size: 64,
  best: (state) => bestReversiMove(state),
  rate: (state) => rateReversi(state),
  squares: (move) => [move],
  name: (move) => `${'ABCDEFGH'[move & 7]}${(move >> 3) + 1}`,
}

export const FIVE_SPEC: BoardSpec<Five> = {
  id: 'five',
  start: (opts) => (opts === '1' ? freshFive() : null),
  play: (state, move) => changed(state, playFive(state, move)),
  turn: (state) => other(state.turn === 1),
  end: (state) => (!state.winner ? null : state.winner === 3 ? 2 : other(state.winner === 1)),
  size: FIVE_N * FIVE_N,
  best: (state) => (state.winner ? -1 : bestFiveMove(state.cells, state.turn)),
  rate: (state, played) => rateFive(state, [played]),
  squares: (move) => [move],
  name: (move) => `${String.fromCharCode(65 + (move % FIVE_N))}${FIVE_N - Math.floor(move / FIVE_N)}`,
}

/** Lines across come first, then the lines down. `opts` is the size and who begins: "41" is 4 by 4, side one first. */
export const BOXES_SPEC: BoardSpec<Boxes> = {
  id: 'boxes',
  start: (opts) => (/^[3-6][12]$/.test(opts) ? freshBoxes(Number(opts[0]), Number(opts[1]) as 1 | 2) : null),
  play: (state, move) =>
    changed(state, move < state.h.length ? playBoxes(state, 'h', move) : playBoxes(state, 'v', move - state.h.length)),
  turn: (state) => other(state.turn === 1),
  end: (state) => (!state.over ? null : state.score[0] === state.score[1] ? 2 : other(state.score[0] > state.score[1])),
  size: 84,
  best: (state) => {
    const edge = bestBoxesEdge(state)
    return edge ? (edge.kind === 'h' ? edge.index : state.h.length + edge.index) : -1
  },
  squares: (move) => [move],
  name: (_move, L) => L('the marked line', 'निशान वाली रेखा'),
}

export type Tic = Mark[]

export const TIC_SPEC: BoardSpec<Tic> = {
  id: 'tictactoe',
  start: (opts) => (opts === '1' ? Array<Mark>(9).fill(null) : null),
  play: (board, move) => {
    if (winner(board) || move < 0 || move > 8 || board[move]) return null
    const next = board.slice()
    next[move] = board.filter(Boolean).length % 2 === 0 ? 'X' : 'O'
    return next
  },
  turn: (board) => other(board.filter(Boolean).length % 2 === 0),
  end: (board) => {
    const result = winner(board)
    return !result ? null : result === 'draw' ? 2 : other(result === 'X')
  },
  size: 9,
  best: (board) => (winner(board) ? -1 : bestMove(board, board.filter(Boolean).length % 2 === 0 ? 'X' : 'O')),
  squares: (move) => [move],
  name: (move, L) =>
    L(
      `row ${Math.floor(move / 3) + 1}, column ${(move % 3) + 1}`,
      `पंक्ति ${Math.floor(move / 3) + 1}, कॉलम ${(move % 3) + 1}`,
    ),
}

/** Every position of a game, the first one included, or null when a move in the list is not allowed. */
export function replay<S>(spec: BoardSpec<S>, opts: string, moves: number[]): S[] | null {
  const first = spec.start(opts)
  if (!first) return null
  const out = [first]
  for (const move of moves) {
    const next = spec.play(out[out.length - 1], move)
    if (!next) return null
    out.push(next)
  }
  return out
}
