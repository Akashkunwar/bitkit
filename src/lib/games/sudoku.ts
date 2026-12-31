/**
 * Sudoku generation and checking. Grids are 81 numbers in reading order with
 * 0 for an empty cell. Candidates are 9-bit masks (bit v-1 set = v allowed).
 */

export type SudokuLevel = 'easy' | 'medium' | 'hard'

const ALL = 0x1ff

/** The 27 rows, columns and boxes. */
export const UNITS: number[][] = (() => {
  const units: number[][] = []
  for (let r = 0; r < 9; r += 1) units.push(Array.from({ length: 9 }, (_, c) => r * 9 + c))
  for (let c = 0; c < 9; c += 1) units.push(Array.from({ length: 9 }, (_, r) => r * 9 + c))
  for (let b = 0; b < 9; b += 1) {
    const br = Math.floor(b / 3) * 3
    const bc = (b % 3) * 3
    units.push(Array.from({ length: 9 }, (_, k) => (br + Math.floor(k / 3)) * 9 + bc + (k % 3)))
  }
  return units
})()

/** The 20 cells that share a row, column or box with each cell. */
export const PEERS: number[][] = Array.from({ length: 81 }, (_, index) => {
  const set = new Set<number>()
  for (const unit of UNITS) if (unit.includes(index)) for (const cell of unit) if (cell !== index) set.add(cell)
  return [...set]
})

export function boxOf(index: number): number {
  return Math.floor(Math.floor(index / 9) / 3) * 3 + Math.floor((index % 9) / 3)
}

function bitCount(mask: number): number {
  let n = 0
  for (let m = mask; m; m &= m - 1) n += 1
  return n
}

/** Values still allowed in `index` given its peers. */
export function candidates(grid: number[], index: number): number {
  let used = 0
  for (const peer of PEERS[index]) if (grid[peer]) used |= 1 << (grid[peer] - 1)
  return ALL & ~used
}

function ok(grid: number[], index: number, value: number) {
  return !!(candidates(grid, index) & (1 << (value - 1)))
}

/**
 * Count solutions up to `limit`, always branching on the cell with the fewest
 * candidates, which keeps uniqueness checks to a few milliseconds.
 */
export function countSolutions(grid: number[], limit = 2): number {
  const work = grid.slice()
  let found = 0
  const walk = () => {
    if (found >= limit) return
    let best = -1
    let bestMask = 0
    let bestCount = 10
    for (let i = 0; i < 81; i += 1) {
      if (work[i]) continue
      const mask = candidates(work, i)
      const count = bitCount(mask)
      if (count === 0) return
      if (count < bestCount) {
        best = i
        bestMask = mask
        bestCount = count
        if (count === 1) break
      }
    }
    if (best < 0) {
      found += 1
      return
    }
    for (let v = 1; v <= 9 && found < limit; v += 1) {
      if (!(bestMask & (1 << (v - 1)))) continue
      work[best] = v
      walk()
      work[best] = 0
    }
  }
  walk()
  return found
}

export function solveSudoku(grid: number[]): number[] | null {
  const work = grid.slice()
  const walk = (): boolean => {
    let best = -1
    let bestMask = 0
    let bestCount = 10
    for (let i = 0; i < 81; i += 1) {
      if (work[i]) continue
      const mask = candidates(work, i)
      const count = bitCount(mask)
      if (count === 0) return false
      if (count < bestCount) {
        best = i
        bestMask = mask
        bestCount = count
      }
    }
    if (best < 0) return true
    for (let v = 1; v <= 9; v += 1) {
      if (!(bestMask & (1 << (v - 1)))) continue
      work[best] = v
      if (walk()) return true
    }
    work[best] = 0
    return false
  }
  return walk() ? work : null
}

/**
 * Whether the puzzle falls to singles alone: a cell with one candidate (naked)
 * or a value with one place left in a unit (hidden). Easy and medium puzzles
 * must pass, so they never need guessing.
 */
