import { nextRandom } from './random'

/**
 * A worm arena. Every snake, you included, steers its head toward a
 * target angle at a limited turn rate, and its body follows like a rope. A
 * head that touches another snake's body ends that snake, which spills its
 * length as food. Your own body is safe to cross. Boosting doubles the speed
 * and burns length. The arena is a circle; its rim is deadly.
 * `stepWyrm` advances the state in place, one 60 Hz frame at a time.
 */

export const WYRM_R = 1500
export const ORBS = 650
export const START_MASS = 12
const SPACING = 6
const SPEED = 2.4
const BOOST = 4.8
const MIN_BOOST_MASS = 14

export type WyrmLevel = 'relaxed' | 'normal' | 'fierce'

export type WyrmPoint = { x: number; y: number }

export type Snake = {
  id: number
  name: string
  color: string
  bot: boolean
  alive: boolean
  pts: WyrmPoint[]
  angle: number
  /** Where the head wants to point. */
  aim: number
  mass: number
  boost: boolean
  respawn: number
  think: number
  /** 0..1: how readily a bot goes for a kill. */
  nerve: number
  kills: number
  peak: number
  /** Frames left in which nothing can kill this snake, after spawning. */
  shield: number
}

export type Orb = { x: number; y: number; value: number; hue: number }

export type WyrmEvent =
  | { type: 'eat'; id: number; value: number }
  | { type: 'death'; id: number; by: number; x: number; y: number }
  | { type: 'boost'; id: number }

export type Wyrm = {
  snakes: Snake[]
  orbs: Orb[]
  level: WyrmLevel
  frame: number
  dead: boolean
  seed: number
  events: WyrmEvent[]
}

export type WyrmInput = {
  /** The angle the player's head should turn toward, in radians. */
  aim: number
  boost: boolean
}

const LEVELS: Record<WyrmLevel, { bots: number; look: number; nerve: number }> = {
  relaxed: { bots: 9, look: 70, nerve: 0.15 },
  normal: { bots: 12, look: 110, nerve: 0.45 },
  fierce: { bots: 15, look: 150, nerve: 0.85 },
}

const NAMES = [
  'Mossy',
  'Pixel',
  'Nova',
  'Bramble',
  'Echo',
  'Juniper',
  'Quill',
  'Rook',
  'Sable',
  'Tango',
  'Umber',
  'Vex',
  'Wren',
  'Zephyr',
  'Ember',
  'Fable',
  'Gizmo',
  'Hazel',
]
const COLORS = ['#ff6b5b', '#ff9f43', '#ffd54a', '#2dd4bf', '#67e8f9', '#60a5fa', '#b794f6', '#f472b6', '#f0a35e']

/** Body thickness (radius) for a snake of this mass. */
export function wyrmRadius(mass: number): number {
  return Math.min(20, 6.5 + Math.sqrt(mass) * 0.5)
}

/** Body segments for a snake of this mass. */
export function segmentsFor(mass: number): number {
  return Math.min(420, Math.floor(8 + mass * 0.6))
}

function turnRate(mass: number): number {
  return Math.max(0.045, 0.085 - Math.sqrt(mass) * 0.0015)
}

function rand(state: Wyrm) {
  const next = nextRandom(state.seed)
  state.seed = next.seed
  return next.value
}

function wrapAngle(a: number) {
  while (a > Math.PI) a -= Math.PI * 2
  while (a < -Math.PI) a += Math.PI * 2
  return a
}

function randomOrb(state: Wyrm): Orb {
  const a = rand(state) * Math.PI * 2
  const d = Math.sqrt(rand(state)) * (WYRM_R - 40)
  return {
    x: Math.cos(a) * d,
    y: Math.sin(a) * d,
    value: rand(state) < 0.12 ? 2 : 1,
    hue: Math.floor(rand(state) * 360),
  }
}

