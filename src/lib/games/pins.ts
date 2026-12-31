/**
 * Pinball. The ball moves in small substeps sized to its speed (and to the
 * flippers' swing), so it never travels more than a fraction of its radius
 * between collision checks and cannot tunnel through a wall or a flipper.
 * Walls are capsules (segments with a radius); flippers are rotating capsules
 * whose surface speed is added to the bounce. Units are pixels and frames,
 * with y pointing down. `stepPins` advances the state in place.
 */

export const PINS_W = 360
export const PINS_H = 600
export const BALL_R = 8
export const LANE_X = 318
export const LANE_FLOOR = 580
export const SAVE_FRAMES = 60 * 8

const GRAVITY = 0.2
const MAX_SPEED = 17

export type Wall = {
  ax: number
  ay: number
  bx: number
  by: number
  r: number
  bounce: number
  kind?: 'sling' | 'gate'
}
export type Bumper = { x: number; y: number; r: number }
export type Drop = { x: number; y: number; h: number }
export type Lane = { x: number; y: number }
export type Side = 'left' | 'right'

export type PinsEvent =
  | { type: 'bumper'; index: number; points: number }
  | { type: 'sling'; side: Side; points: number }
  | { type: 'drop'; index: number; points: number }
  | { type: 'bank'; points: number; mult: number }
  | { type: 'lane'; index: number; points: number }
  | { type: 'lanes'; points: number; mult: number }
  | { type: 'flip'; side: Side }
  | { type: 'launch'; power: number }
  | { type: 'drain'; left: number }
  | { type: 'save' }
  | { type: 'over' }
  | { type: 'wall'; speed: number }

export type Flipper = {
  side: Side
  px: number
  py: number
  len: number
  rest: number
  up: number
  angle: number
  w: number
}

export type Pins = {
  x: number
  y: number
  vx: number
  vy: number
  flippers: [Flipper, Flipper]
  drops: boolean[]
  lanes: boolean[]
  /** Frames each bumper, slingshot and drop target stays lit after a hit. */
  glow: { bumpers: number[]; slings: number[] }
  score: number
  balls: number
  mult: number
  /** Ball resting on the plunger, waiting for a launch. */
  ready: boolean
  pull: number
  save: number
  inLane: boolean[]
  bankReset: number
  still: number
  dead: boolean
  tick: number
  events: PinsEvent[]
}

export type PinsInput = { left: boolean; right: boolean; plunge: boolean }

function wall(ax: number, ay: number, bx: number, by: number, r = 2, bounce = 0.45, kind?: Wall['kind']): Wall {
  return { ax, ay, bx, by, r, bounce, kind }
}

/** The top arch, as short segments. */
function arch(): Wall[] {
  const out: Wall[] = []
  const cx = 180
  const cy = 180
  const radius = 168
  const steps = 28
  for (let i = 0; i < steps; i += 1) {
    const a1 = Math.PI + (i / steps) * Math.PI
    const a2 = Math.PI + ((i + 1) / steps) * Math.PI
    out.push(
      wall(
        cx + Math.cos(a1) * radius,
        cy + Math.sin(a1) * radius,
        cx + Math.cos(a2) * radius,
        cy + Math.sin(a2) * radius,
        2,
        0.3,
      ),
    )
  }
  return out
}

export const SLINGS = {
  left: [
    [40, 392],
    [40, 452],
    [86, 486],
  ],
  right: [
    [278, 392],
    [278, 452],
    [232, 486],
  ],
} as const

