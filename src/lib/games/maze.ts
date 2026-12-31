import { mulberry32 } from './random'

const N = 1
const E = 2
const S = 4
const W = 8
const OPP: Record<number, number> = { 1: S, 2: W, 4: N, 8: E }
const DR: Record<number, number> = { 1: -1, 2: 0, 4: 1, 8: 0 }
const DC: Record<number, number> = { 1: 0, 2: 1, 4: 0, 8: -1 }

export type Maze = {
  w: number
  h: number
  /** Per cell, a bitmask of the open sides (N, E, S, W). */
  open: number[]
  pr: number
  pc: number
  er: number
  ec: number
  won: boolean
}

export type MazeSize = 'small' | 'medium' | 'large'
export const MAZE_SIZES: Record<MazeSize, { w: number; h: number }> = {
  small: { w: 12, h: 8 },
  medium: { w: 18, h: 12 },
  large: { w: 26, h: 17 },
}

/**
 * A perfect maze (exactly one route between any two cells) carved by an
 * iterative depth-first backtracker, so large sizes never overflow the stack.
 * Start is the top-left cell, the exit the bottom-right.
 */
export function freshMaze(seed = 1, w = 15, h = 11): Maze {
  const open = Array(w * h).fill(0)
  const seen = Array(w * h).fill(false)
  const rand = mulberry32(seed)
  const dirs = [N, E, S, W]
  const stack = [0]
  seen[0] = true
  while (stack.length) {
    const cell = stack[stack.length - 1]
    const row = Math.floor(cell / w)
    const col = cell % w
    const choices = dirs.filter((dir) => {
      const r = row + DR[dir]
      const c = col + DC[dir]
      return r >= 0 && c >= 0 && r < h && c < w && !seen[r * w + c]
    })
    if (!choices.length) {
      stack.pop()
      continue
    }
    const dir = choices[Math.floor(rand() * choices.length)]
    const next = (row + DR[dir]) * w + col + DC[dir]
    open[cell] |= dir
    open[next] |= OPP[dir]
    seen[next] = true
    stack.push(next)
  }
  return { w, h, open, pr: 0, pc: 0, er: h - 1, ec: w - 1, won: false }
}

export function canMove(state: Maze, r: number, c: number, dir: number): boolean {
  return (state.open[r * state.w + c] & dir) !== 0
}

export function moveMaze(state: Maze, dir: number): Maze {
  if (state.won) return state
  if (!canMove(state, state.pr, state.pc, dir)) return state
  const pr = state.pr + DR[dir]
  const pc = state.pc + DC[dir]
  return { ...state, pr, pc, won: pr === state.er && pc === state.ec }
}

/** Open sides of a cell as a list of direction bits. */
export function exits(state: Maze, r: number, c: number): number[] {
  return [N, E, S, W].filter((dir) => canMove(state, r, c, dir))
}

/**
 * Where a glide from (r, c) heading `dir` stops: it follows bends in a
 * corridor and halts at the exit, a dead end, or any junction.
 */
export function glide(state: Maze, r: number, c: number, dir: number): Array<{ r: number; c: number; dir: number }> {
  const path: Array<{ r: number; c: number; dir: number }> = []
  let heading = dir
  let row = r
  let col = c
  for (let guard = 0; guard < state.w * state.h; guard += 1) {
    if (!canMove(state, row, col, heading)) break
    row += DR[heading]
    col += DC[heading]
    path.push({ r: row, c: col, dir: heading })
    if (row === state.er && col === state.ec) break
    const ways = exits(state, row, col).filter((way) => way !== OPP[heading])
    if (ways.length !== 1) break
    heading = ways[0]
  }
  return path
}

/** Shortest route from (r, c) to the exit, not including the start cell. */
export function mazePath(state: Maze, r = state.pr, c = state.pc): Array<{ r: number; c: number }> {
  const start = r * state.w + c
  const goal = state.er * state.w + state.ec
  const prev = new Map<number, number>([[start, -1]])
  const queue = [start]
  while (queue.length) {
    const cell = queue.shift()!
    if (cell === goal) break
    const row = Math.floor(cell / state.w)
    const col = cell % state.w
    for (const dir of exits(state, row, col)) {
      const next = (row + DR[dir]) * state.w + col + DC[dir]
      if (prev.has(next)) continue
      prev.set(next, cell)
      queue.push(next)
    }
  }
  if (!prev.has(goal)) return []
  const out: Array<{ r: number; c: number }> = []
  for (let cell = goal; cell !== start; cell = prev.get(cell)!) {
    out.unshift({ r: Math.floor(cell / state.w), c: cell % state.w })
  }
  return out
}

export const MAZE_N = N
export const MAZE_E = E
export const MAZE_S = S
export const MAZE_W = W
export const MAZE_STEP = { dr: DR, dc: DC, opposite: OPP }