/** A spawn point far from every head and body. */
function openSpot(state: Wyrm, inner: number) {
  let best = { x: 0, y: 0 }
  let bestGap = -1
  for (let tries = 0; tries < 16; tries += 1) {
    const a = rand(state) * Math.PI * 2
    const d = Math.sqrt(rand(state)) * inner
    const x = Math.cos(a) * d
    const y = Math.sin(a) * d
    let gap = Infinity
    for (const snake of state.snakes) {
      if (!snake.alive) continue
      for (let i = 0; i < snake.pts.length; i += 4) {
        const p = snake.pts[i]
        gap = Math.min(gap, Math.hypot(p.x - x, p.y - y))
      }
    }
    if (gap > bestGap) {
      bestGap = gap
      best = { x, y }
    }
    if (gap > 500) break
  }
  return best
}

function place(state: Wyrm, snake: Snake, mass: number, inner: number) {
  const spot = openSpot(state, inner)
  const angle = Math.atan2(-spot.y, -spot.x) + (rand(state) - 0.5) * 1.2
  snake.mass = mass
  snake.pts = []
  const n = segmentsFor(mass)
  for (let i = 0; i < n; i += 1)
    snake.pts.push({ x: spot.x - Math.cos(angle) * SPACING * i, y: spot.y - Math.sin(angle) * SPACING * i })
  snake.angle = angle
  snake.aim = angle
  snake.alive = true
  snake.boost = false
  snake.shield = 120
  snake.peak = Math.max(snake.peak, mass)
}

export function freshWyrm(seed = 9, level: WyrmLevel = 'normal'): Wyrm {
  const state: Wyrm = { snakes: [], orbs: [], level, frame: 0, dead: false, seed, events: [] }
  for (let i = 0; i < ORBS; i += 1) state.orbs.push(randomOrb(state))
  const { bots, nerve } = LEVELS[level]
  const make = (id: number, name: string, color: string, bot: boolean): Snake => ({
    id,
    name,
    color,
    bot,
    alive: false,
    pts: [],
    angle: 0,
    aim: 0,
    mass: 0,
    boost: false,
    respawn: 0,
    think: id % 6,
    nerve: bot ? Math.min(1, nerve * (0.6 + rand(state) * 0.8)) : 0,
    kills: 0,
    peak: 0,
    shield: 0,
  })
  state.snakes.push(make(0, 'You', '#c9f150', false))
  const start = Math.floor(rand(state) * NAMES.length)
  for (let i = 1; i <= bots; i += 1) {
    const bot = make(i, NAMES[(start + i) % NAMES.length], COLORS[i % COLORS.length], true)
    state.snakes.push(bot)
    // A spread of lengths, so some rivals are worth hunting and some are worth avoiding.
    place(state, bot, 10 + Math.pow(rand(state), 2) * 90, WYRM_R - 200)
  }
  place(state, state.snakes[0], START_MASS, WYRM_R * 0.55)
  state.snakes[0].shield = 150
  return state
}

/** Turns a dead snake's length into food along its body. */
function spill(state: Wyrm, snake: Snake) {
  const pieces = Math.max(4, Math.floor(snake.pts.length / 2))
  const value = Math.max(1, Math.round((snake.mass * 0.8) / pieces))
  for (let i = 0; i < snake.pts.length; i += 2) {
    const p = snake.pts[i]
    state.orbs.push({
      x: p.x + (rand(state) - 0.5) * 14,
      y: p.y + (rand(state) - 0.5) * 14,
      value: Math.min(6, value),
      hue: -1 - snake.id,
    })
  }
}

function kill(state: Wyrm, snake: Snake, by: number) {
  if (!snake.alive) return
  const head = snake.pts[0]
  spill(state, snake)
  snake.alive = false
  snake.respawn = 150
  snake.boost = false
  if (by >= 0) state.snakes[by].kills += 1
  state.events.push({ type: 'death', id: snake.id, by, x: head.x, y: head.y })
  if (!snake.bot) state.dead = true
  snake.pts = []
}

