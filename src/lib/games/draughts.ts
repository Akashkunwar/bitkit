/**
 * Checkers (American rules) on an 8x8 board. Side 1 sits at the bottom and
 * moves up; side -1 starts at the top. Men are ±1, kings ±2. Captures are
 * compulsory, a capturing piece keeps jumping while it can, men jump only
 * forwards, and a man that reaches the far row is crowned and its turn ends.
 * A side with no legal move loses. Forty moves each without a capture or a
 * man moving is a draw.
 */
import { chanceOf, type Rated } from './boardReview'

export type Move = { from: number; to: number; capture: number }
export type Draughts = {
  cells: number[]
  turn: 1 | -1
  /** 0 playing, 1 or -1 that side won, 2 drawn. */
  over: 0 | 1 | -1 | 2
  /** The square of a piece in the middle of a multi-jump, else -1. */
  chain: number
  /** Plies since the last capture or man move. */
  quiet?: number
}

export const DRAUGHTS_DRAW = 2
const QUIET_LIMIT = 80

function inside(row: number, col: number) {
  return row >= 0 && col >= 0 && row < 8 && col < 8
}

export function freshDraughts(first: 1 | -1 = 1): Draughts {
  const cells = Array(64).fill(0)
  for (let row = 0; row < 8; row += 1) {
    for (let col = 0; col < 8; col += 1) {
      if ((row + col) % 2 === 0) continue
      if (row < 3) cells[row * 8 + col] = -1
      if (row > 4) cells[row * 8 + col] = 1
    }
  }
  return { cells, turn: first, over: 0, chain: -1, quiet: 0 }
}

/** Legal single steps for `side`. Jumps exclude quiet moves; `onlyFrom` limits to one piece. */
export function draughtMoves(cells: number[], side: 1 | -1, onlyFrom = -1): Move[] {
  const quiet: Move[] = []
  const jumps: Move[] = []
  for (let index = 0; index < 64; index += 1) {
    const piece = cells[index]
    if (piece * side <= 0) continue
    if (onlyFrom >= 0 && index !== onlyFrom) continue
    const row = index >> 3
    const col = index & 7
    const dirs = Math.abs(piece) === 2 ? [-1, 1] : [side === 1 ? -1 : 1]
    for (const dr of dirs) {
      for (const dc of [-1, 1]) {
        const r = row + dr
        const c = col + dc
        if (!inside(r, c)) continue
        const mid = r * 8 + c
        if (cells[mid] === 0) {
          quiet.push({ from: index, to: mid, capture: -1 })
          continue
        }
        const r2 = row + dr * 2
        const c2 = col + dc * 2
        if (!inside(r2, c2)) continue
        const land = r2 * 8 + c2
        if (cells[mid] * side < 0 && cells[land] === 0) jumps.push({ from: index, to: land, capture: mid })
      }
    }
  }
  return jumps.length ? jumps : quiet
}

/** The moves available right now, respecting a jump in progress. */
export function legalDraughts(state: Draughts): Move[] {
  if (state.over) return []
  return draughtMoves(state.cells, state.turn, state.chain)
}

function crown(piece: number, to: number) {
  const row = to >> 3
  if (piece === 1 && row === 0) return 2
  if (piece === -1 && row === 7) return -2
  return piece
}

export function playDraughts(state: Draughts, move: Move): Draughts {
  if (state.over) return state
  const allowed = draughtMoves(state.cells, state.turn, state.chain)
  const legal = allowed.find((item) => item.from === move.from && item.to === move.to)
  if (!legal) return state
  const cells = state.cells.slice()
  const before = cells[legal.from]
  const piece = crown(before, legal.to)
  cells[legal.from] = 0
  if (legal.capture >= 0) cells[legal.capture] = 0
  cells[legal.to] = piece
  const quiet = legal.capture >= 0 || Math.abs(before) === 1 ? 0 : (state.quiet ?? 0) + 1
  // Reaching the back rank crowns the man and ends the turn, even mid-capture.
  if (legal.capture >= 0 && piece === before) {
    const more = draughtMoves(cells, state.turn, legal.to).filter((item) => item.capture >= 0)
    if (more.length) return { cells, turn: state.turn, over: 0, chain: legal.to, quiet }
  }
  const turn = (state.turn * -1) as 1 | -1
  const stuck = draughtMoves(cells, turn).length === 0
  const over = stuck ? state.turn : quiet >= QUIET_LIMIT ? DRAUGHTS_DRAW : 0
  return { cells, turn, over, chain: -1, quiet }
}

export function countDraughts(cells: number[]) {
  let side1 = 0
  let side2 = 0
  for (const cell of cells) {
    if (cell > 0) side1 += 1
    else if (cell < 0) side2 += 1
  }
  return { side1, side2 }
}

/** Every complete turn (a quiet move, or a whole chain of jumps) from `state`. */
export function draughtTurns(state: Draughts): { moves: Move[]; result: Draughts }[] {
  const out: { moves: Move[]; result: Draughts }[] = []
  const walk = (current: Draughts, path: Move[]) => {
    for (const move of legalDraughts(current)) {
      const next = playDraughts(current, move)
      const moves = [...path, move]
      if (!next.over && next.turn === current.turn && next.chain >= 0) walk(next, moves)
      else out.push({ moves, result: next })
    }
  }
  if (!state.over) walk(state, [])
  return out
}

const CENTER = new Set([18, 21, 26, 29, 34, 37, 42, 45, 27, 28, 35, 36])