export const PINS_WALLS: Wall[] = [
  ...arch(),
  wall(12, 180, 12, 470),
  // Kicks a ball that runs down the left wall back into play.
  wall(12, 250, 30, 284, 2, 0.5),
  wall(12, 470, 104, 524),
  wall(348, 180, 348, LANE_FLOOR + 20),
  wall(LANE_X, 196, LANE_X, LANE_FLOOR + 20, 2, 0.3),
  wall(LANE_X, 470, 226, 524),
  wall(LANE_X, LANE_FLOOR, 348, LANE_FLOOR, 1, 0.1),
  // A one-way gate over the plunger lane: the ball leaves, but cannot fall back in.
  wall(348, 166, LANE_X, 196, 2, 0.3, 'gate'),
  // Top lane guides.
  wall(110, 60, 110, 92, 3, 0.4),
  wall(150, 56, 150, 92, 3, 0.4),
  wall(190, 56, 190, 92, 3, 0.4),
  wall(230, 60, 230, 92, 3, 0.4),
  // Slingshots: the inner face kicks.
  wall(SLINGS.left[0][0], SLINGS.left[0][1], SLINGS.left[1][0], SLINGS.left[1][1], 3, 0.4),
  wall(SLINGS.left[1][0], SLINGS.left[1][1], SLINGS.left[2][0], SLINGS.left[2][1], 3, 0.4),
  wall(SLINGS.left[0][0], SLINGS.left[0][1], SLINGS.left[2][0], SLINGS.left[2][1], 3, 0.6, 'sling'),
  wall(SLINGS.right[0][0], SLINGS.right[0][1], SLINGS.right[1][0], SLINGS.right[1][1], 3, 0.4),
  wall(SLINGS.right[1][0], SLINGS.right[1][1], SLINGS.right[2][0], SLINGS.right[2][1], 3, 0.4),
  wall(SLINGS.right[0][0], SLINGS.right[0][1], SLINGS.right[2][0], SLINGS.right[2][1], 3, 0.6, 'sling'),
]

export const PINS_BUMPERS: Bumper[] = [
  { x: 120, y: 160, r: 19 },
  { x: 210, y: 160, r: 19 },
  { x: 165, y: 225, r: 19 },
]

export const PINS_DROPS: Drop[] = [
  { x: 300, y: 270, h: 22 },
  { x: 300, y: 298, h: 22 },
  { x: 300, y: 326, h: 22 },
]

export const PINS_LANES: Lane[] = [
  { x: 130, y: 76 },
  { x: 170, y: 76 },
  { x: 210, y: 76 },
]

const FLIP_LEN = 50

function flipper(side: Side): Flipper {
  if (side === 'left') return { side, px: 104, py: 530, len: FLIP_LEN, rest: 0.5, up: -0.5, angle: 0.5, w: 0 }
  return { side, px: 226, py: 530, len: FLIP_LEN, rest: Math.PI - 0.5, up: Math.PI + 0.5, angle: Math.PI - 0.5, w: 0 }
}

/** The flipper's centre line: [pivot x, pivot y, tip x, tip y]. */
export function flipperLine(f: Flipper): [number, number, number, number] {
  return [f.px, f.py, f.px + Math.cos(f.angle) * f.len, f.py + Math.sin(f.angle) * f.len]
}

export function freshPins(): Pins {
  return {
    x: 333,
    y: LANE_FLOOR - BALL_R - 1,
    vx: 0,
    vy: 0,
    flippers: [flipper('left'), flipper('right')],
    drops: [true, true, true],
    lanes: [false, false, false],
    glow: { bumpers: [0, 0, 0], slings: [0, 0] },
    score: 0,
    balls: 3,
    mult: 1,
    ready: true,
    pull: 0,
    save: 0,
    inLane: [false, false, false],
    bankReset: 0,
    still: 0,
    dead: false,
    tick: 0,
    events: [],
  }
}

function award(state: Pins, points: number) {
  const gained = points * state.mult
  state.score += gained
  return gained
}

function closest(ax: number, ay: number, bx: number, by: number, px: number, py: number) {
  const abx = bx - ax
  const aby = by - ay
  const len = abx * abx + aby * aby || 1
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby) / len))
  return { x: ax + abx * t, y: ay + aby * t }
}

function hitWall(state: Pins, w: Wall): boolean {
  const q = closest(w.ax, w.ay, w.bx, w.by, state.x, state.y)
  let dx = state.x - q.x
  let dy = state.y - q.y
  const reach = BALL_R + w.r
  const d2 = dx * dx + dy * dy
  if (d2 >= reach * reach) return false
  if (w.kind === 'gate') {
    // Only blocks from above: the side facing the playfield.
    const nx = -(w.by - w.ay)
    const ny = w.bx - w.ax
    const side = (state.x - w.ax) * nx + (state.y - w.ay) * ny
    if (side < 0) return false
  }
  const d = Math.sqrt(d2) || 0.0001
  if (d2 === 0) {
    dx = 0
    dy = -1
  }
  const nx = dx / d
  const ny = dy / d
  state.x = q.x + nx * reach
  state.y = q.y + ny * reach
  const vn = state.vx * nx + state.vy * ny
  if (vn < 0) {
    state.vx -= (1 + w.bounce) * vn * nx
    state.vy -= (1 + w.bounce) * vn * ny
    if (w.kind === 'sling' && vn < -1.2) {
      state.vx += nx * 5
      state.vy += ny * 5
      const side: Side = w.ax < PINS_W / 2 ? 'left' : 'right'
      state.glow.slings[side === 'left' ? 0 : 1] = 10
      state.events.push({ type: 'sling', side, points: award(state, 30) })
    } else if (vn < -2.5) state.events.push({ type: 'wall', speed: -vn })
  }
  return true
}

