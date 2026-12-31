import { describe, expect, it } from 'vitest'
import { mulberry32 } from '../lib/games/random'
import {
  bestDraughtTurn,
  draughtMoves,
  draughtTurns,
  DRAUGHTS_DRAW,
  freshDraughts,
  playDraughts,
  type Draughts,
} from '../lib/games/draughts'
import { bestConnectColumn, dropConnect, freshConnect, winningCells } from '../lib/games/connect4'
import { bestReversiMove, freshReversi, playReversi, reversiMoves, type Reversi } from '../lib/games/reversi'
import { bestFiveMove, findFive, FIVE_N, freshFive, playFive } from '../lib/games/five'
import { bestBoxesEdge, freshBoxes, playBoxes, sides } from '../lib/games/boxes'
import { aimShot, canPlace, fire, FLEET, fleetGrid, HIT, MISS, randomPlacements, SEA, SUNK } from '../lib/games/ships'

function board(pieces: Record<number, number>, turn: 1 | -1 = 1): Draughts {
  const cells = Array(64).fill(0)
  for (const [at, piece] of Object.entries(pieces)) cells[Number(at)] = piece
  return { cells, turn, over: 0, chain: -1, quiet: 0 }
}

describe('checkers', () => {
  it('makes a capture compulsory', () => {
    // Red man on 42 can jump 33 to 24; the man on 46 must not be offered a quiet move.
    const state = board({ 42: 1, 33: -1, 46: 1, 0: -1 })
    const moves = draughtMoves(state.cells, 1)
    expect(moves.every((move) => move.capture >= 0)).toBe(true)
    expect(moves).toEqual([{ from: 42, to: 24, capture: 33 }])
  })

  it('chains jumps with the same piece', () => {
    const state = board({ 56: 1, 49: -1, 35: -1, 7: -1 })
    const first = playDraughts(state, { from: 56, to: 42, capture: 49 })
    expect(first.turn).toBe(1)
    expect(first.chain).toBe(42)
    const second = playDraughts(first, { from: 42, to: 28, capture: 35 })
    expect(second.turn).toBe(-1)
    expect(second.cells[28]).toBe(1)
    const turns = draughtTurns(state)
    expect(turns).toHaveLength(1)
    expect(turns[0].moves).toHaveLength(2)
  })

  it('lets kings move backwards and men only forwards', () => {
    const man = board({ 36: 1, 0: -1 })
    expect(
      draughtMoves(man.cells, 1)
        .map((move) => move.to)
        .sort(),
    ).toEqual([27, 29])
    const king = board({ 36: 2, 0: -1 })
    expect(
      draughtMoves(king.cells, 1)
        .map((move) => move.to)
        .sort(),
    ).toEqual([27, 29, 43, 45])
  })

  it('ends the game when the other side has no move', () => {
    const state = board({ 42: 1, 33: -1 })
    const next = playDraughts(state, { from: 42, to: 24, capture: 33 })
    expect(next.over).toBe(1)
  })

  it('calls a draw after forty quiet moves each', () => {
    const state = { ...board({ 36: 2, 0: -2 }), quiet: 79 }
    const next = playDraughts(state, { from: 36, to: 27, capture: -1 })
    expect(next.over).toBe(DRAUGHTS_DRAW)
  })

  it('takes a free piece and plays a legal opening', () => {
    const state = board({ 42: 1, 33: -1, 0: -1 }, -1)
    // White to move: 33 can jump 42 only if 51 is empty; it is.
    expect(bestDraughtTurn(state, 'hard')).toEqual([{ from: 33, to: 51, capture: 42 }])
    const opening = bestDraughtTurn(freshDraughts(), 'medium', mulberry32(1))
    expect(draughtTurns(freshDraughts()).some((turn) => turn.moves[0].from === opening[0].from)).toBe(true)
  })
})

describe('four in a row', () => {
  it('lists every winning cell', () => {
    let state = freshConnect()
    for (const col of [0, 6, 1, 6, 2, 6, 3]) state = dropConnect(state, col)
    expect(state.winner).toBe(1)
    expect(winningCells(state.cells).sort((a, b) => a - b)).toEqual([35, 36, 37, 38])
  })

  it('wins when it can and blocks when it must', () => {
    let state = freshConnect()
    for (const col of [0, 1, 0, 1, 0]) state = dropConnect(state, col)
    // Player 2 to move must block column 0.
    expect(bestConnectColumn(state, 'medium', mulberry32(2))).toBe(0)
    let win = freshConnect()
    for (const col of [3, 0, 3, 0, 3, 1]) win = dropConnect(win, col)
    expect(bestConnectColumn(win, 'easy', mulberry32(3))).toBe(3)
  })

  it('beats the easy level from the hard level', () => {
    let state = freshConnect()
    const rand = mulberry32(7)
    while (!state.winner) state = dropConnect(state, bestConnectColumn(state, state.turn === 1 ? 'hard' : 'easy', rand))
    expect(state.winner).toBe(1)
  })
})

