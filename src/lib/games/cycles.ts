export const CYC_W = 64
export const CYC_H = 44

export type Dir = 'up' | 'down' | 'left' | 'right'
export type Cell = { x: number; y: number }
export type Bike = {
  id: number
  x: number
  y: number
  dir: Dir
  alive: boolean
  human: boolean
  /** Corner cells of the trail, oldest first; the head is not included. */
  path: Cell[]
}
export type CycleEvent = { type: 'crash'; id: number; x: number; y: number } | { type: 'turn'; id: number }

export type Cycles = {
  /** 0 is open floor; otherwise the id + 1 of the bike whose trail fills it. */
  grid: number[]
  bikes: Bike[]
  tick: number
  over: boolean
  /** Id of the round winner, or -1 for a draw. */
  winner: number
  events: CycleEvent[]
}

export const STEP: Record<Dir, Cell> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
}
const OPPOSITE: Record<Dir, Dir> = { up: 'down', down: 'up', left: 'right', right: 'left' }
const LEFT_OF: Record<Dir, Dir> = { up: 'left', left: 'down', down: 'right', right: 'up' }
const RIGHT_OF: Record<Dir, Dir> = { up: 'right', right: 'down', down: 'left', left: 'up' }

export function opposite(a: Dir, b: Dir) {
  return OPPOSITE[a] === b
}

function at(grid: number[], x: number, y: number) {
  if (x < 0 || y < 0 || x >= CYC_W || y >= CYC_H) return -1
  return grid[y * CYC_W + x]
}

const SPAWNS: Array<{ x: number; y: number; dir: Dir }> = [
  { x: 8, y: Math.floor(CYC_H / 2), dir: 'right' },
  { x: CYC_W - 9, y: Math.floor(CYC_H / 2) - 1, dir: 'left' },
  { x: Math.floor(CYC_W / 2) - 1, y: 5, dir: 'down' },
  { x: Math.floor(CYC_W / 2), y: CYC_H - 6, dir: 'up' },
]

/** `count` bikes (2 to 4); the first `humans` of them are steered by people. */
export function freshCycles(count = 2, humans = 1): Cycles {
  const grid = Array(CYC_W * CYC_H).fill(0)
  const bikes: Bike[] = SPAWNS.slice(0, Math.max(2, Math.min(4, count))).map((spawn, id) => {
    grid[spawn.y * CYC_W + spawn.x] = id + 1
    return {
      id,
      x: spawn.x,
      y: spawn.y,
      dir: spawn.dir,
      alive: true,
      human: id < humans,
      path: [{ x: spawn.x, y: spawn.y }],
    }
  })
  return { grid, bikes, tick: 0, over: false, winner: -1, events: [] }
}

/**
 * Advances every bike one cell. `turns[i]` is the direction bike i wants
 * (null keeps going straight; reversing is ignored). Bikes that move into
 * a wall, a trail, or the same cell as another bike crash, and a crashed
 * bike's trail is cleared from the floor.
 */
export function stepCycles(state: Cycles, turns: Array<Dir | null | undefined> = []): Cycles {
  if (state.over) return state
  const events: CycleEvent[] = []
  const bikes = state.bikes.map((bike, i) => {
    if (!bike.alive) return bike
    const want = turns[i]
    const dir = want && want !== bike.dir && !opposite(bike.dir, want) ? want : bike.dir
    const path = dir !== bike.dir ? [...bike.path, { x: bike.x, y: bike.y }] : bike.path
    if (dir !== bike.dir) events.push({ type: 'turn', id: bike.id })
    return { ...bike, dir, path }
  })
  const next = bikes.map((bike) => ({ x: bike.x + STEP[bike.dir].x, y: bike.y + STEP[bike.dir].y }))
  const crashed = bikes.map((bike, i) => {
    if (!bike.alive) return false
    if (at(state.grid, next[i].x, next[i].y) !== 0) return true
    return bikes.some((other, j) => j !== i && other.alive && next[j].x === next[i].x && next[j].y === next[i].y)
  })
  let grid = state.grid.slice()
  const moved = bikes.map((bike, i) => {
    if (!bike.alive) return bike
    if (crashed[i]) {
      events.push({ type: 'crash', id: bike.id, x: next[i].x, y: next[i].y })
      return { ...bike, alive: false }
    }
    grid[next[i].y * CYC_W + next[i].x] = bike.id + 1
    return { ...bike, x: next[i].x, y: next[i].y }
  })
  const lost = new Set(moved.filter((_, i) => crashed[i]).map((bike) => bike.id + 1))
  if (lost.size) grid = grid.map((cell) => (lost.has(cell) ? 0 : cell))

  const alive = moved.filter((bike) => bike.alive)
  const humans = moved.filter((bike) => bike.human)
  const solo = humans.length === 1
  let over = false
  let winner = -1
  if (solo) {
    const you = humans[0]
    const rivals = alive.filter((bike) => !bike.human)
    if (!you.alive) {
      over = true
      winner = rivals.length ? rivals[0].id : -1
      // Crashing on the same step as the last rival is a draw.
      if (rivals.length === 0) winner = -1
    } else if (rivals.length === 0) {
      over = true
      winner = you.id
    }
  } else if (alive.length <= 1) {
    over = true
    winner = alive.length ? alive[0].id : -1
  }
  return { grid, bikes: moved, tick: state.tick + 1, over, winner, events }
}

