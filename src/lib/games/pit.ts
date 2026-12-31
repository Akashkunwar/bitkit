import { nextRandom } from './random'

/**
 * A hole roams a small city and swallows anything that fits through it:
 * people, cones, trees, cars, houses, and in the end the towers. Every
 * swallow widens the hole. Rival holes do the same, and a hole can swallow a
 * clearly smaller one, which then reappears small elsewhere. The round runs
 * on a clock; the most points wins. `stepPit` advances the state in place,
 * one 60 Hz frame at a time.
 */

export const PIT_WORLD = 2400
export const BLOCK = 300
export const ROAD = 60
export const START_R = 24
const MAX_R = 260
const GROW = 0.17
const FALL_FRAMES = 20

export type PitKind =
  | 'person'
  | 'cone'
  | 'hydrant'
  | 'bin'
  | 'bench'
  | 'bush'
  | 'tree'
  | 'car'
  | 'kiosk'
  | 'bus'
  | 'house'
  | 'shop'
  | 'tower'
  | 'fountain'

type KindInfo = { w: number; h: number; points: number }

/** Footprint (width, height) and points for each kind of thing. Round things use w as the diameter. */
export const PIT_KINDS: Record<PitKind, KindInfo> = {
  person: { w: 8, h: 8, points: 1 },
  cone: { w: 8, h: 8, points: 1 },
  hydrant: { w: 9, h: 9, points: 1 },
  bin: { w: 12, h: 12, points: 2 },
  bench: { w: 22, h: 9, points: 3 },
  bush: { w: 18, h: 18, points: 3 },
  tree: { w: 26, h: 26, points: 5 },
  car: { w: 32, h: 16, points: 10 },
  kiosk: { w: 34, h: 28, points: 15 },
  bus: { w: 56, h: 20, points: 25 },
  house: { w: 64, h: 56, points: 40 },
  shop: { w: 96, h: 70, points: 70 },
  tower: { w: 120, h: 120, points: 140 },
  fountain: { w: 150, h: 150, points: 220 },
}

export type PitThing = {
  id: number
  kind: PitKind
  x: number
  y: number
  w: number
  h: number
  /** Rotation in radians (cars and benches turn to face a road). */
  angle: number
  /** Half the diagonal: the hole must be wider than this to swallow it. */
  size: number
  color: string
  vx: number
  vy: number
  /** 0 while standing; counts up to 1 while falling into `hole`. */
  fall: number
  hole: number
}

export type PitHole = {
  id: number
  name: string
  color: string
  bot: boolean
  x: number
  y: number
  r: number
  tx: number
  ty: number
  score: number
  alive: boolean
  respawn: number
  shield: number
  think: number
  nerve: number
  eaten: number
}

export type PitLevel = 'relaxed' | 'normal' | 'fierce'

export type PitEvent =
  | { type: 'eat'; hole: number; kind: PitKind; points: number; x: number; y: number }
  | { type: 'swallow'; hole: number; victim: number; x: number; y: number }
  | { type: 'grow'; hole: number; r: number }

export type Pit = {
  holes: PitHole[]
  things: PitThing[]
  time: number
  total: number
  frame: number
  over: boolean
  level: PitLevel
  seed: number
  nextId: number
  events: PitEvent[]
}

export type PitInput = { tx: number; ty: number }

const LEVELS: Record<PitLevel, { bots: number; nerve: number; pace: number }> = {
  relaxed: { bots: 3, nerve: 0.2, pace: 0.85 },
  normal: { bots: 5, nerve: 0.55, pace: 0.95 },
  fierce: { bots: 7, nerve: 0.9, pace: 1 },
}

const NAMES = ['Mossy', 'Pixel', 'Nova', 'Bramble', 'Echo', 'Juniper', 'Quill', 'Rook', 'Sable', 'Wren', 'Zephyr']
const COLORS = ['#ff6b5b', '#60a5fa', '#ffd54a', '#b794f6', '#2dd4bf', '#ff9f43', '#f472b6']
const CAR_COLORS = ['#ff6b5b', '#60a5fa', '#f4f1e4', '#ffd54a', '#2dd4bf', '#b794f6', '#ff9f43', '#9aa3ad']
const ROOF_COLORS = ['#b8614f', '#8d6a9f', '#5f7f9e', '#a3855a', '#6e8b5e', '#9b5f6f']
const PEOPLE = ['#ff9f43', '#60a5fa', '#f472b6', '#ffd54a', '#2dd4bf', '#f4f1e4', '#b794f6']

