import { nextRandom } from './random'

/**
 * A territory game on a square grid. Each player owns a patch; leaving it
 * draws a trail, and coming home claims the trail plus everything it closed
 * off from the edge of the map, taking that ground from anyone who had it.
 * Running into any trail ends the trail's owner, so your own trail is
 * deadly too, and so is the edge of the map. Players move one cell every
 * `STEP` frames; `stepTurf` advances the state in place, one 60 Hz frame at a
 * time, and `prog` says how far the current move has got for smooth drawing.
 */

export const TURF_N = 56
export const STEP = 7
export const WIN_SHARE = 50

export type TurfLevel = 'relaxed' | 'normal' | 'fierce'

/** 0 up, 1 right, 2 down, 3 left; -1 standing still. */
export type TurfDir = -1 | 0 | 1 | 2 | 3
export const DX = [0, 1, 0, -1]
export const DY = [-1, 0, 1, 0]

export type TurfPlayer = {
  id: number
  name: string
  color: string
  bot: boolean
  alive: boolean
  x: number
  y: number
  px: number
  py: number
  dir: TurfDir
  queue: TurfDir[]
  trail: number[]
  area: number
  peak: number
  kills: number
  respawn: number
  /** Bot plan for the next loop: each leg turns (0 straight, 1 right, 3 left) and runs `n` cells. */
  legs: Array<{ turn: number; n: number; dir: number }>
  home: boolean
  nerve: number
  reach: number
}

export type TurfEvent =
  | { type: 'claim'; id: number; cells: number; x: number; y: number }
  | { type: 'death'; id: number; by: number; x: number; y: number }
  | { type: 'leave'; id: number }

export type Turf = {
  /** Owner id per cell, 0 for open ground. */
  grid: number[]
  /** Trail owner id per cell, 0 for none. */
  trails: number[]
  players: TurfPlayer[]
  level: TurfLevel
  frame: number
  prog: number
  dead: boolean
  won: boolean
  seed: number
  events: TurfEvent[]
}

const LEVELS: Record<TurfLevel, { bots: number; nerve: number; reach: number }> = {
  relaxed: { bots: 3, nerve: 0.1, reach: 10 },
  normal: { bots: 5, nerve: 0.35, reach: 16 },
  fierce: { bots: 7, nerve: 0.7, reach: 24 },
}

const NAMES = ['Mossy', 'Pixel', 'Nova', 'Bramble', 'Echo', 'Juniper', 'Quill', 'Rook', 'Sable', 'Wren', 'Zephyr']
const COLORS = ['#ff6b5b', '#60a5fa', '#ffd54a', '#b794f6', '#2dd4bf', '#ff9f43', '#f472b6', '#67e8f9']

export function cellOf(x: number, y: number): number {
  return y * TURF_N + x
}

function inside(x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < TURF_N && y < TURF_N
}

function rand(state: Turf) {
  const next = nextRandom(state.seed)
  state.seed = next.seed
  return next.value
}

/**
 * Trail cells become `owner`. Any cell the owner's ground now seals off from
 * the edge of the map is captured too. Returns a new grid.
 */
export function claimTurf(grid: number[], trail: number[], owner: number): number[] {
  const next = grid.slice()
  for (const index of trail) next[index] = owner
  const seen = new Uint8Array(next.length)
  const stack: number[] = []
  const push = (x: number, y: number) => {
    if (!inside(x, y)) return
    const index = cellOf(x, y)
    if (seen[index] || next[index] === owner) return
    seen[index] = 1
    stack.push(index)
  }
  for (let i = 0; i < TURF_N; i += 1) {
    push(i, 0)
    push(i, TURF_N - 1)
    push(0, i)
    push(TURF_N - 1, i)
  }
  while (stack.length) {
    const index = stack.pop() as number
    const x = index % TURF_N
    const y = Math.floor(index / TURF_N)
    push(x - 1, y)
    push(x + 1, y)
    push(x, y - 1)
    push(x, y + 1)
  }
  for (let index = 0; index < next.length; index += 1) if (!seen[index]) next[index] = owner
  return next
}

