/**
 * Reversi. 1 is black and moves first, -1 is white. A move must flank and
 * flip at least one disc; a side with no move passes, and the game ends when
 * neither side can move.
 */
import { chanceOf, type Rated } from './boardReview'

const DIRS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
]

export type Reversi = {
  cells: number[]
  turn: 1 | -1
  over: boolean
  /** The side that had to pass on the last change of turn, else 0. */
  passed?: 0 | 1 | -1
}

export function freshReversi(): Reversi {
  const cells = Array(64).fill(0)
  cells[27] = -1
  cells[28] = 1
  cells[35] = 1
  cells[36] = -1
  return { cells, turn: 1, over: false, passed: 0 }
}

export function flips(cells: number[], index: number, player: number): number[] {
  if (cells[index] !== 0) return []
  const row = index >> 3
  const col = index & 7
  const out: number[] = []
  for (const [dr, dc] of DIRS) {
    const line: number[] = []
    let r = row + dr
    let c = col + dc
    while (r >= 0 && c >= 0 && r < 8 && c < 8 && cells[r * 8 + c] === -player) {
      line.push(r * 8 + c)
      r += dr
      c += dc
    }
    if (line.length && r >= 0 && c >= 0 && r < 8 && c < 8 && cells[r * 8 + c] === player) out.push(...line)
  }
  return out
}

export function reversiMoves(cells: number[], player: number): number[] {
  const out: number[] = []
  for (let index = 0; index < 64; index += 1)
    if (cells[index] === 0 && flips(cells, index, player).length) out.push(index)
  return out
}

export function playReversi(state: Reversi, index: number): Reversi {
  if (state.over) return state
  const gained = flips(state.cells, index, state.turn)
  if (!gained.length) return state
  const cells = state.cells.slice()
  cells[index] = state.turn
  gained.forEach((cell) => {
    cells[cell] = state.turn
  })
  return advance({ cells, turn: (state.turn * -1) as 1 | -1, over: false, passed: 0 })
}

function any(cells: number[], player: number) {
  for (let index = 0; index < 64; index += 1) if (cells[index] === 0 && flips(cells, index, player).length) return true
  return false
}

function advance(state: Reversi): Reversi {
  if (any(state.cells, state.turn)) return state
  const other = (state.turn * -1) as 1 | -1
  if (any(state.cells, other)) return { ...state, turn: other, passed: state.turn }
  return { ...state, over: true }
}

export function reversiScore(cells: number[]) {
  return {
    you: cells.filter((cell) => cell === 1).length,
    them: cells.filter((cell) => cell === -1).length,
  }
}

// Classic square weights: corners are gold, the squares next to them are poison while the corner is empty.
const WEIGHTS = [
  120, -20, 20, 5, 5, 20, -20, 120, -20, -40, -5, -5, -5, -5, -40, -20, 20, -5, 15, 3, 3, 15, -5, 20, 5, -5, 3, 3, 3, 3,
  -5, 5, 5, -5, 3, 3, 3, 3, -5, 5, 20, -5, 15, 3, 3, 15, -5, 20, -20, -40, -5, -5, -5, -5, -40, -20, 120, -20, 20, 5, 5,
  20, -20, 120,
]

const CORNERS: [number, number[]][] = [
  [0, [1, 8, 9]],
  [7, [6, 14, 15]],
  [56, [48, 49, 57]],
  [63, [54, 55, 62]],
]

/** Position value for `me`: square weights, mobility, and disc count late in the game. */
export function evaluateReversi(cells: number[], me: 1 | -1): number {
  let empties = 0
  let positional = 0
  let discs = 0
  for (let index = 0; index < 64; index += 1) {
    const cell = cells[index]
    if (!cell) {
      empties += 1
      continue
    }
    positional += WEIGHTS[index] * cell * me
    discs += cell * me
  }
  // Squares beside a taken corner are safe, so drop their penalty.
  for (const [corner, around] of CORNERS) {
    if (!cells[corner]) continue
    for (const square of around) if (cells[square]) positional -= WEIGHTS[square] * cells[square] * me
  }
  const mine = reversiMoves(cells, me).length
  const theirs = reversiMoves(cells, -me).length
  const mobility = mine + theirs ? (100 * (mine - theirs)) / (mine + theirs) : 0
  const late = empties < 16 ? (16 - empties) * 2.5 : 0
  return positional + mobility * 1.2 + discs * late
}