function rand(state: Pit) {
  const next = nextRandom(state.seed)
  state.seed = next.seed
  return next.value
}

function pick<T>(state: Pit, list: readonly T[]): T {
  return list[Math.floor(rand(state) * list.length)]
}

function add(state: Pit, kind: PitKind, x: number, y: number, angle = 0, color = '') {
  const info = PIT_KINDS[kind]
  state.things.push({
    id: state.nextId++,
    kind,
    x,
    y,
    w: info.w,
    h: info.h,
    angle,
    size: Math.hypot(info.w, info.h) / 2,
    color,
    vx: 0,
    vy: 0,
    fall: 0,
    hole: -1,
  })
}

/** Where the roads run: a grid of streets every BLOCK, ROAD wide, centred on multiples of BLOCK. */
function onRoad(v: number) {
  const m = ((v % BLOCK) + BLOCK) % BLOCK
  return m < ROAD / 2 || m > BLOCK - ROAD / 2
}

function buildCity(state: Pit) {
  const blocks = PIT_WORLD / BLOCK
  const centre = Math.floor(blocks / 2)
  for (let by = 0; by < blocks; by += 1) {
    for (let bx = 0; bx < blocks; bx += 1) {
      const left = bx * BLOCK + ROAD / 2 + 10
      const top = by * BLOCK + ROAD / 2 + 10
      const size = BLOCK - ROAD - 20
      const cx = left + size / 2
      const cy = top + size / 2
      const edge = bx === 0 || by === 0 || bx === blocks - 1 || by === blocks - 1
      const roll = rand(state)
      // Kerbside clutter on every block.
      for (let i = 0; i < 3; i += 1) {
        const kind = pick(state, ['cone', 'hydrant', 'bin'] as const)
        const side = Math.floor(rand(state) * 4)
        const t = 12 + rand(state) * (size - 24)
        const [x, y] = [
          [left + t, top + 2],
          [left + t, top + size - 2],
          [left + 2, top + t],
          [left + size - 2, top + t],
        ][side]
        add(state, kind, x, y)
      }
      if (bx === centre - 1 && by === centre - 1) {
        // The town square: a fountain ringed by trees and benches.
        add(state, 'fountain', cx, cy, 0, '#60a5fa')
        for (let i = 0; i < 8; i += 1) {
          const a = (i / 8) * Math.PI * 2
          add(state, i % 2 ? 'bench' : 'tree', cx + Math.cos(a) * 100, cy + Math.sin(a) * 100, a + Math.PI / 2, '')
        }
      } else if (roll < 0.28 || edge) {
        // Park: trees, bushes, benches.
        const trees = 7 + Math.floor(rand(state) * 6)
        for (let i = 0; i < trees; i += 1)
          add(
            state,
            rand(state) < 0.7 ? 'tree' : 'bush',
            left + 16 + rand(state) * (size - 32),
            top + 16 + rand(state) * (size - 32),
          )
        for (let i = 0; i < 3; i += 1)
          add(
            state,
            'bench',
            left + 30 + rand(state) * (size - 60),
            top + 30 + rand(state) * (size - 60),
            rand(state) < 0.5 ? 0 : Math.PI / 2,
          )
        if (rand(state) < 0.5)
          add(state, 'kiosk', cx + (rand(state) - 0.5) * 80, cy + (rand(state) - 0.5) * 80, 0, pick(state, ROOF_COLORS))
      } else if (roll < 0.62) {
        // Houses with gardens.
        for (let gy = 0; gy < 2; gy += 1)
          for (let gx = 0; gx < 2; gx += 1) {
            const hx = left + 50 + gx * (size - 100)
            const hy = top + 50 + gy * (size - 100)
            add(state, 'house', hx, hy, 0, pick(state, ROOF_COLORS))
            add(state, rand(state) < 0.5 ? 'bush' : 'tree', hx + (gx ? -58 : 58), hy + (gy ? -40 : 40))
          }
        add(state, 'car', cx, cy, rand(state) < 0.5 ? 0 : Math.PI / 2, pick(state, CAR_COLORS))
      } else if (roll < 0.85) {
        // Shops and kiosks around a little car park.
        add(state, 'shop', cx, top + 44, 0, pick(state, ROOF_COLORS))
        for (let i = 0; i < 4; i += 1)
          add(state, 'car', left + 40 + i * 50, top + size - 50, Math.PI / 2, pick(state, CAR_COLORS))
        add(state, 'kiosk', left + 30, cy + 20, 0, pick(state, ROOF_COLORS))
        add(state, 'bench', left + size - 40, cy + 10, Math.PI / 2)
      } else {
        // Downtown: one tower and its plaza.
        add(state, 'tower', cx, cy - 10, 0, pick(state, ['#5f7f9e', '#7a6f99', '#6b8a8a', '#8a7462']))
        add(state, 'tree', left + 20, top + size - 18)
        add(state, 'tree', left + size - 20, top + size - 18)
        add(state, 'bench', cx, top + size - 14)
      }
    }
  }
  // Traffic on the streets, people on the pavements.
  for (let i = 0; i < 26; i += 1) spawnVehicle(state, rand(state) < 0.15 ? 'bus' : 'car')
  for (let i = 0; i < 170; i += 1) spawnPerson(state)
}