function hitFlipper(state: Pins, f: Flipper) {
  const [ax, ay, bx, by] = flipperLine(f)
  const q = closest(ax, ay, bx, by, state.x, state.y)
  // Tapered: thicker at the pivot.
  const along = Math.hypot(q.x - ax, q.y - ay) / f.len
  const radius = 7 - along * 3
  const dx = state.x - q.x
  const dy = state.y - q.y
  const reach = BALL_R + radius
  const d2 = dx * dx + dy * dy
  if (d2 >= reach * reach) return
  const d = Math.sqrt(d2) || 0.0001
  const nx = d2 ? dx / d : 0
  const ny = d2 ? dy / d : -1
  state.x = q.x + nx * reach
  state.y = q.y + ny * reach
  // Surface velocity of the flipper where the ball touches it.
  const rx = q.x - f.px
  const ry = q.y - f.py
  const sx = -f.w * ry
  const sy = f.w * rx
  const rvx = state.vx - sx
  const rvy = state.vy - sy
  const vn = rvx * nx + rvy * ny
  if (vn < 0) {
    const bounce = Math.abs(f.w) > 0.05 ? 0.4 : 0.15
    state.vx = sx + rvx - (1 + bounce) * vn * nx
    state.vy = sy + rvy - (1 + bounce) * vn * ny
  }
}

function hitBumper(state: Pins, index: number) {
  const b = PINS_BUMPERS[index]
  const dx = state.x - b.x
  const dy = state.y - b.y
  const reach = BALL_R + b.r
  const d2 = dx * dx + dy * dy
  if (d2 >= reach * reach) return
  const d = Math.sqrt(d2) || 0.0001
  const nx = dx / d
  const ny = dy / d
  state.x = b.x + nx * reach
  state.y = b.y + ny * reach
  const vn = state.vx * nx + state.vy * ny
  if (vn < 0) {
    state.vx -= 1.6 * vn * nx
    state.vy -= 1.6 * vn * ny
  }
  state.vx += nx * 4.2
  state.vy += ny * 4.2
  if (state.glow.bumpers[index] < 4) state.events.push({ type: 'bumper', index, points: award(state, 100) })
  state.glow.bumpers[index] = 10
}

function hitDrop(state: Pins, index: number) {
  if (!state.drops[index]) return
  const t = PINS_DROPS[index]
  const w: Wall = { ax: t.x, ay: t.y - t.h / 2, bx: t.x, by: t.y + t.h / 2, r: 4, bounce: 0.5 }
  const speed = Math.hypot(state.vx, state.vy)
  if (!hitWall(state, w)) return
  if (speed < 1) return
  state.drops[index] = false
  state.events.push({ type: 'drop', index, points: award(state, 250) })
  if (state.drops.every((up) => !up)) {
    state.mult = Math.min(5, state.mult + 1)
    state.events.push({ type: 'bank', points: award(state, 1000), mult: state.mult })
    state.bankReset = 60
  }
}

function sense(state: Pins) {
  PINS_LANES.forEach((lane, index) => {
    const inside = Math.abs(state.x - lane.x) < 14 && Math.abs(state.y - lane.y) < 14
    if (inside && !state.inLane[index] && !state.lanes[index]) {
      state.lanes[index] = true
      state.events.push({ type: 'lane', index, points: award(state, 200) })
      if (state.lanes.every(Boolean)) {
        state.mult = Math.min(5, state.mult + 1)
        state.events.push({ type: 'lanes', points: award(state, 1000), mult: state.mult })
        state.lanes = [false, false, false]
      }
    }
    state.inLane[index] = inside
  })
}