function count(state: Turf) {
  for (const p of state.players) p.area = 0
  for (const owner of state.grid) if (owner) state.players[owner - 1].area += 1
  for (const p of state.players) p.peak = Math.max(p.peak, p.area)
}

/** A 5 by 5 patch of open ground, as far from other heads as can be found. */
function openPatch(state: Turf, central: boolean) {
  let best: { x: number; y: number } | null = null
  let bestGap = -1
  for (let tries = 0; tries < 60; tries += 1) {
    const span = central ? TURF_N / 2 : TURF_N - 8
    const x = Math.floor((TURF_N - span) / 2 + rand(state) * span)
    const y = Math.floor((TURF_N - span) / 2 + rand(state) * span)
    if (x < 3 || y < 3 || x > TURF_N - 4 || y > TURF_N - 4) continue
    let clear = true
    for (let dy = -3; dy <= 3 && clear; dy += 1)
      for (let dx = -3; dx <= 3; dx += 1) {
        const index = cellOf(x + dx, y + dy)
        if (state.grid[index] || state.trails[index]) {
          clear = false
          break
        }
      }
    if (!clear) continue
    let gap = Infinity
    for (const p of state.players) if (p.alive) gap = Math.min(gap, Math.abs(p.x - x) + Math.abs(p.y - y))
    if (gap > bestGap) {
      bestGap = gap
      best = { x, y }
    }
  }
  return best
}

function spawn(state: Turf, p: TurfPlayer): boolean {
  const spot = openPatch(state, !p.bot)
  if (!spot) return false
  for (let dy = -2; dy <= 2; dy += 1)
    for (let dx = -2; dx <= 2; dx += 1) state.grid[cellOf(spot.x + dx, spot.y + dy)] = p.id
  p.x = p.px = spot.x
  p.y = p.py = spot.y
  p.alive = true
  p.trail = []
  p.queue = []
  p.legs = []
  p.home = true
  p.dir = p.bot ? (Math.floor(rand(state) * 4) as TurfDir) : -1
  return true
}

export function freshTurf(seed = 2, level: TurfLevel = 'normal'): Turf {
  const state: Turf = {
    grid: Array.from({ length: TURF_N * TURF_N }, () => 0),
    trails: Array.from({ length: TURF_N * TURF_N }, () => 0),
    players: [],
    level,
    frame: 0,
    prog: 0,
    dead: false,
    won: false,
    seed,
    events: [],
  }
  const { bots, nerve, reach } = LEVELS[level]
  const make = (id: number, name: string, color: string, bot: boolean): TurfPlayer => ({
    id,
    name,
    color,
    bot,
    alive: false,
    x: 0,
    y: 0,
    px: 0,
    py: 0,
    dir: -1,
    queue: [],
    trail: [],
    area: 0,
    peak: 0,
    kills: 0,
    respawn: 0,
    legs: [],
    home: true,
    nerve: bot ? nerve * (0.6 + rand(state) * 0.8) : 0,
    reach: bot ? Math.round(reach * (0.7 + rand(state) * 0.6)) : 0,
  })
  state.players.push(make(1, 'You', '#c9f150', false))
  const start = Math.floor(rand(state) * NAMES.length)
  for (let i = 0; i < bots; i += 1) state.players.push(make(i + 2, NAMES[(start + i) % NAMES.length], COLORS[i], true))
  spawn(state, state.players[0])
  for (const p of state.players.slice(1)) spawn(state, p)
  count(state)
  return state
}

/** Queues a turn for the player. A reversal is ignored; at most two turns wait. */
export function steerTurf(state: Turf, dir: TurfDir) {
  const you = state.players[0]
  if (!you.alive || dir < 0) return
  const last = you.queue.length ? you.queue[you.queue.length - 1] : you.dir
  if (dir === last || (last >= 0 && dir === (last + 2) % 4) || you.queue.length >= 2) return
  you.queue.push(dir)
}