function spawnVehicle(state: Pit, kind: 'car' | 'bus') {
  const blocks = PIT_WORLD / BLOCK
  const line = (1 + Math.floor(rand(state) * (blocks - 1))) * BLOCK
  const dir = rand(state) < 0.5 ? 1 : -1
  const along = rand(state) * PIT_WORLD
  const speed = (kind === 'bus' ? 1.1 : 1.6) * (0.8 + rand(state) * 0.4)
  const color = kind === 'bus' ? '#ffd54a' : pick(state, CAR_COLORS)
  if (rand(state) < 0.5) add(state, kind, along, line + dir * 13, dir > 0 ? 0 : Math.PI, color)
  else add(state, kind, line - dir * 13, along, dir > 0 ? Math.PI / 2 : -Math.PI / 2, color)
  const car = state.things[state.things.length - 1]
  car.vx = Math.cos(car.angle) * speed
  car.vy = Math.sin(car.angle) * speed
}

function spawnPerson(state: Pit) {
  const x = 30 + rand(state) * (PIT_WORLD - 60)
  const y = 30 + rand(state) * (PIT_WORLD - 60)
  add(state, 'person', x, y, 0, pick(state, PEOPLE))
  const p = state.things[state.things.length - 1]
  const a = rand(state) * Math.PI * 2
  p.vx = Math.cos(a) * 0.35
  p.vy = Math.sin(a) * 0.35
}

function openSpot(state: Pit, inner: number) {
  let best = { x: PIT_WORLD / 2, y: PIT_WORLD / 2 }
  let bestGap = -1
  for (let tries = 0; tries < 12; tries += 1) {
    // Holes start on a street corner, where there is room to move.
    const blocks = PIT_WORLD / BLOCK
    const x = (1 + Math.floor(rand(state) * (blocks - 1))) * BLOCK
    const y = (1 + Math.floor(rand(state) * (blocks - 1))) * BLOCK
    if (Math.abs(x - PIT_WORLD / 2) > inner || Math.abs(y - PIT_WORLD / 2) > inner) continue
    let gap = Infinity
    for (const hole of state.holes) if (hole.alive) gap = Math.min(gap, Math.hypot(hole.x - x, hole.y - y) - hole.r)
    if (gap > bestGap) {
      bestGap = gap
      best = { x, y }
    }
  }
  return best
}

function place(state: Pit, hole: PitHole, r: number) {
  const spot = openSpot(state, hole.bot ? PIT_WORLD : PIT_WORLD * 0.3)
  hole.x = spot.x
  hole.y = spot.y
  hole.tx = spot.x
  hole.ty = spot.y
  hole.r = r
  hole.alive = true
  hole.shield = 150
}

export function freshPit(seed = 4, level: PitLevel = 'normal', seconds = 120): Pit {
  const state: Pit = {
    holes: [],
    things: [],
    time: seconds * 60,
    total: seconds * 60,
    frame: 0,
    over: false,
    level,
    seed,
    nextId: 1,
    events: [],
  }
  buildCity(state)
  const { bots, nerve } = LEVELS[level]
  const make = (id: number, name: string, color: string, bot: boolean): PitHole => ({
    id,
    name,
    color,
    bot,
    x: 0,
    y: 0,
    r: START_R,
    tx: 0,
    ty: 0,
    score: 0,
    alive: false,
    respawn: 0,
    shield: 0,
    think: id * 3,
    nerve: bot ? nerve * (0.6 + rand(state) * 0.8) : 0,
    eaten: 0,
  })
  const start = Math.floor(rand(state) * NAMES.length)
  state.holes.push(make(0, 'You', '#c9f150', false))
  for (let i = 1; i <= bots; i += 1) {
    const hole = make(i, NAMES[(start + i) % NAMES.length], COLORS[i % COLORS.length], true)
    state.holes.push(hole)
    place(state, hole, START_R)
  }
  place(state, state.holes[0], START_R)
  return state
}