describe('reversi', () => {
  it('passes when one side has no move and ends when neither has', () => {
    let passes = 0
    for (let seed = 1; seed < 40; seed += 1) {
      const rand = mulberry32(seed)
      let state = freshReversi()
      while (!state.over) {
        const moves = reversiMoves(state.cells, state.turn)
        state = playReversi(state, moves[Math.floor(rand() * moves.length)])
        if (state.passed && !state.over) {
          passes += 1
          expect(state.turn).toBe(-state.passed)
          expect(reversiMoves(state.cells, state.passed)).toHaveLength(0)
        }
      }
      expect(reversiMoves(state.cells, 1)).toHaveLength(0)
      expect(reversiMoves(state.cells, -1)).toHaveLength(0)
    }
    expect(passes).toBeGreaterThan(0)
  })

  it('takes a corner when offered', () => {
    const cells = Array(64).fill(0)
    cells[9] = 1
    cells[18] = 1
    cells[27] = -1
    cells[36] = 1
    const state: Reversi = { cells, turn: -1, over: false, passed: 0 }
    expect(bestReversiMove(state, 'hard')).toBe(0)
    expect(bestReversiMove(state, 'medium', mulberry32(4))).toBe(0)
  })

  it('only plays legal squares at every level', () => {
    for (const level of ['easy', 'medium'] as const) {
      let state = freshReversi()
      const rand = mulberry32(9)
      for (let ply = 0; ply < 20 && !state.over; ply += 1) {
        const move = bestReversiMove(state, level, rand)
        expect(reversiMoves(state.cells, state.turn)).toContain(move)
        state = playReversi(state, move)
      }
    }
  })
})

describe('gomoku', () => {
  it('finds the winning five', () => {
    let state = freshFive()
    for (const index of [0, 30, 1, 31, 2, 32, 3, 33, 4]) state = playFive(state, index)
    expect(state.winner).toBe(1)
    expect(findFive(state.cells)).toEqual([0, 1, 2, 3, 4])
  })

  it('blocks an open four and completes its own', () => {
    const cells = Array(FIVE_N * FIVE_N).fill(0)
    const mid = 7 * FIVE_N
    for (const col of [4, 5, 6, 7]) cells[mid + col] = 1
    cells[0] = 2
    expect([mid + 3, mid + 8]).toContain(bestFiveMove(cells, 2, 'easy', mulberry32(1)))
    for (const col of [4, 5, 6, 7]) cells[2 * FIVE_N + col] = 2
    expect([2 * FIVE_N + 3, 2 * FIVE_N + 8]).toContain(bestFiveMove(cells, 2, 'medium', mulberry32(1)))
  })

  it('answers an open three', () => {
    const cells = Array(FIVE_N * FIVE_N).fill(0)
    const mid = 7 * FIVE_N
    for (const col of [5, 6, 7]) cells[mid + col] = 1
    cells[6 * FIVE_N + 6] = 2
    cells[8 * FIVE_N + 8] = 2
    expect([mid + 4, mid + 8, mid + 3, mid + 9]).toContain(bestFiveMove(cells, 2, 'hard'))
  })
})

describe('dots and boxes', () => {
  it('sizes the board and gives an extra turn for a box', () => {
    let state = freshBoxes(3)
    expect(state.h).toHaveLength(12)
    expect(state.v).toHaveLength(12)
    state = playBoxes(state, 'h', 0)
    state = playBoxes(state, 'h', 3)
    state = playBoxes(state, 'v', 0)
    expect(state.turn).toBe(2)
    state = playBoxes(state, 'v', 1)
    expect(state.owner[0]).toBe(2)
    expect(state.turn).toBe(2)
    expect(state.h[0]).toBe(1)
    expect(state.v[1]).toBe(2)
  })

  it('takes an offered box and never hands over a third side early', () => {
    let state = freshBoxes(4)
    state = playBoxes(state, 'h', 0)
    state = playBoxes(state, 'h', 4)
    state = playBoxes(state, 'v', 0)
    const take = bestBoxesEdge(state, 'medium', mulberry32(1))
    expect(take).toEqual({ kind: 'v', index: 1 })
    const fresh = freshBoxes(4)
    const rand = mulberry32(5)
    let game = fresh
    for (let k = 0; k < 8; k += 1) {
      const edge = bestBoxesEdge(game, 'hard', rand)!
      game = playBoxes(game, edge.kind, edge.index)
      expect(game.owner.every((_, box) => sides(game, box) < 3)).toBe(true)
    }
  })

  it('hard beats easy', () => {
    let state = freshBoxes(4)
    const rand = mulberry32(11)
    while (!state.over) {
      const edge = bestBoxesEdge(state, state.turn === 1 ? 'hard' : 'easy', rand)!
      state = playBoxes(state, edge.kind, edge.index)
    }
    expect(state.score[0]).toBeGreaterThan(state.score[1])
  })
})

describe('sea battle', () => {
  it('places a legal random fleet', () => {
    const grid = fleetGrid(randomPlacements(mulberry32(3)))
    FLEET.forEach((ship, i) => expect(grid.filter((cell) => cell === i + 1)).toHaveLength(ship.len))
    expect(canPlace(grid, 0, grid.indexOf(2), true)).toBe(false)
  })

  it('marks a whole ship sunk on its last hit', () => {
    const grid = fleetGrid([
      { at: 0, horiz: true },
      { at: 20, horiz: true },
      { at: 40, horiz: true },
      { at: 60, horiz: true },
      { at: 80, horiz: true },
    ])
    let shots = Array(SEA * SEA).fill(0)
    let result = fire(grid, shots, 80)
    expect(result.result).toBe('hit')
    shots = result.shots
    result = fire(grid, shots, 81)
    expect(result.result).toBe('sunk')
    expect(result.shots[80]).toBe(SUNK)
    expect(fire(grid, shots, 99).result).toBe('miss')
  })

  it('follows a line of hits', () => {
    const shots = Array(SEA * SEA).fill(0)
    shots[44] = HIT
    shots[45] = HIT
    shots[43] = MISS
    for (const level of ['medium', 'hard'] as const) {
      expect(aimShot(shots, [5, 4, 3, 3, 2], level, mulberry32(2))).toBe(46)
    }
  })
})