type Search = { nodes: number; budget: number; aborted: boolean }

function negamax(state: Reversi, me: 1 | -1, depth: number, alpha: number, beta: number, search: Search): number {
  search.nodes += 1
  if (search.nodes > search.budget) {
    search.aborted = true
    return 0
  }
  if (state.over) {
    const { you, them } = reversiScore(state.cells)
    const diff = (you - them) * me
    return diff > 0 ? 10000 + diff : diff < 0 ? -10000 + diff : 0
  }
  // `advance` may hand the move back after a pass, so score from the side to move.
  if (state.turn !== me) return -negamax(state, (me * -1) as 1 | -1, depth, -beta, -alpha, search)
  if (depth <= 0) return evaluateReversi(state.cells, me)
  const moves = reversiMoves(state.cells, me).sort((a, b) => WEIGHTS[b] - WEIGHTS[a])
  let best = -Infinity
  for (const move of moves) {
    const value = -negamax(playReversi(state, move), (me * -1) as 1 | -1, depth - 1, -beta, -alpha, search)
    if (search.aborted) return 0
    if (value > best) best = value
    if (value > alpha) alpha = value
    if (alpha >= beta) break
  }
  return best
}

export type Level = 'easy' | 'medium' | 'hard'

/** The computer's square for the side to move, or -1 when it must pass. */
export function bestReversiMove(state: Reversi, level: Level = 'hard', rand: () => number = Math.random): number {
  const me = state.turn
  const moves = reversiMoves(state.cells, me)
  if (!moves.length || state.over) return -1
  if (moves.length === 1) return moves[0]
  if (level === 'easy') {
    // Grabs the most discs with some randomness, but still takes a corner when it sees one.
    const corner = moves.find((move) => WEIGHTS[move] === 120)
    if (corner !== undefined && rand() < 0.7) return corner
    if (rand() < 0.35) return moves[Math.floor(rand() * moves.length)]
    const gains = moves.map((move) => flips(state.cells, move, me).length + rand() * 2)
    return moves[gains.indexOf(Math.max(...gains))]
  }
  const empties = state.cells.filter((cell) => cell === 0).length
  const maxDepth = level === 'medium' ? 3 : empties <= 12 ? empties : 6
  const budget = level === 'medium' ? 20000 : 150000
  let choice = moves.slice().sort((a, b) => WEIGHTS[b] - WEIGHTS[a])[0]
  for (let depth = 1; depth <= maxDepth; depth += 1) {
    const search: Search = { nodes: 0, budget, aborted: false }
    let best = -Infinity
    let pick = choice
    const scored: { move: number; value: number }[] = []
    for (const move of [choice, ...moves.filter((item) => item !== choice)]) {
      const beta = level === 'hard' ? -best : Infinity
      const value = -negamax(playReversi(state, move), (me * -1) as 1 | -1, depth - 1, -Infinity, beta, search)
      if (search.aborted) break
      scored.push({ move, value })
      if (value > best) {
        best = value
        pick = move
      }
    }
    if (search.aborted) break
    if (level === 'medium') {
      const top = scored.filter((item) => item.value >= best - 8)
      pick = top[Math.floor(rand() * top.length)].move
    }
    choice = pick
  }
  return choice
}

export function cpuReversi(state: Reversi, level: Level = 'hard'): Reversi {
  if (state.over) return state
  const move = bestReversiMove(state, level)
  return move < 0 ? state : playReversi(state, move)
}

/** How each legal square would turn out for the side to move: 0 lost, 1 won, 0.5 even. */
export function rateReversi(state: Reversi): Rated[] {
  if (state.over) return []
  const me = state.turn
  const empties = state.cells.filter((cell) => cell === 0).length
  const rate = (depth: number, budget: number): Rated[] | null => {
    const search: Search = { nodes: 0, budget, aborted: false }
    const out: Rated[] = []
    for (const move of reversiMoves(state.cells, me)) {
      const value = -negamax(playReversi(state, move), (me * -1) as 1 | -1, depth - 1, -Infinity, Infinity, search)
      if (search.aborted) return null
      out.push({ move, chance: chanceOf(value, 110, 9000) })
    }
    return out
  }
  // Played out to the end when few squares are left, so the last dozen moves are judged exactly.
  return (empties <= 10 ? rate(empties, 160000) : null) ?? rate(4, 60000) ?? rate(2, Infinity) ?? []
}