/** Position value for `side`, in hundredths of a man. */
export function evaluateDraughts(cells: number[], side: 1 | -1): number {
  let mine = 0
  let theirs = 0
  let score = 0
  for (let index = 0; index < 64; index += 1) {
    const piece = cells[index]
    if (!piece) continue
    const owner = piece > 0 ? 1 : -1
    const row = index >> 3
    let value: number
    if (Math.abs(piece) === 2) {
      value = 165 + (CENTER.has(index) ? 6 : 0)
    } else {
      const advanced = owner === 1 ? 7 - row : row
      const home = owner === 1 ? row === 7 : row === 0
      value = 100 + advanced * 4 + (home ? 10 : 0) + (CENTER.has(index) ? 5 : 0)
    }
    if (owner === side) {
      score += value
      mine += 1
    } else {
      score -= value
      theirs += 1
    }
  }
  // When ahead, trading down is good: the same lead counts for more on an emptier board.
  if (mine !== theirs) score += Math.sign(mine - theirs) * (24 - mine - theirs) * 4
  return score
}

const WIN = 100000

type Search = { nodes: number; budget: number; aborted: boolean }

function negamax(state: Draughts, depth: number, alpha: number, beta: number, ply: number, search: Search): number {
  search.nodes += 1
  if (search.nodes > search.budget) {
    search.aborted = true
    return 0
  }
  const side = state.turn
  if (state.over === DRAUGHTS_DRAW) return 0
  if (state.over) return state.over === side ? WIN - ply : -WIN + ply
  if (depth <= 0) return evaluateDraughts(state.cells, side)
  const turns = draughtTurns(state)
  if (!turns.length) return -WIN + ply
  turns.sort((a, b) => b.moves.length - a.moves.length)
  let best = -Infinity
  for (const turn of turns) {
    const next = turn.result
    // A forced single capture does not use up depth, so exchanges are seen through.
    const extend = turns.length === 1 && turn.moves[0].capture >= 0 ? 0 : 1
    const value = -negamax(next, depth - extend, -beta, -alpha, ply + 1, search)
    if (search.aborted) return 0
    if (value > best) best = value
    if (value > alpha) alpha = value
    if (alpha >= beta) break
  }
  return best
}

export type Level = 'easy' | 'medium' | 'hard'

/** The computer's whole turn as a list of steps. Easier levels look less far ahead and sometimes slip. */
export function bestDraughtTurn(state: Draughts, level: Level = 'hard', rand: () => number = Math.random): Move[] {
  const turns = draughtTurns(state)
  if (!turns.length) return []
  if (turns.length === 1) return turns[0].moves
  if (level === 'easy' && rand() < 0.4) return turns[Math.floor(rand() * turns.length)].moves
  const maxDepth = level === 'easy' ? 1 : level === 'medium' ? 3 : 9
  const budget = level === 'hard' ? 60000 : 20000
  let choice = turns[0]
  // Iterative deepening: keep the best turn from the deepest search that finished.
  for (let depth = 1; depth <= maxDepth; depth += 1) {
    const search: Search = { nodes: 0, budget, aborted: false }
    let best = -Infinity
    let pick = choice
    const ordered = [choice, ...turns.filter((turn) => turn !== choice)]
    const scored: { turn: (typeof turns)[number]; value: number }[] = []
    for (const turn of ordered) {
      // Weaker levels search with a full window so near-equal turns get exact scores to choose between.
      const value = -negamax(turn.result, depth - 1, -Infinity, level === 'hard' ? -best : Infinity, 1, search)
      if (search.aborted) break
      scored.push({ turn, value })
      if (value > best) {
        best = value
        pick = turn
      }
    }
    if (search.aborted) break
    if (level !== 'hard') {
      // Break ties at random so games vary.
      const top = scored.filter((item) => item.value >= best - (level === 'easy' ? 30 : 4))
      pick = top[Math.floor(rand() * top.length)].turn
    }
    choice = pick
    if (best >= WIN - 100) break
  }
  return choice.moves
}

/** One step of the computer's turn, kept for callers that play a step at a time. */
export function cpuDraughts(state: Draughts, level: Level = 'hard'): Draughts {
  if (state.over || state.turn !== -1) return state
  const plan = bestDraughtTurn(state, level)
  return plan.length ? playDraughts(state, plan[0]) : state
}

/** Steps as one number, so a game can be kept and sent as a short list. */
export const stepCode = (move: Pick<Move, 'from' | 'to'>) => move.from * 64 + move.to

/** How each legal step would turn out for the side to move: 0 lost, 1 won, 0.5 even. */
export function rateDraughts(state: Draughts): Rated[] {
  const steps = legalDraughts(state)
  const rate = (depth: number, budget: number): Rated[] | null => {
    const search: Search = { nodes: 0, budget, aborted: false }
    const out: Rated[] = []
    for (const step of steps) {
      const next = playDraughts(state, step)
      // In the middle of a chain of jumps the same side moves again.
      const same = !next.over && next.turn === state.turn
      const value = (same ? 1 : -1) * negamax(next, depth - 1, -Infinity, Infinity, 1, search)
      const seen = next.over === state.turn ? WIN : value
      if (search.aborted) return null
      out.push({ move: stepCode(step), chance: chanceOf(seen, 95, WIN / 2) })
    }
    return out
  }
  return rate(6, 40000) ?? rate(4, 40000) ?? rate(2, Infinity) ?? []
}