/** Bot steering: avoid bodies and the rim, then hunt heads or graze. */
function think(state: Wyrm, bot: Snake) {
  const { look } = LEVELS[state.level]
  const head = bot.pts[0]
  const r = wyrmRadius(bot.mass)
  const fx = Math.cos(bot.angle)
  const fy = Math.sin(bot.angle)
  let ax = 0
  let ay = 0
  const reach = look + r * 4
  for (const other of state.snakes) {
    if (!other.alive || other === bot) continue
    const or = wyrmRadius(other.mass)
    for (let i = 0; i < other.pts.length; i += 2) {
      const p = other.pts[i]
      const dx = p.x - head.x
      const dy = p.y - head.y
      if (Math.abs(dx) > reach || Math.abs(dy) > reach) continue
      const d = Math.hypot(dx, dy) - or
      if (d > reach) continue
      const ahead = (dx * fx + dy * fy) / (Math.hypot(dx, dy) || 1)
      if (ahead < -0.2) continue
      const w = (1 + ahead) / Math.max(4, d)
      ax -= (dx / (d + or || 1)) * w
      ay -= (dy / (d + or || 1)) * w
    }
  }
  const out = Math.hypot(head.x, head.y)
  if (out > WYRM_R - 240) {
    const w = ((out - (WYRM_R - 240)) / 240) * 0.2
    ax -= (head.x / out) * w
    ay -= (head.y / out) * w
  }
  // Near the rim nothing matters more than turning back.
  if (out > WYRM_R - 140 - r * 2 && head.x * fx + head.y * fy > 0) {
    bot.aim = Math.atan2(-head.y, -head.x) + (bot.id % 2 ? 0.5 : -0.5)
    bot.boost = false
    return
  }
  const danger = Math.hypot(ax, ay)
  if (danger > 0.012) {
    bot.aim = Math.atan2(ay, ax)
    bot.boost = danger > 0.05 && bot.mass > 30 && rand(state) < 0.4
    return
  }
  bot.boost = false

  // Cut in front of a nearby head.
  if (bot.nerve > 0 && bot.mass > 18) {
    for (const other of state.snakes) {
      if (!other.alive || other === bot || other.shield > 0) continue
      const oh = other.pts[0]
      const d = Math.hypot(oh.x - head.x, oh.y - head.y)
      if (d > 120 + bot.nerve * 160 || d < 30) continue
      if (rand(state) > bot.nerve * 0.6) continue
      const lead = 50 + d * 0.5
      const tx = oh.x + Math.cos(other.angle) * lead
      const ty = oh.y + Math.sin(other.angle) * lead
      bot.aim = Math.atan2(ty - head.y, tx - head.x)
      bot.boost = bot.mass > 40 && d < 160 && rand(state) < bot.nerve * 0.5
      return
    }
  }

  // Graze the richest food nearby.
  let best: Orb | null = null
  let bestScore = 0
  for (const orb of state.orbs) {
    const dx = orb.x - head.x
    const dy = orb.y - head.y
    if (Math.abs(dx) > 260 || Math.abs(dy) > 260) continue
    const d = Math.hypot(dx, dy)
    const facing = (dx * fx + dy * fy) / (d || 1)
    const score = (orb.value * (1.4 + facing)) / (d + 30)
    if (score > bestScore) {
      bestScore = score
      best = orb
    }
  }
  if (best) bot.aim = Math.atan2(best.y - head.y, best.x - head.x)
  else bot.aim = wrapAngle(bot.angle + (rand(state) - 0.5) * 0.8)
}

function move(state: Wyrm, snake: Snake) {
  const delta = wrapAngle(snake.aim - snake.angle)
  const rate = turnRate(snake.mass) * (snake.boost ? 0.8 : 1)
  snake.angle = wrapAngle(snake.angle + Math.max(-rate, Math.min(rate, delta)))
  const boosting = snake.boost && snake.mass > MIN_BOOST_MASS
  const speed = boosting ? BOOST : SPEED
  const head = snake.pts[0]
  head.x += Math.cos(snake.angle) * speed
  head.y += Math.sin(snake.angle) * speed
  // The body hangs off the head like a rope.
  for (let i = 1; i < snake.pts.length; i += 1) {
    const a = snake.pts[i - 1]
    const b = snake.pts[i]
    const dx = b.x - a.x
    const dy = b.y - a.y
    const d = Math.hypot(dx, dy)
    if (d > SPACING) {
      b.x = a.x + (dx / d) * SPACING
      b.y = a.y + (dy / d) * SPACING
    }
  }
  if (boosting) {
    snake.mass -= 0.09
    if (state.frame % 9 === 0) {
      const tail = snake.pts[snake.pts.length - 1]
      state.orbs.push({ x: tail.x, y: tail.y, value: 1, hue: -1 - snake.id })
      if (!snake.bot) state.events.push({ type: 'boost', id: snake.id })
    }
  }
  const want = segmentsFor(snake.mass)
  while (snake.pts.length < want) {
    const tail = snake.pts[snake.pts.length - 1]
    snake.pts.push({ x: tail.x, y: tail.y })
  }
  while (snake.pts.length > want && snake.pts.length > 4) snake.pts.pop()
}