function moveFlipper(f: Flipper, held: boolean, steps: number) {
  const target = held ? f.up : f.rest
  const rate = (held ? 0.42 : 0.24) / steps
  const gap = target - f.angle
  const move = Math.max(-rate, Math.min(rate, gap))
  f.angle += move
  // Angular speed per frame, which is what the ball's velocity is measured in.
  f.w = move * steps
}

export function stepPins(state: Pins, input: PinsInput): Pins {
  state.events = []
  if (state.dead) return state
  state.tick += 1
  if (state.save > 0) state.save -= 1
  state.glow.bumpers = state.glow.bumpers.map((n) => Math.max(0, n - 1))
  state.glow.slings = state.glow.slings.map((n) => Math.max(0, n - 1))
  if (state.bankReset > 0) {
    state.bankReset -= 1
    if (state.bankReset === 0) state.drops = [true, true, true]
  }
  const [left, right] = state.flippers
  for (const [f, held] of [
    [left, input.left],
    [right, input.right],
  ] as const) {
    const resting = Math.abs(f.angle - f.rest) < 0.01
    if (held && resting) state.events.push({ type: 'flip', side: f.side })
  }

  if (state.ready) {
    moveFlipper(left, input.left, 1)
    moveFlipper(right, input.right, 1)
    if (input.plunge) state.pull = Math.min(1, state.pull + 1 / 50)
    else if (state.pull > 0) {
      const power = state.pull
      state.vy = -(11 + power * 7)
      state.vx = 0
      state.ready = false
      state.pull = 0
      state.save = SAVE_FRAMES
      state.events.push({ type: 'launch', power })
    }
    if (state.ready) {
      state.x = 333
      state.y = LANE_FLOOR - BALL_R - 1
      return state
    }
  }

  const swinging =
    Math.abs((input.left ? left.up : left.rest) - left.angle) > 0.001 ||
    Math.abs((input.right ? right.up : right.rest) - right.angle) > 0.001
  const speed = Math.hypot(state.vx, state.vy)
  const steps = Math.min(24, Math.max(swinging ? 12 : 3, Math.ceil(speed / (BALL_R * 0.35))))
  for (let i = 0; i < steps; i += 1) {
    moveFlipper(left, input.left, steps)
    moveFlipper(right, input.right, steps)
    state.vy += GRAVITY / steps
    state.x += state.vx / steps
    state.y += state.vy / steps
    for (const w of PINS_WALLS) hitWall(state, w)
    for (let b = 0; b < PINS_BUMPERS.length; b += 1) hitBumper(state, b)
    for (let t = 0; t < PINS_DROPS.length; t += 1) hitDrop(state, t)
    hitFlipper(state, left)
    hitFlipper(state, right)
    const v = Math.hypot(state.vx, state.vy)
    if (v > MAX_SPEED) {
      state.vx = (state.vx / v) * MAX_SPEED
      state.vy = (state.vy / v) * MAX_SPEED
    }
  }
  sense(state)

  // A ball that settles in the plunger lane is ready to launch again.
  if (state.x > LANE_X && state.y > LANE_FLOOR - BALL_R - 4 && Math.abs(state.vy) < 0.5) {
    state.ready = true
    state.vx = 0
    state.vy = 0
  }

  // Nudge a ball that has come to rest somewhere it should not.
  const flipperHeld = input.left || input.right
  if (Math.hypot(state.vx, state.vy) < 0.08 && !flipperHeld && !state.ready) state.still += 1
  else state.still = 0
  if (state.still > 120) {
    state.vy -= 3
    state.vx += state.x < PINS_W / 2 ? 1.5 : -1.5
    state.still = 0
  }

  if (state.y > PINS_H + BALL_R * 2) {
    if (state.save > 0) {
      state.events.push({ type: 'save' })
      resetBall(state)
      state.save = 0
      return state
    }
    state.balls -= 1
    if (state.balls <= 0) {
      state.balls = 0
      state.dead = true
      state.events.push({ type: 'over' })
      return state
    }
    state.events.push({ type: 'drain', left: state.balls })
    state.mult = 1
    resetBall(state)
  }
  return state
}

function resetBall(state: Pins) {
  state.ready = true
  state.x = 333
  state.y = LANE_FLOOR - BALL_R - 1
  state.vx = 0
  state.vy = 0
  state.pull = 0
}
