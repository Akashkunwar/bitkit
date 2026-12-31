import { mulberry32 } from './random'

/**
 * Switch Off on a square grid. Puzzles are made by pressing cells on a dark
 * board, so every one can be solved; `solveLights` finds the shortest answer.
 */
export function freshLights(rand: () => number, presses = 10, size = 5): boolean[] {
  const cells = Array.from({ length: size * size }, (_, index) => index)
  for (let i = cells.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1))
    ;[cells[i], cells[j]] = [cells[j], cells[i]]
  }
  let board: boolean[] = Array(size * size).fill(false)
  for (const cell of cells.slice(0, Math.max(1, Math.min(presses, cells.length))))
    board = toggleLight(board, cell, size)
  // Some press sets cancel out completely; one more press always leaves light on.
  if (lightsOut(board)) board = toggleLight(board, cells[0], size)
  return board
}

export function toggleLight(board: boolean[], index: number, size = 5): boolean[] {
  const next = board.slice()
  const row = Math.floor(index / size)
  const col = index % size
  ;[
    [0, 0],
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ].forEach(([dr, dc]) => {
    const r = row + dr
    const c = col + dc
    if (r >= 0 && c >= 0 && r < size && c < size) next[r * size + c] = !next[r * size + c]
  })
  return next
}

export function lightsOut(board: boolean[]) {
  return board.every((cell) => !cell)
}

/** Cells a press at `index` flips, for previews. */
export function lightsCross(index: number, size = 5): number[] {
  const row = Math.floor(index / size)
  const col = index % size
  return [
    [0, 0],
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ]
    .map(([dr, dc]) => [row + dr, col + dc])
    .filter(([r, c]) => r >= 0 && c >= 0 && r < size && c < size)
    .map(([r, c]) => r * size + c)
}

/**
 * The fewest presses that turn every light off, or null when the board has no
 * solution. Gaussian elimination over GF(2); the free variables (two on a 5×5
 * board) are tried in every combination to find the shortest answer.
 */
export function solveLights(board: boolean[], size = 5): number[] | null {
  const n = size * size
  const rows: number[][] = Array.from({ length: n }, (_, cell) => {
    const row = Array<number>(n + 1).fill(0)
    for (const press of lightsCross(cell, size)) row[press] = 1
    row[n] = board[cell] ? 1 : 0
    return row
  })
  const pivots: number[] = []
  let r = 0
  for (let col = 0; col < n && r < n; col += 1) {
    const found = rows.findIndex((row, index) => index >= r && row[col] === 1)
    if (found < 0) continue
    ;[rows[r], rows[found]] = [rows[found], rows[r]]
    for (let other = 0; other < n; other += 1) {
      if (other !== r && rows[other][col] === 1) {
        for (let k = col; k <= n; k += 1) rows[other][k] ^= rows[r][k]
      }
    }
    pivots.push(col)
    r += 1
  }
  for (let row = r; row < n; row += 1) if (rows[row][n] === 1) return null
  const free = Array.from({ length: n }, (_, col) => col).filter((col) => !pivots.includes(col))
  let best: number[] | null = null
  const combos = free.length > 12 ? 1 : 1 << free.length
  for (let mask = 0; mask < combos; mask += 1) {
    const x = Array<number>(n).fill(0)
    free.forEach((col, bit) => (x[col] = (mask >> bit) & 1))
    pivots.forEach((col, row) => {
      let value = rows[row][n]
      for (const f of free) if (rows[row][f] && x[f]) value ^= 1
      x[col] = value
    })
    const presses = x.flatMap((on, index) => (on ? [index] : []))
    if (!best || presses.length < best.length) best = presses
  }
  return best
}

/** Level n of the campaign: the same puzzle every time, a few more presses deep each level. */
export function lightsLevel(level: number, size = 5): boolean[] {
  const presses = Math.min(15, 2 + level)
  return freshLights(mulberry32(level * 9973 + 17), presses, size)
}