function kill(state: Turf, victim: TurfPlayer, by: number) {
  if (!victim.alive) return
  victim.alive = false
  victim.respawn = 150
  for (const index of victim.trail) if (state.trails[index] === victim.id) state.trails[index] = 0
  victim.trail = []
  for (let i = 0; i < state.grid.length; i += 1) if (state.grid[i] === victim.id) state.grid[i] = 0
  if (by > 0 && by !== victim.id) state.players[by - 1].kills += 1
  state.events.push({ type: 'death', id: victim.id, by, x: victim.x, y: victim.y })
  if (!victim.bot) state.dead = true
}

function safe(state: Turf, p: TurfPlayer, dir: number) {
  const nx = p.x + DX[dir]
  const ny = p.y + DY[dir]
  return inside(nx, ny) && state.trails[cellOf(nx, ny)] !== p.id
}

/** Breadth-first steps home over open cells; returns the first direction and the distance. */
function routeHome(state: Turf, p: TurfPlayer): { dir: number; dist: number } {
  const from = new Int16Array(TURF_N * TURF_N).fill(-1)
  const start = cellOf(p.x, p.y)
  from[start] = 4
  const queue = [start]
  for (let head = 0; head < queue.length; head += 1) {
    const index = queue[head]
    const x = index % TURF_N
    const y = Math.floor(index / TURF_N)
    if (index !== start && state.grid[index] === p.id) {
      // Walk back to the first step.
      let at = index
      let dist = 0
      let dir = 0
      while (at !== start) {
        dir = from[at]
        at = cellOf((at % TURF_N) - DX[dir], Math.floor(at / TURF_N) - DY[dir])
        dist += 1
      }
      return { dir, dist }
    }
    for (let d = 0; d < 4; d += 1) {
      if (index === start && p.dir >= 0 && d === (p.dir + 2) % 4 && p.trail.length) continue
      const nx = x + DX[d]
      const ny = y + DY[d]
      if (!inside(nx, ny)) continue
      const next = cellOf(nx, ny)
      if (from[next] !== -1 || state.trails[next] === p.id) continue
      from[next] = d
      queue.push(next)
    }
  }
  return { dir: -1, dist: 999 }
}

function think(state: Turf, bot: TurfPlayer) {
  const outside = bot.trail.length > 0
  const here = state.grid[cellOf(bot.x, bot.y)] === bot.id
  let want: number = bot.dir

  if (!outside) {
    if (here && !bot.home) bot.home = true
    if (bot.home) {
      // At home: drift toward open ground and plan a loop for when we leave.
      if (!bot.legs.length) {
        const side = rand(state) < 0.5 ? 1 : 3
        const a = 3 + Math.floor(rand(state) * (bot.reach * 0.6))
        const b = 3 + Math.floor(rand(state) * (bot.reach * 0.6))
        bot.legs = [
          { turn: 0, n: a, dir: -1 },
          { turn: side, n: b, dir: -1 },
          { turn: side, n: a + 1, dir: -1 },
        ]
      }
      if (rand(state) < 0.12) want = Math.floor(rand(state) * 4)
    }
  } else {
    bot.home = false
    // Head back early when a rival is close or the trail is long.
    const back = routeHome(state, bot)
    let threat = 999
    for (const other of state.players) {
      if (other === bot || !other.alive) continue
      for (let i = 0; i < bot.trail.length; i += 3) {
        const t = bot.trail[i]
        threat = Math.min(threat, Math.abs((t % TURF_N) - other.x) + Math.abs(Math.floor(t / TURF_N) - other.y))
      }
    }
    const scared = threat <= back.dist + 2
    if (scared || bot.trail.length > bot.reach || !bot.legs.length) {
      bot.legs = []
      if (back.dir >= 0) want = back.dir
    } else {
      // Walk the planned loop: each leg turns relative to where we are heading.
      const leg = bot.legs[0]
      if (leg.dir < 0) leg.dir = (bot.dir + leg.turn) % 4
      want = leg.dir
      leg.n -= 1
      if (leg.n <= 0) bot.legs.shift()
    }
    // Go for a nearby trail.
    if (rand(state) < bot.nerve) {
      for (const other of state.players) {
        if (other === bot || !other.alive || !other.trail.length) continue
        for (const t of other.trail) {
          const dx = (t % TURF_N) - bot.x
          const dy = Math.floor(t / TURF_N) - bot.y
          if (Math.abs(dx) + Math.abs(dy) > 5) continue
          const d = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : dy > 0 ? 2 : 0
          if (d !== (bot.dir + 2) % 4 && safe(state, bot, d)) want = d
          break
        }
      }
    }
  }
  if (want === (bot.dir + 2) % 4 && bot.trail.length) want = bot.dir
  if (!safe(state, bot, want)) {
    const options = [0, 1, 2, 3].filter((d) => d !== (bot.dir + 2) % 4 && safe(state, bot, d))
    if (options.length) {
      const back = outside ? routeHome(state, bot).dir : -1
      want = options.includes(back) ? back : options[Math.floor(rand(state) * options.length)]
    }
  }
  bot.dir = want as TurfDir
}

