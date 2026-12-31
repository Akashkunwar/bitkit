/**
 * Gomoku (freestyle) on a 15x15 board. Stone 1 is black and moves first,
 * stone 2 is white. Five or more in a row in any direction wins.
 */
import { chanceOf, type Rated } from './boardReview'

export const FIVE_N = 15

export type Five = { cells: number[]; turn: 1 | 2; winner: 0 | 1 | 2 | 3 }

export function freshFive(first: 1 | 2 = 1): Five {
  return { cells: Array(FIVE_N * FIVE_N).fill(0), turn: first, winner: 0 }
}

const DIRS = [
  [1, 0],
  [0, 1],
  [1, 1],
  [1, -1],
]

/** The stones in the longest line through `index`, if it reaches five; otherwise empty. */
export function fiveLine(cells: number[], index: number): number[] {
  const player = cells[index]
  if (!player) return []
  const row = Math.floor(index / FIVE_N)
  const col = index % FIVE_N
  for (const [dc, dr] of DIRS) {
    const line = [index]
    for (const sign of [1, -1]) {
      for (let k = 1; k < FIVE_N; k += 1) {
        const c = col + dc * k * sign
        const r = row + dr * k * sign
        if (c < 0 || r < 0 || c >= FIVE_N || r >= FIVE_N || cells[r * FIVE_N + c] !== player) break
        line.push(r * FIVE_N + c)
      }
    }
    if (line.length >= 5) return line.sort((a, b) => a - b)
  }
  return []
}

/** The winning line anywhere on the board, if there is one. */
export function findFive(cells: number[]): number[] {
  for (let index = 0; index < cells.length; index += 1) {
    if (!cells[index]) continue
    const line = fiveLine(cells, index)
    if (line.length) return line
  }
  return []
}

export function playFive(state: Five, index: number): Five {
  if (state.winner || state.cells[index] || index < 0 || index >= state.cells.length) return state
  const cells = state.cells.slice()
  cells[index] = state.turn
  const winner = fiveLine(cells, index).length ? state.turn : cells.every((cell) => cell) ? 3 : 0
  return { cells, turn: state.turn === 1 ? 2 : 1, winner }
}

// Shapes through the new stone, scored from strongest down. x = own stone, _ = empty.
const SHAPES: [string, number][] = [
  ['xxxxx', 1_000_000],
  ['_xxxx_', 120_000],
  ['xxxx_', 12_000],
  ['_xxxx', 12_000],
  ['xxx_x', 11_000],
  ['x_xxx', 11_000],
  ['xx_xx', 11_000],
  ['_xxx__', 6_000],
  ['__xxx_', 6_000],
  ['_xx_x_', 5_500],
  ['_x_xx_', 5_500],
  ['xxx__', 700],
  ['__xxx', 700],
  ['_xxx_', 900],
  ['xx_x_', 600],
  ['_x_xx', 600],
  ['x_x_x', 500],
  ['__xx__', 300],
  ['_xx__', 160],
  ['__xx_', 160],
  ['_x_x_', 120],
  ['xx___', 40],
  ['___xx', 40],
]

const FOUR = 11_000
const OPEN_THREE = 5_500

function lineString(cells: number[], index: number, me: number, dc: number, dr: number): string {
  const row = Math.floor(index / FIVE_N)
  const col = index % FIVE_N
  let out = ''
  for (let k = -5; k <= 5; k += 1) {
    const c = col + dc * k
    const r = row + dr * k
    if (k === 0) out += 'x'
    else if (c < 0 || r < 0 || c >= FIVE_N || r >= FIVE_N) out += 'o'
    else {
      const cell = cells[r * FIVE_N + c]
      out += cell === me ? 'x' : cell === 0 ? '_' : 'o'
    }
  }
  return out
}

/** How strong a stone for `me` at the empty `index` would be. */
export function shapeScore(cells: number[], index: number, me: number): number {
  let total = 0
  let fours = 0
  let threes = 0
  for (const [dc, dr] of DIRS) {
    const line = lineString(cells, index, me, dc, dr)
    let best = 0
    for (const [shape, value] of SHAPES) {
      if (value <= best) continue
      // The shape must include the centre stone (position 5).
      for (let start = Math.max(0, 6 - shape.length); start <= 5 && start + shape.length <= 11; start += 1) {
        if (line.startsWith(shape, start)) {
          best = value
          break
        }
      }
    }
    if (best >= FOUR && best < 1_000_000) fours += 1
    else if (best >= OPEN_THREE) threes += 1
    total += best
  }
  // Double threats cannot both be blocked.
  if (fours >= 2 || (fours && threes)) total += 90_000
  else if (threes >= 2) total += 40_000
  return total
}