/** Open cells reachable from (x, y), counting up to `cap`. */
function room(grid: number[], x: number, y: number, blocked: Set<number>, cap: number): number {
  if (at(grid, x, y) !== 0 || blocked.has(y * CYC_W + x)) return 0
  const seen = new Uint8Array(CYC_W * CYC_H)
  const stack = [y * CYC_W + x]
  seen[stack[0]] = 1
  let count = 0
  while (stack.length && count < cap) {
    const cell = stack.pop() as number
    count += 1
    const cx = cell % CYC_W
    const cy = (cell - cx) / CYC_W
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const nx = cx + dx
      const ny = cy + dy
      if (nx < 0 || ny < 0 || nx >= CYC_W || ny >= CYC_H) continue
      const index = ny * CYC_W + nx
      if (seen[index] || grid[index] !== 0 || blocked.has(index)) continue
      seen[index] = 1
      stack.push(index)
    }
  }
  return count
}

function straightRun(grid: number[], x: number, y: number, dir: Dir, limit: number) {
  let n = 0
  let cx = x
  let cy = y
  while (n < limit) {
    cx += STEP[dir].x
    cy += STEP[dir].y
    if (at(grid, cx, cy) !== 0) break
    n += 1
  }
  return n
}

export type Skill = 'easy' | 'normal' | 'hard'

/**
 * Picks a direction for a computer bike. Easy only looks a few cells ahead
 * and sometimes misjudges; normal keeps to the biggest open area; hard does
 * that too and cuts in front of the nearest rival when it is safe.
 */
export function aiDirection(state: Cycles, id: number, skill: Skill, rand: () => number): Dir {
  const bike = state.bikes[id]
  const options: Dir[] = [bike.dir, LEFT_OF[bike.dir], RIGHT_OF[bike.dir]]
  // Cells other bikes could enter next step are risky.
  const risky = new Set<number>()
  for (const other of state.bikes) {
    if (other.id === id || !other.alive) continue
    for (const d of [other.dir, LEFT_OF[other.dir], RIGHT_OF[other.dir]])
      risky.add((other.y + STEP[d].y) * CYC_W + (other.x + STEP[d].x))
  }
  const rivals = state.bikes.filter((other) => other.id !== id && other.alive)
  const target = rivals.sort(
    (a, b) => Math.abs(a.x - bike.x) + Math.abs(a.y - bike.y) - (Math.abs(b.x - bike.x) + Math.abs(b.y - bike.y)),
  )[0]

  const scored = options.map((dir) => {
    const nx = bike.x + STEP[dir].x
    const ny = bike.y + STEP[dir].y
    if (at(state.grid, nx, ny) !== 0) return { dir, score: -Infinity }
    let score: number
    if (skill === 'easy') {
      score = straightRun(state.grid, bike.x, bike.y, dir, 6) * 10
      if (rand() < 0.08) score = rand() * 60
    } else {
      score = room(state.grid, nx, ny, skill === 'hard' ? risky : new Set(), 900)
      score += Math.min(8, straightRun(state.grid, bike.x, bike.y, dir, 8))
      if (risky.has(ny * CYC_W + nx)) score -= skill === 'hard' ? 400 : 120
      if (skill === 'hard' && target) {
        // Aim a little ahead of the rival to cut it off.
        const ahead = { x: target.x + STEP[target.dir].x * 6, y: target.y + STEP[target.dir].y * 6 }
        const before = Math.abs(ahead.x - bike.x) + Math.abs(ahead.y - bike.y)
        const after = Math.abs(ahead.x - nx) + Math.abs(ahead.y - ny)
        score += (before - after) * 6
      }
    }
    if (dir === bike.dir) score += 4
    return { dir, score }
  })
  scored.sort((a, b) => b.score - a.score)
  const best = scored[0]
  if (best.score === -Infinity) return bike.dir
  // An occasional idle turn keeps easier bikes from riding perfect lines.
  const wander = skill === 'easy' ? 0.05 : skill === 'normal' ? 0.02 : 0
  if (wander && rand() < wander) {
    const safe = scored.filter((s) => s.score > best.score * 0.8 && s.score > 30)
    if (safe.length > 1) return safe[1 + Math.floor(rand() * (safe.length - 1))].dir
  }
  return best.dir
}
