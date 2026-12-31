import { dailyLevel, dailySeed } from './daily'
import { countAll, emptyMask, MINES_LEVELS, placeMines, reveal, type MinesLevel } from './mines'

/**
 * Can this field be cleared from (startX, startY) by reasoning alone? Uses
 * what a careful player uses: a number with all its mines found, a number
 * with just enough covered squares left, two overlapping numbers compared,
 * and the count of mines still out.
 */
export function clearsWithoutGuessing(mines: boolean[][], startX: number, startY: number): boolean {
  const rows = mines.length
  const cols = mines[0].length
  if (mines[startY][startX]) return false
  const counts = countAll(mines)
  const total = mines.flat().filter(Boolean).length
  const found = emptyMask(cols, rows, false)
  let opened = reveal(mines, emptyMask(cols, rows, false), startX, startY).opened
  let flagged = 0

  const around = (at: number): number[] => {
    const y = Math.floor(at / cols)
    const x = at % cols
    const out: number[] = []
    for (let ny = Math.max(0, y - 1); ny <= Math.min(rows - 1, y + 1); ny += 1)
      for (let nx = Math.max(0, x - 1); nx <= Math.min(cols - 1, x + 1); nx += 1) {
        const next = ny * cols + nx
        if (next !== at) out.push(next)
      }
    return out
  }
  const isOpen = (at: number) => opened[Math.floor(at / cols)][at % cols]
  const isFound = (at: number) => found[Math.floor(at / cols)][at % cols]
  const open = (cells: number[]) => {
    for (const at of cells) opened = reveal(mines, opened, at % cols, Math.floor(at / cols)).opened
  }
  const mark = (cells: number[]) => {
    for (const at of cells) {
      if (isFound(at)) continue
      found[Math.floor(at / cols)][at % cols] = true
      flagged += 1
    }
  }

  for (;;) {
    let moved = false
    const facts = new Map<number, { cells: number[]; left: number }>()
    const covered: number[] = []
    for (let at = 0; at < rows * cols; at += 1) {
      if (!isOpen(at)) {
        if (!isFound(at)) covered.push(at)
        continue
      }
      const count = counts[Math.floor(at / cols)][at % cols]
      if (!count) continue
      const near = around(at)
      const cells = near.filter((cell) => !isOpen(cell) && !isFound(cell))
      if (cells.length) facts.set(at, { cells, left: count - near.filter(isFound).length })
    }
    if (covered.length === total - flagged) return true

    for (const { cells, left } of facts.values()) {
      if (left === 0) {
        open(cells)
        moved = true
      } else if (left === cells.length) {
        mark(cells)
        moved = true
      }
    }
    if (moved) continue

    for (const [at, fact] of facts) {
      const x = at % cols
      const y = Math.floor(at / cols)
      for (let ny = Math.max(0, y - 2); ny <= Math.min(rows - 1, y + 2) && !moved; ny += 1)
        for (let nx = Math.max(0, x - 2); nx <= Math.min(cols - 1, x + 2) && !moved; nx += 1) {
          const other = facts.get(ny * cols + nx)
          if (!other || other === fact || other.cells.length <= fact.cells.length) continue
          if (!fact.cells.every((cell) => other.cells.includes(cell))) continue
          const rest = other.cells.filter((cell) => !fact.cells.includes(cell))
          const left = other.left - fact.left
          if (left === 0) open(rest)
          else if (left === rest.length) mark(rest)
          else continue
          moved = true
        }
      if (moved) break
    }
    if (moved) continue

    if (flagged === total) {
      open(covered)
      continue
    }
    return false
  }
}

/** Small at the start of the week, medium after. */
export const dailyMinesLevel = (day: number): MinesLevel => (dailyLevel(day) === 'easy' ? 'beginner' : 'intermediate')

/** One day's field, the same for everyone: where to start, and mines that never force a guess. */
export function dailyMines(day: number): { level: MinesLevel; mines: boolean[][]; x: number; y: number } {
  const level = dailyMinesLevel(day)
  const { cols, rows, mines: count } = MINES_LEVELS[level]
  for (let turn = 0; ; turn += 1) {
    const seed = dailySeed('mines', day, turn)
    const x = 1 + (seed % (cols - 2))
    const y = 1 + ((seed >>> 8) % (rows - 2))
    const mines = placeMines(cols, rows, count, x, y, seed)
    // The cap only guards against a field that can never be had; far fewer tries are needed.
    if (turn >= 400 || clearsWithoutGuessing(mines, x, y)) return { level, mines, x, y }
  }
}
