import { chanceOf, type Rated } from './boardReview'

/** Four in a Row on a 7-wide, 6-high grid. Cells are row-major from the top; 1 and 2 are the players. */
export type Connect = { cells: number[]; turn: 1 | 2; winner: 0 | 1 | 2 | 3 }

export const C4_COLS = 7
export const C4_ROWS = 6

export function freshConnect(first: 1 | 2 = 1): Connect {
  return { cells: Array(42).fill(0), turn: first, winner: 0 }
}

/** The row a disc dropped in `col` lands on, or -1 when the column is full. */
export function dropRow(cells: number[], col: number) {
  for (let row = 5; row >= 0; row -= 1) if (cells[row * 7 + col] === 0) return row
  return -1
}

export function dropConnect(state: Connect, col: number): Connect {
  if (state.winner || col < 0 || col > 6) return state
  const row = dropRow(state.cells, col)
  if (row < 0) return state
  const cells = state.cells.slice()
  cells[row * 7 + col] = state.turn
  const winner = lineWinner(cells)
  const full = cells.every((cell) => cell !== 0)
  return { cells, turn: state.turn === 1 ? 2 : 1, winner: winner || (full ? 3 : 0) }
}

const DIRS = [
  [1, 0],
  [0, 1],
  [1, 1],
  [1, -1],
]

/** Every cell that is part of a four-in-a-row (several lines can complete at once). */
export function winningCells(cells: number[]): number[] {
  const out = new Set<number>()
  for (let row = 0; row < 6; row += 1) {
    for (let col = 0; col < 7; col += 1) {
      const player = cells[row * 7 + col]
      if (!player) continue
      for (const [dc, dr] of DIRS) {
        const line = [row * 7 + col]
        for (let k = 1; k < 4; k += 1) {
          const c = col + dc * k
          const r = row + dr * k
          if (c < 0 || r < 0 || c > 6 || r > 5 || cells[r * 7 + c] !== player) break
          line.push(r * 7 + c)
        }
        if (line.length === 4) line.forEach((cell) => out.add(cell))
      }
    }
  }
  return [...out]
}

export function lineWinner(cells: number[]): 0 | 1 | 2 {
  for (let row = 0; row < 6; row += 1) {
    for (let col = 0; col < 7; col += 1) {
      const player = cells[row * 7 + col]
      if (!player) continue
      for (const [dc, dr] of DIRS) {
        let n = 1
        for (let k = 1; k < 4; k += 1) {
          const c = col + dc * k
          const r = row + dr * k
          if (c < 0 || r < 0 || c > 6 || r > 5 || cells[r * 7 + c] !== player) break
          n += 1
        }
        if (n >= 4) return player as 1 | 2
      }
    }
  }
  return 0
}

/** Does the disc just placed at `index` complete a line? */
function winsAt(cells: number[], index: number): boolean {
  const player = cells[index]
  const row = Math.floor(index / 7)
  const col = index % 7
  for (const [dc, dr] of DIRS) {
    let n = 1
    for (const sign of [1, -1]) {
      for (let k = 1; k < 4; k += 1) {
        const c = col + dc * k * sign
        const r = row + dr * k * sign
        if (c < 0 || r < 0 || c > 6 || r > 5 || cells[r * 7 + c] !== player) break
        n += 1
      }
    }
    if (n >= 4) return true
  }
  return false
}

// Every window of four cells, precomputed for the evaluation.
const WINDOWS: number[][] = []
for (let row = 0; row < 6; row += 1) {
  for (let col = 0; col < 7; col += 1) {
    for (const [dc, dr] of DIRS) {
      const endC = col + dc * 3
      const endR = row + dr * 3
      if (endC < 0 || endC > 6 || endR < 0 || endR > 5) continue
      WINDOWS.push([0, 1, 2, 3].map((k) => (row + dr * k) * 7 + col + dc * k))
    }
  }
}

const CENTER_WEIGHT = [0, 1, 2, 4, 2, 1, 0]

