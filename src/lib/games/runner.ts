import { nextRandom } from './random'

export const RUN_W = 640
export const RUN_H = 320
/** Feet height of the ground line. */
export const RUN_GROUND = 262
/** Left edge of the runner's body. */
export const RUN_X = 96
export const RUN_BODY_W = 24
export const RUN_STAND_H = 46
export const RUN_DUCK_H = 26

const GRAVITY = 0.62
const JUMP_V = -11.6
/** Releasing the jump early caps the rise, so a tap is a short hop. */
const SHORT_HOP_V = -4.2
/** Frames of full rise every jump gets, so even a quick tap on a phone clears a hurdle. */
const MIN_RISE = 4
const MAX_SPEED = 13
const START_SPEED = 6
/** Pixels per metre on the score readout. */
export const RUN_METRE = 30

export type ObstacleKind = 'hurdle' | 'wall' | 'bird'
/** `y` is the top of the hit box; the box runs to `y + h`. */
export type Obstacle = { kind: ObstacleKind; x: number; y: number; w: number; h: number }
export type Coin = { x: number; y: number; taken: boolean }
export type RunEvent =
  | { type: 'jump' }
  | { type: 'land' }
  | { type: 'coin'; x: number; y: number }
  | { type: 'milestone'; metres: number }
  | { type: 'dead'; x: number; y: number }

export type Runner = {
  /** Feet position; equals RUN_GROUND on the ground. */
  y: number
  vy: number
  ducking: boolean
  grounded: boolean
  obstacles: Obstacle[]
  coins: Coin[]
  distance: number
  speed: number
  coinsTaken: number
  score: number
  dead: boolean
  tick: number
  /** Frames a jump press stays buffered before landing. */
  buffer: number
  /** Frames after running off the ground in which a jump still counts. */
  coyote: number
  /** Frames since the last take-off. */
  air: number
  /** Pixels left before the next obstacle spawns. */
  gap: number
  seed: number
  events: RunEvent[]
}

export type RunInput = { jump: boolean; hold: boolean; duck: boolean }

export function freshRunner(seed = 7): Runner {
  return {
    y: RUN_GROUND,
    vy: 0,
    ducking: false,
    grounded: true,
    obstacles: [],
    coins: [],
    distance: 0,
    speed: START_SPEED,
    coinsTaken: 0,
    score: 0,
    dead: false,
    tick: 0,
    buffer: 0,
    coyote: 0,
    air: 0,
    gap: 420,
    seed,
    events: [],
  }
}

export function runnerMetres(state: Runner): number {
  return Math.floor(state.distance / RUN_METRE)
}

/** The runner's hit box, a little smaller than the drawing so near misses feel fair. */
export function runnerBox(state: Runner) {
  const h = state.ducking && state.grounded ? RUN_DUCK_H : RUN_STAND_H
  return { x: RUN_X + 4, y: state.y - h + 4, w: RUN_BODY_W - 8, h: h - 6 }
}

function overlaps(
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number },
) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y
}

/** Builds the next obstacle group at x, returning it and the coins that go with it. */
function spawn(state: Runner, x: number, rand: () => number): { obstacles: Obstacle[]; coins: Coin[]; width: number } {
  const metres = runnerMetres(state)
  const options: ObstacleKind[] = ['hurdle', 'hurdle']
  if (metres > 60) options.push('wall')
  if (metres > 140) options.push('bird', 'bird')
  const kind = options[Math.floor(rand() * options.length)]
  const ground = RUN_GROUND
  const obstacles: Obstacle[] = []
  if (kind === 'hurdle') {
    const double = metres > 100 && rand() < 0.35
    const h = 30 + Math.floor(rand() * 8)
    obstacles.push({ kind, x, y: ground - h, w: 16, h })
    if (double) obstacles.push({ kind, x: x + 58 + state.speed * 2, y: ground - h, w: 16, h })
  } else if (kind === 'wall') {
    const h = 50 + Math.floor(rand() * 8)
    obstacles.push({ kind, x, y: ground - h, w: 30, h })
  } else {
    // Head height: duck under it, or clear it with a full jump.
    obstacles.push({ kind, x, y: ground - 62, w: 34, h: 26 })
  }
  const last = obstacles[obstacles.length - 1]
  const width = last.x + last.w - x
  const coins: Coin[] = []
  if (rand() < 0.45) {
    // An arc of coins over the obstacle rewards a full jump.
    const top = kind === 'bird' ? ground - 104 : obstacles[0].y - 46
    for (let i = 0; i < 5; i += 1) {
      const t = i / 4
      coins.push({ x: x + width / 2 - 64 + i * 32, y: top + Math.pow(t * 2 - 1, 2) * 30, taken: false })
    }
  } else if (rand() < 0.3) {
    for (let i = 0; i < 4; i += 1) coins.push({ x: x + width + 70 + i * 26, y: ground - 18, taken: false })
  }
  return { obstacles, coins, width }
}