export function stepWyrm(state: Wyrm, input: WyrmInput): Wyrm {
  state.events = []
  state.frame += 1
  const you = state.snakes[0]
  if (you.alive) {
    you.aim = input.aim
    you.boost = input.boost
  }
  for (const snake of state.snakes) {
    if (!snake.alive) {
      if (snake.bot) {
        snake.respawn -= 1
        if (snake.respawn <= 0) place(state, snake, 10 + rand(state) * 20, WYRM_R - 200)
      }
      continue
    }
    if (snake.shield > 0) snake.shield -= 1
    if (snake.bot) {
      snake.think -= 1
      if (snake.think <= 0) {
        snake.think = 5
        think(state, snake)
      }
    }
    move(state, snake)
  }

  // Food: nearby orbs drift into the mouth.
  for (const snake of state.snakes) {
    if (!snake.alive) continue
    const head = snake.pts[0]
    const r = wyrmRadius(snake.mass)
    const pull = r + 26
    for (let i = state.orbs.length - 1; i >= 0; i -= 1) {
      const orb = state.orbs[i]
      const dx = head.x - orb.x
      const dy = head.y - orb.y
      if (dx > pull || dx < -pull || dy > pull || dy < -pull) continue
      const d = Math.hypot(dx, dy)
      if (d < r + 3) {
        snake.mass += orb.value
        snake.peak = Math.max(snake.peak, snake.mass)
        if (!snake.bot) state.events.push({ type: 'eat', id: snake.id, value: orb.value })
        state.orbs[i] = state.orbs[state.orbs.length - 1]
        state.orbs.pop()
      } else if (d < pull) {
        orb.x += (dx / d) * 2.6
        orb.y += (dy / d) * 2.6
      }
    }
  }
  while (state.orbs.length < ORBS) state.orbs.push(randomOrb(state))
  if (state.orbs.length > ORBS * 3) state.orbs.splice(0, state.orbs.length - ORBS * 3)

  // Collisions: a head against any other body, or the rim.
  const doomed: Array<[Snake, number]> = []
  for (const snake of state.snakes) {
    if (!snake.alive) continue
    const head = snake.pts[0]
    const r = wyrmRadius(snake.mass)
    if (Math.hypot(head.x, head.y) > WYRM_R - r) {
      doomed.push([snake, -1])
      continue
    }
    if (snake.shield > 0) continue
    let by = -2
    for (const other of state.snakes) {
      if (other === snake || !other.alive || other.shield > 0) continue
      const reach = r * 0.75 + wyrmRadius(other.mass)
      const box = reach + other.pts.length * SPACING
      if (Math.abs(other.pts[0].x - head.x) > box || Math.abs(other.pts[0].y - head.y) > box) continue
      for (let i = 0; i < other.pts.length; i += 1) {
        const p = other.pts[i]
        const dx = p.x - head.x
        const dy = p.y - head.y
        if (dx * dx + dy * dy < reach * reach) {
          by = other.id
          break
        }
      }
      if (by >= 0) break
    }
    if (by >= 0) doomed.push([snake, by])
  }
  for (const [snake, by] of doomed) kill(state, snake, by)
  return state
}

/** The length shown to players: mass in tenths, so every orb visibly counts. */
export function wyrmLength(mass: number): number {
  return Math.floor(mass * 10)
}

/** Living snakes ranked by mass, largest first. */
export function wyrmRanking(state: Wyrm): Snake[] {
  return state.snakes.filter((snake) => snake.alive).sort((a, b) => b.mass - a.mass)
}