export function solvesWithSingles(grid: number[], hidden = true): boolean {
  const work = grid.slice()
  for (;;) {
    let progress = false
    for (let i = 0; i < 81; i += 1) {
      if (work[i]) continue
      const mask = candidates(work, i)
      if (!mask) return false
      if (bitCount(mask) === 1) {
        work[i] = Math.log2(mask) + 1
        progress = true
      }
    }
    if (hidden && !progress) {
      for (const unit of UNITS) {
        for (let v = 1; v <= 9; v += 1) {
          const bit = 1 << (v - 1)
          if (unit.some((cell) => work[cell] === v)) continue
          const spots = unit.filter((cell) => !work[cell] && candidates(work, cell) & bit)
          if (spots.length === 1) {
            work[spots[0]] = v
            progress = true
          }
        }
      }
    }
    if (work.every(Boolean)) return true
    if (!progress) return false
  }
}

const TARGET_HOLES: Record<SudokuLevel, number> = { easy: 40, medium: 49, hard: 56 }

export function freshSudoku(rand: () => number, level: SudokuLevel = 'easy') {
  if (level !== 'hard') return carve(rand, level)
  // Hard puzzles should need more than singles; a few tries usually finds one.
  let pick = carve(rand, level)
  for (let tries = 0; tries < 8 && solvesWithSingles(pick.puzzle); tries += 1) {
    const next = carve(rand, level)
    if (!solvesWithSingles(next.puzzle) || holesIn(next.puzzle) > holesIn(pick.puzzle)) pick = next
  }
  return pick
}

function holesIn(grid: number[]) {
  return grid.filter((cell) => !cell).length
}

function carve(rand: () => number, level: SudokuLevel) {
  const shuffle = <T>(items: T[]) => {
    for (let i = items.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rand() * (i + 1))
      ;[items[i], items[j]] = [items[j], items[i]]
    }
    return items
  }
  const grid = Array<number>(81).fill(0)
  const fill = (index: number): boolean => {
    if (index === 81) return true
    if (grid[index]) return fill(index + 1)
    for (const value of shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9])) {
      if (!ok(grid, index, value)) continue
      grid[index] = value
      if (fill(index + 1)) return true
      grid[index] = 0
    }
    return false
  }
  // The three diagonal boxes are independent, so seed them first.
  for (const box of [0, 3, 6]) {
    const nums = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9])
    let n = 0
    for (let r = 0; r < 3; r += 1) for (let c = 0; c < 3; c += 1) grid[(box + r) * 9 + box + c] = nums[n++]
  }
  fill(0)
  const solution = grid.slice()
  const puzzle = solution.slice()
  const target = TARGET_HOLES[level]
  // Remove cells in point-symmetric pairs, keeping the answer unique and, below
  // hard, reachable with singles.
  const order = shuffle(Array.from({ length: 41 }, (_, index) => index))
  let holes = 0
  for (const index of order) {
    if (holes >= target) break
    const pair = index === 40 ? [40] : [index, 80 - index]
    if (holes + pair.length > target) continue
    const saved = pair.map((cell) => puzzle[cell])
    pair.forEach((cell) => (puzzle[cell] = 0))
    const fair = countSolutions(puzzle, 2) === 1 && (level === 'hard' || solvesWithSingles(puzzle, level !== 'easy'))
    if (fair) holes += pair.length
    else pair.forEach((cell, k) => (puzzle[cell] = saved[k]))
  }
  return { puzzle, solution, given: puzzle.map((cell) => cell !== 0) }
}

export function sudokuSolved(grid: number[]) {
  if (grid.some((cell) => cell < 1 || cell > 9)) return false
  return grid.every((cell, index) => {
    const copy = grid.slice()
    copy[index] = 0
    return ok(copy, index, cell)
  })
}

/** Cells whose value repeats somewhere in their row, column or box. */
export function sudokuConflicts(grid: number[]): boolean[] {
  return grid.map((value, index) => !!value && PEERS[index].some((peer) => grid[peer] === value))
}