function move(state: Turf, p: TurfPlayer) {
  p.px = p.x
  p.py = p.y
  if (p.dir < 0) return
  const nx = p.x + DX[p.dir]
  const ny = p.y + DY[p.dir]
  if (!inside(nx, ny)) {
    kill(state, p, 0)
    return
  }
  const index = cellOf(nx, ny)
  const owner = state.trails[index]
  if (owner) kill(state, state.players[owner - 1], p.id)
  if (!p.alive) return
  p.x = nx
  p.y = ny
  if (state.grid[index] === p.id) {
    if (p.trail.length) {
      const before = p.area
      state.grid = claimTurf(state.grid, p.trail, p.id)
      for (const t of p.trail) state.trails[t] = 0
      p.trail = []
      count(state)
      state.events.push({ type: 'claim', id: p.id, cells: p.area - before, x: nx, y: ny })
      // Anyone left with no ground at all is out.
      for (const other of state.players) if (other.alive && other !== p && other.area === 0) kill(state, other, p.id)
    }
  } else {
    if (!p.trail.length) state.events.push({ type: 'leave', id: p.id })
    p.trail.push(index)
    state.trails[index] = p.id
  }
}

export function stepTurf(state: Turf, input: { dir?: TurfDir } = {}): Turf {
  state.events = []
  if (state.dead || state.won) return state
  if (input.dir !== undefined && input.dir >= 0) steerTurf(state, input.dir)
  state.frame += 1
  const you = state.players[0]
  // The player stands still until the first turn; the world waits too.
  if (you.dir < 0 && !you.queue.length) {
    state.prog = 0
    return state
  }
  state.prog = (state.frame % STEP) / STEP
  if (state.frame % STEP !== 0) return state

  for (const p of state.players) {
    if (p.alive || !p.bot) continue
    p.respawn -= STEP
    if (p.respawn <= 0 && !spawn(state, p)) p.respawn = 60
  }
  if (you.queue.length) you.dir = you.queue.shift() as TurfDir
  for (const p of state.players) if (p.alive && p.bot) think(state, p)
  for (const p of state.players) if (p.alive) move(state, p)

  // Two heads on one cell: whoever is out on a trail loses; both if both are.
  for (const a of state.players) {
    for (const b of state.players) {
      if (a.id >= b.id || !a.alive || !b.alive || a.x !== b.x || a.y !== b.y) continue
      const aOut = state.grid[cellOf(a.x, a.y)] !== a.id
      const bOut = state.grid[cellOf(b.x, b.y)] !== b.id
      if (aOut) kill(state, a, b.id)
      if (bOut) kill(state, b, a.id)
    }
  }
  count(state)
  if (you.alive && share(you) >= WIN_SHARE) state.won = true
  return state
}

/** Percentage of the map a player owns. */
export function share(p: TurfPlayer): number {
  return (p.area / (TURF_N * TURF_N)) * 100
}

/** Players ranked by ground owned. */
export function turfRanking(state: Turf): TurfPlayer[] {
  return state.players.filter((p) => p.alive).sort((a, b) => b.area - a.area)
}