/** Speed in world units per frame; a wider hole is a little slower. */
export function pitSpeed(r: number): number {
  return 3.4 * Math.pow(START_R / r, 0.18)
}

function grow(hole: PitHole, size: number) {
  hole.r = Math.min(MAX_R, Math.sqrt(hole.r * hole.r + GROW * size * size))
}

/** Whether `hole` is wide enough to swallow `thing`. */
export function fits(hole: PitHole, thing: PitThing): boolean {
  return thing.size < hole.r * 0.92
}

function think(state: Pit, bot: PitHole) {
  const pace = LEVELS[state.level].pace
  let fx = 0
  let fy = 0
  let prey: PitHole | null = null
  for (const other of state.holes) {
    if (other === bot || !other.alive) continue
    const d = Math.hypot(other.x - bot.x, other.y - bot.y)
    if (other.r > bot.r * 1.18 && d < other.r + 260) {
      const w = 1 / Math.max(20, d - other.r)
      fx -= ((other.x - bot.x) / (d || 1)) * w
      fy -= ((other.y - bot.y) / (d || 1)) * w
    } else if (bot.r > other.r * 1.25 && other.shield === 0 && d < bot.r + 320 * bot.nerve) {
      if (!prey || d < Math.hypot(prey.x - bot.x, prey.y - bot.y)) prey = other
    }
  }
  if (Math.hypot(fx, fy) > 0.004) {
    bot.tx = bot.x + fx * 30000
    bot.ty = bot.y + fy * 30000
  } else if (prey) {
    bot.tx = prey.x
    bot.ty = prey.y
  } else {
    let best: PitThing | null = null
    let bestScore = 0
    const reach = 420 + bot.r * 2
    for (const thing of state.things) {
      if (thing.fall || !fits(bot, thing)) continue
      const dx = thing.x - bot.x
      const dy = thing.y - bot.y
      if (Math.abs(dx) > reach || Math.abs(dy) > reach) continue
      const score = Math.pow(PIT_KINDS[thing.kind].points, 0.8) / (Math.hypot(dx, dy) + 90)
      if (score > bestScore) {
        bestScore = score
        best = thing
      }
    }
    if (best) {
      bot.tx = best.x
      bot.ty = best.y
    } else if (Math.hypot(bot.tx - bot.x, bot.ty - bot.y) < 40) {
      bot.tx = 200 + rand(state) * (PIT_WORLD - 400)
      bot.ty = 200 + rand(state) * (PIT_WORLD - 400)
    }
  }
  // A bot hesitates now and then, so it is not a perfect vacuum.
  if (rand(state) > pace) {
    bot.tx = bot.x + (rand(state) - 0.5) * 200
    bot.ty = bot.y + (rand(state) - 0.5) * 200
  }
}

function moveThings(state: Pit) {
  for (const thing of state.things) {
    if (thing.fall) continue
    if (thing.kind === 'person') {
      // People wander, and run from any hole that comes close.
      for (const hole of state.holes) {
        if (!hole.alive) continue
        const dx = thing.x - hole.x
        const dy = thing.y - hole.y
        const d = Math.hypot(dx, dy)
        if (d < hole.r + 70 && d > 0 && fits(hole, thing)) {
          thing.vx += (dx / d) * 0.12
          thing.vy += (dy / d) * 0.12
        }
      }
      if (rand(state) < 0.01) {
        const a = rand(state) * Math.PI * 2
        thing.vx = Math.cos(a) * 0.35
        thing.vy = Math.sin(a) * 0.35
      }
      const v = Math.hypot(thing.vx, thing.vy)
      if (v > 1.1) {
        thing.vx = (thing.vx / v) * 1.1
        thing.vy = (thing.vy / v) * 1.1
      }
      thing.x = Math.max(10, Math.min(PIT_WORLD - 10, thing.x + thing.vx))
      thing.y = Math.max(10, Math.min(PIT_WORLD - 10, thing.y + thing.vy))
      if (thing.x <= 10 || thing.x >= PIT_WORLD - 10) thing.vx *= -1
      if (thing.y <= 10 || thing.y >= PIT_WORLD - 10) thing.vy *= -1
    } else if (thing.vx || thing.vy) {
      thing.x += thing.vx
      thing.y += thing.vy
      if (thing.x < -40) thing.x += PIT_WORLD + 80
      if (thing.x > PIT_WORLD + 40) thing.x -= PIT_WORLD + 80
      if (thing.y < -40) thing.y += PIT_WORLD + 80
      if (thing.y > PIT_WORLD + 40) thing.y -= PIT_WORLD + 80
    }
  }
}