export function stepRunner(state: Runner, input: RunInput | boolean): Runner {
  if (state.dead) return state
  const inp: RunInput = typeof input === 'boolean' ? { jump: input, hold: input, duck: false } : input
  const events: RunEvent[] = []
  let { y, vy, grounded, buffer, coyote, gap, seed } = state
  let air = state.air + 1
  const tick = state.tick + 1
  buffer = inp.jump ? 7 : Math.max(0, buffer - 1)
  coyote = grounded ? 6 : Math.max(0, coyote - 1)

  if (buffer > 0 && (grounded || coyote > 0) && vy >= 0) {
    vy = JUMP_V
    grounded = false
    buffer = 0
    coyote = 0
    air = 0
    events.push({ type: 'jump' })
  }
  if (!grounded) {
    if (!inp.hold && air >= MIN_RISE && vy < SHORT_HOP_V) vy = SHORT_HOP_V
    vy += GRAVITY + (inp.duck ? 0.9 : 0)
    y += vy
    if (y >= RUN_GROUND) {
      y = RUN_GROUND
      vy = 0
      grounded = true
      events.push({ type: 'land' })
    }
  }
  const ducking = inp.duck && grounded

  const speed = Math.min(MAX_SPEED, START_SPEED + state.distance / 4200)
  const distance = state.distance + speed
  const before = runnerMetres(state)
  const metres = Math.floor(distance / RUN_METRE)
  if (Math.floor(metres / 100) > Math.floor(before / 100)) events.push({ type: 'milestone', metres })

  let obstacles = state.obstacles.map((o) => ({ ...o, x: o.x - speed })).filter((o) => o.x + o.w > -60)
  let coins = state.coins.map((c) => ({ ...c, x: c.x - speed })).filter((c) => c.x > -30)

  gap -= speed
  if (gap <= 0) {
    const r = nextRandom(seed)
    let s = r.seed
    const rand = () => {
      const next = nextRandom(s)
      s = next.seed
      return next.value
    }
    const made = spawn({ ...state, distance }, RUN_W + 40, rand)
    obstacles = obstacles.concat(made.obstacles)
    coins = coins.concat(made.coins)
    // Always leave room to land and jump again at the current speed.
    const airtime = (2 * -JUMP_V) / GRAVITY
    gap = made.width + speed * airtime * 0.9 + 60 + rand() * speed * 48
    seed = s
  }

  const next: Runner = {
    ...state,
    y,
    vy,
    grounded,
    ducking,
    obstacles,
    coins,
    distance,
    speed,
    tick,
    buffer,
    coyote,
    air,
    gap,
    seed,
    events,
  }

  const box = runnerBox(next)
  let coinsTaken = state.coinsTaken
  for (const coin of coins) {
    if (coin.taken) continue
    if (overlaps(box, { x: coin.x - 9, y: coin.y - 9, w: 18, h: 18 })) {
      coin.taken = true
      coinsTaken += 1
      events.push({ type: 'coin', x: coin.x, y: coin.y })
    }
  }
  next.coinsTaken = coinsTaken
  next.score = metres + coinsTaken * 10

  const hit = obstacles.find((o) => overlaps(box, { x: o.x + 2, y: o.y + 2, w: o.w - 4, h: o.h - 2 }))
  if (hit) {
    next.dead = true
    events.push({ type: 'dead', x: RUN_X + RUN_BODY_W / 2, y: y - 20 })
  }
  return next
}