/** Static value for `me`: open threes and twos in live windows, plus the centre. */
export function evaluateConnect(cells: number[], me: 1 | 2): number {
  const them = me === 1 ? 2 : 1
  let score = 0
  for (let i = 0; i < 42; i += 1) {
    if (cells[i] === me) score += CENTER_WEIGHT[i % 7] * 3
    else if (cells[i] === them) score -= CENTER_WEIGHT[i % 7] * 3
  }
  for (const window of WINDOWS) {
    let mine = 0
    let theirs = 0
    for (const cell of window) {
      if (cells[cell] === me) mine += 1
      else if (cells[cell] === them) theirs += 1
    }
    if (mine && theirs) continue
    if (mine === 3) score += 50
    else if (mine === 2) score += 8
    else if (theirs === 3) score -= 60
    else if (theirs === 2) score -= 8
  }
  return score
}

const ORDER = [3, 2, 4, 1, 5, 0, 6]
const WIN = 1_000_000

function negamax(cells: number[], me: 1 | 2, depth: number, alpha: number, beta: number, filled: number): number {
  if (filled === 42) return 0
  const them = me === 1 ? 2 : 1
  // Win now?
  for (const col of ORDER) {
    const row = dropRow(cells, col)
    if (row < 0) continue
    const at = row * 7 + col
    cells[at] = me
    const win = winsAt(cells, at)
    cells[at] = 0
    if (win) return WIN - filled
  }
  if (depth <= 0) return evaluateConnect(cells, me)
  let best = -Infinity
  for (const col of ORDER) {
    const row = dropRow(cells, col)
    if (row < 0) continue
    const at = row * 7 + col
    cells[at] = me
    const value = -negamax(cells, them, depth - 1, -beta, -alpha, filled + 1)
    cells[at] = 0
    if (value > best) best = value
    if (value > alpha) alpha = value
    if (alpha >= beta) break
  }
  return best
}

export type Level = 'easy' | 'medium' | 'hard'

const DEPTH: Record<Level, number> = { easy: 2, medium: 5, hard: 8 }

/** The computer's column. Easy sometimes plays loosely but never misses a win or an obvious block. */
export function bestConnectColumn(state: Connect, level: Level = 'hard', rand: () => number = Math.random): number {
  const me = state.turn
  const them = me === 1 ? 2 : 1
  const cells = state.cells.slice()
  const open = ORDER.filter((col) => dropRow(cells, col) >= 0)
  if (!open.length) return -1
  const filled = cells.filter(Boolean).length
  for (const who of [me, them]) {
    for (const col of open) {
      const at = dropRow(cells, col) * 7 + col
      cells[at] = who
      const win = winsAt(cells, at)
      cells[at] = 0
      if (win) return col
    }
  }
  if (level === 'easy' && rand() < 0.45) return open[Math.floor(rand() * open.length)]
  let best = -Infinity
  let pick = open[0]
  const scored = open.map((col) => {
    const at = dropRow(cells, col) * 7 + col
    cells[at] = me
    // Hard narrows the window as it goes and keeps the first best column; the others need exact scores to vary.
    const beta = level === 'hard' ? -best : Infinity
    const value = -negamax(cells, them, DEPTH[level] - 1, -Infinity, beta, filled + 1)
    cells[at] = 0
    if (value > best) {
      best = value
      pick = col
    }
    return { col, value }
  })
  if (level === 'hard') return pick
  const slack = level === 'medium' ? 6 : 40
  const top = scored.filter((item) => item.value >= best - slack)
  return top[Math.floor(rand() * top.length)].col
}

export function cpuConnect(state: Connect, level: Level = 'hard'): Connect {
  if (state.winner) return state
  const col = bestConnectColumn(state, level)
  return col < 0 ? state : dropConnect(state, col)
}

/** How each open column would turn out for the side to move: 0 lost, 1 won, 0.5 even. */
export function rateConnect(state: Connect, depth = 7): Rated[] {
  if (state.winner) return []
  const me = state.turn
  const them = me === 1 ? 2 : 1
  const cells = state.cells.slice()
  const filled = cells.filter(Boolean).length
  return ORDER.filter((col) => dropRow(cells, col) >= 0).map((col) => {
    const at = dropRow(cells, col) * 7 + col
    cells[at] = me
    const value = winsAt(cells, at) ? WIN : -negamax(cells, them, depth - 1, -Infinity, Infinity, filled + 1)
    cells[at] = 0
    return { move: col, chance: chanceOf(value, 70, WIN / 2) }
  })
}