export function stepPit(state: Pit, input: PitInput): Pit {
  state.events = []
  if (state.over) return state
  state.frame += 1
  state.time -= 1
  if (state.time <= 0) {
    state.time = 0
    state.over = true
    return state
  }
  const you = state.holes[0]
  you.tx = input.tx
  you.ty = input.ty

  for (const hole of state.holes) {
    if (!hole.alive) {
      hole.respawn -= 1
      if (hole.respawn <= 0) place(state, hole, Math.max(START_R, hole.r * 0.55))
      continue
    }
    if (hole.shield > 0) hole.shield -= 1
    if (hole.bot) {
      hole.think -= 1
      if (hole.think <= 0) {
        hole.think = 12
        think(state, hole)
      }
    }
    const dx = hole.tx - hole.x
    const dy = hole.ty - hole.y
    const d = Math.hypot(dx, dy)
    if (d > 1) {
      const pace = pitSpeed(hole.r) * Math.min(1, d / Math.max(24, hole.r * 0.8))
      hole.x += (dx / d) * pace
      hole.y += (dy / d) * pace
    }
    hole.x = Math.max(hole.r * 0.5, Math.min(PIT_WORLD - hole.r * 0.5, hole.x))
    hole.y = Math.max(hole.r * 0.5, Math.min(PIT_WORLD - hole.r * 0.5, hole.y))
  }

  moveThings(state)

  // Swallowing: a thing tips in once its middle is well inside a wide enough hole.
  let removed = false
  for (const thing of state.things) {
    if (thing.fall) {
      thing.fall += 1 / FALL_FRAMES
      const hole = state.holes[thing.hole]
      thing.x += (hole.x - thing.x) * 0.2
      thing.y += (hole.y - thing.y) * 0.2
      thing.angle += 0.08
      if (thing.fall >= 1) removed = true
      continue
    }
    for (const hole of state.holes) {
      if (!hole.alive || !fits(hole, thing)) continue
      const dx = thing.x - hole.x
      const dy = thing.y - hole.y
      const reach = hole.r - thing.size * 0.45
      if (dx * dx + dy * dy > reach * reach) continue
      thing.fall = 0.001
      thing.hole = hole.id
      const points = PIT_KINDS[thing.kind].points
      hole.score += points
      hole.eaten += 1
      const before = Math.floor(hole.r / 10)
      grow(hole, thing.size)
      state.events.push({ type: 'eat', hole: hole.id, kind: thing.kind, points, x: thing.x, y: thing.y })
      if (Math.floor(hole.r / 10) > before) state.events.push({ type: 'grow', hole: hole.id, r: hole.r })
      break
    }
  }
  if (removed) state.things = state.things.filter((thing) => thing.fall < 1)

  // People and traffic keep coming; buildings do not.
  let people = 0
  let cars = 0
  for (const thing of state.things) {
    if (thing.kind === 'person') people += 1
    else if (thing.kind === 'car' || thing.kind === 'bus') {
      if (thing.vx || thing.vy) cars += 1
    }
  }
  if (people < 120 && state.frame % 20 === 0) spawnPerson(state)
  if (cars < 18 && state.frame % 90 === 0) spawnVehicle(state, rand(state) < 0.15 ? 'bus' : 'car')

  // Holes swallow clearly smaller holes.
  for (const big of state.holes) {
    if (!big.alive) continue
    for (const small of state.holes) {
      if (small === big || !small.alive || small.shield > 0 || big.r < small.r * 1.2) continue
      const d = Math.hypot(small.x - big.x, small.y - big.y)
      if (d > big.r - small.r * 0.5) continue
      small.alive = false
      small.respawn = 120
      big.score += 50 + Math.round(small.score * 0.2)
      grow(big, small.r)
      state.events.push({ type: 'swallow', hole: big.id, victim: small.id, x: small.x, y: small.y })
    }
  }
  return state
}

/** Holes ranked by points, best first. */
export function pitRanking(state: Pit): PitHole[] {
  return [...state.holes].sort((a, b) => b.score - a.score)
}

/** True for points on a street. */
export function pitOnRoad(x: number, y: number): boolean {
  return onRoad(x) || onRoad(y)
}