function candidates(cells: number[]): number[] {
  const out: number[] = []
  for (let index = 0; index < cells.length; index += 1) {
    if (cells[index]) continue
    const row = Math.floor(index / FIVE_N)
    const col = index % FIVE_N
    let near = false
    for (let dr = -2; dr <= 2 && !near; dr += 1) {
      for (let dc = -2; dc <= 2; dc += 1) {
        const r = row + dr
        const c = col + dc
        if (r >= 0 && c >= 0 && r < FIVE_N && c < FIVE_N && cells[r * FIVE_N + c]) {
          near = true
          break
        }
      }
    }
    if (near) out.push(index)
  }
  return out
}

export type Level = 'easy' | 'medium' | 'hard'

function ranked(cells: number[], me: number, defence: number) {
  const them = me === 1 ? 2 : 1
  return candidates(cells)
    .map((index) => {
      const attack = shapeScore(cells, index, me)
      const block = shapeScore(cells, index, them)
      return { index, attack, block, value: attack * 1.1 + block * defence }
    })
    .sort((a, b) => b.value - a.value)
}

/** The computer's point for `me`. */
export function bestFiveMove(cells: number[], me: 1 | 2, level: Level = 'hard', rand: () => number = Math.random) {
  const center = Math.floor((FIVE_N * FIVE_N) / 2)
  if (cells.every((cell) => !cell)) return center
  const them = me === 1 ? 2 : 1
  const list = ranked(cells, me, level === 'easy' ? 0.55 : 1)
  if (!list.length) return cells.indexOf(0)
  // Always finish a five, and always stop one.
  const win = list.find((item) => item.attack >= 1_000_000)
  if (win) return win.index
  const stop = list.find((item) => item.block >= 1_000_000)
  if (stop) return stop.index
  if (level === 'easy') {
    const pool = list.slice(0, 5)
    return pool[Math.floor(rand() * pool.length)].index
  }
  if (level === 'medium') {
    const top = list.filter((item) => item.value >= list[0].value * 0.9).slice(0, 3)
    return top[Math.floor(rand() * top.length)].index
  }
  // Hard: look one reply ahead among the strongest points.
  let best = list[0].index
  let bestValue = -Infinity
  for (const item of list.slice(0, 10)) {
    const next = cells.slice()
    next[item.index] = me
    const replies = ranked(next, them, 1)
    const reply = replies[0]
    let value = item.value
    if (reply) {
      const after = next.slice()
      after[reply.index] = them
      const follow = ranked(after, me, 0.6)[0]
      value = item.value - reply.attack * 0.9 + (follow ? follow.attack * 0.35 : 0)
    }
    if (value > bestValue) {
      bestValue = value
      best = item.index
    }
  }
  return best
}

export function cpuFive(state: Five, level: Level = 'hard'): Five {
  if (state.winner) return state
  return playFive(state, bestFiveMove(state.cells, state.turn, level))
}

const FIVE = 1_000_000

/** The chance of the side to move, from threats alone and a short look ahead: 0 lost, 1 won. */
function fiveChance(cells: number[], me: 1 | 2, depth: number): number {
  const them = me === 1 ? 2 : 1
  const list = ranked(cells, me, 1)
  if (!list.length) return 0.5
  const attack = Math.max(...list.map((item) => item.attack))
  if (attack >= FIVE) return 1
  const fives = list.filter((item) => item.block >= FIVE)
  if (fives.length > 1) return 0
  const answer = (index: number) => {
    const next = cells.slice()
    next[index] = me
    return 1 - fiveChance(next, them, depth - 1)
  }
  if (fives.length) return depth > 0 ? answer(fives[0].index) : 0.35
  // An open four, or two threats at once, wins from here.
  if (attack >= 100_000) return 0.97
  const threat = Math.max(...list.map((item) => item.block))
  if (depth <= 0) {
    if (threat >= 100_000) return 0.3
    return chanceOf(attack - threat * 0.8, 9_000, Infinity)
  }
  const choices = list.slice(0, threat >= 100_000 ? 5 : 3)
  return Math.max(...choices.map((item) => answer(item.index)))
}

/** How the strongest points, and any others asked for, would turn out for the side to move: 0 lost, 1 won. */
export function rateFive(state: Five, also: number[] = []): Rated[] {
  if (state.winner) return []
  const me = state.turn
  const them = me === 1 ? 2 : 1
  if (state.cells.every((cell) => !cell)) return [{ move: Math.floor((FIVE_N * FIVE_N) / 2), chance: 0.55 }]
  const points = [
    ...new Set([
      ...ranked(state.cells, me, 1)
        .slice(0, 6)
        .map((item) => item.index),
      ...also,
    ]),
  ]
  return points
    .filter((index) => !state.cells[index])
    .map((index) => {
      const next = state.cells.slice()
      next[index] = me
      return { move: index, chance: fiveLine(next, index).length ? 1 : 1 - fiveChance(next, them, 3) }
    })
}
