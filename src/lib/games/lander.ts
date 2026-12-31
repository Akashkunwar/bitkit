import { nextRandom } from './random'

export const LAND_W = 640
export const LAND_H = 440

/** Safe-landing limits, in the game's own units (pixels per frame and radians). */
export const SAFE = { descent: 1.0, drift: 0.6, tilt: (10 * Math.PI) / 180 }
/** Readouts show speeds multiplied by this, so the limits read as 10 and 6. */
export const SPEED_UNIT = 10

const THRUST = 0.05
const TURN = 0.036
const MAX_TILT = Math.PI * 0.6
/** Foot positions relative to the centre, before rotation. */
export const FEET = [
  { x: -12, y: 15 },
  { x: 12, y: 15 },
]

export type Point = { x: number; y: number }
export type Pad = { x1: number; x2: number; y: number; mult: number }
export type LanderInput = { left: boolean; right: boolean; thrust: boolean }

export type Lander = {
  x: number
  y: number
  vx: number
  vy: number
  angle: number
  fuel: number
  maxFuel: number
  terrain: Point[]
  pads: Pad[]
  level: number
  gravity: number
  wind: number
  seed: number
  thrusting: boolean
  landed: boolean
  crashed: boolean
  pad: Pad | null
  reason: string
  tick: number
}

function rng(seed: number) {
  let s = seed
  return () => {
    const r = nextRandom(s)
    s = r.seed
    return r.value
  }
}

/** Jagged terrain with two or three flat pads; narrower pads pay more. */
export function makeTerrain(level: number, seed: number): { terrain: Point[]; pads: Pad[] } {
  const rand = rng(seed * 7919 + level)
  const step = 16
  const n = Math.floor(LAND_W / step) + 1
  const amp = Math.min(130, 60 + level * 12)
  const base = LAND_H - 110
  const phases = [rand() * 6, rand() * 6, rand() * 6]
  const terrain: Point[] = []
  for (let i = 0; i < n; i += 1) {
    const x = i * step
    const u = x / LAND_W
    const y =
      base -
      amp *
        (0.5 * Math.sin(u * 5 + phases[0]) + 0.3 * Math.sin(u * 11 + phases[1]) + 0.2 * Math.sin(u * 23 + phases[2])) +
      (rand() - 0.5) * 18
    terrain.push({ x, y: Math.max(LAND_H * 0.42, Math.min(LAND_H - 18, y)) })
  }
  const shrink = level >= 4 ? 0.8 : level >= 2 ? 0.9 : 1
  const specs = [
    { cells: Math.max(2, Math.round(3 * shrink)), mult: 5 },
    { cells: Math.max(3, Math.round(4 * shrink)), mult: 3 },
    { cells: Math.max(4, Math.round(6 * shrink)), mult: 2 },
  ]
  // Shuffle where each pad goes across the width.
  const slots = [0, 1, 2].sort(() => rand() - 0.5)
  const pads: Pad[] = []
  const third = Math.floor((n - 1) / 3)
  specs.forEach((spec, k) => {
    if (level === 1 && spec.mult === 5 && rand() < 0.3) return
    const slot = slots[k]
    const lo = slot * third + 1
    const hi = (slot + 1) * third - spec.cells - 1
    const start = lo + Math.floor(rand() * Math.max(1, hi - lo))
    const end = start + spec.cells
    let y = 0
    for (let i = start; i <= end; i += 1) y += terrain[i].y
    y = Math.max(LAND_H * 0.5, y / (spec.cells + 1))
    for (let i = start; i <= end; i += 1) terrain[i].y = y
    pads.push({ x1: terrain[start].x, x2: terrain[end].x, y, mult: spec.mult })
  })
  pads.sort((a, b) => a.x1 - b.x1)
  return { terrain, pads }
}

export function groundAt(terrain: Point[], x: number): number {
  if (x <= terrain[0].x) return terrain[0].y
  const last = terrain[terrain.length - 1]
  if (x >= last.x) return last.y
  const step = terrain[1].x - terrain[0].x
  const i = Math.min(terrain.length - 2, Math.floor((x - terrain[0].x) / step))
  const a = terrain[i]
  const b = terrain[i + 1]
  return a.y + ((x - a.x) / (b.x - a.x)) * (b.y - a.y)
}

export function freshLander(level = 1, seed = 1): Lander {
  const { terrain, pads } = makeTerrain(level, seed)
  const rand = rng(seed + level * 31)
  const windSide = rand() < 0.5 ? -1 : 1
  const maxFuel = Math.max(420, 900 - (level - 1) * 70)
  const fromLeft = rand() < 0.5
  return {
    // Start clear of the instrument panel in the top-left corner.
    x: fromLeft ? 230 : LAND_W - 170,
    y: 76,
    vx: fromLeft ? 0.9 : -0.9,
    vy: 0,
    angle: 0,
    fuel: maxFuel,
    maxFuel,
    terrain,
    pads,
    level,
    gravity: Math.min(0.03, 0.016 + (level - 1) * 0.002),
    wind: level >= 3 ? windSide * Math.min(0.008, 0.002 * (level - 2)) : 0,
    seed,
    thrusting: false,
    landed: false,
    crashed: false,
    pad: null,
    reason: '',
    tick: 0,
  }
}

/** Same terrain, full tank, back at the top: a retry after a crash. */
export function retryLander(state: Lander): Lander {
  return { ...freshLander(state.level, state.seed), terrain: state.terrain, pads: state.pads }
}

export function feetOf(state: { x: number; y: number; angle: number }): Point[] {
  const c = Math.cos(state.angle)
  const s = Math.sin(state.angle)
  return FEET.map((f) => ({ x: state.x + f.x * c - f.y * s, y: state.y + f.x * s + f.y * c }))
}

/** Height of the lowest foot above the ground below it. */
export function altitude(state: Lander): number {
  return Math.min(...feetOf(state).map((foot) => groundAt(state.terrain, foot.x) - foot.y))
}

/** Which safe-landing checks currently pass. */
export function landingChecks(state: Pick<Lander, 'vx' | 'vy' | 'angle'>) {
  return {
    descent: state.vy <= SAFE.descent,
    drift: Math.abs(state.vx) <= SAFE.drift,
    tilt: Math.abs(state.angle) <= SAFE.tilt,
  }
}

export function landingScore(state: Lander): number {
  if (!state.landed || !state.pad) return 0
  const gentle = state.vy < 0.45 ? 25 : 0
  return state.pad.mult * 50 + Math.floor(state.fuel / 10) + gentle
}

export function stepLander(state: Lander, input: LanderInput): Lander {
  if (state.landed || state.crashed) return state
  let { x, y, vx, vy, angle, fuel } = state
  if (input.left) angle -= TURN
  if (input.right) angle += TURN
  angle = Math.max(-MAX_TILT, Math.min(MAX_TILT, angle))
  const thrusting = input.thrust && fuel > 0
  if (thrusting) {
    vx += Math.sin(angle) * THRUST
    vy -= Math.cos(angle) * THRUST
    fuel = Math.max(0, fuel - 1)
  }
  vy += state.gravity
  vx += state.wind
  x += vx
  y += vy
  if (x < 14) {
    x = 14
    vx = Math.max(0, vx)
  } else if (x > LAND_W - 14) {
    x = LAND_W - 14
    vx = Math.min(0, vx)
  }
  const next: Lander = { ...state, x, y, vx, vy, angle, fuel, thrusting, tick: state.tick + 1 }

  const feet = feetOf(next)
  const touching = feet.some((foot) => foot.y >= groundAt(state.terrain, foot.x))
  // The hull hits steep slopes before the feet do.
  const hull = [
    { x: x + 14 * Math.sin(angle), y: y - 14 * Math.cos(angle) },
    { x: x - 13 * Math.cos(angle), y: y - 13 * Math.sin(angle) },
    { x: x + 13 * Math.cos(angle), y: y + 13 * Math.sin(angle) },
  ]
  const scraped = hull.some((p) => p.y >= groundAt(state.terrain, p.x))
  if (!touching && !scraped) return next

  const pad = state.pads.find((p) => feet.every((foot) => foot.x >= p.x1 - 1 && foot.x <= p.x2 + 1))
  const checks = landingChecks(next)
  let reason = ''
  if (scraped && !touching) reason = 'The hull hit the rocks.'
  else if (!pad) reason = 'Both feet need to be on a pad.'
  else if (!checks.descent) reason = 'Came down too fast.'
  else if (!checks.drift) reason = 'Sliding sideways too fast.'
  else if (!checks.tilt) reason = 'Touched down at too steep an angle.'

  if (!reason && pad) {
    const sit = pad.y - Math.max(...FEET.map((f) => f.y))
    return { ...next, y: sit, angle: 0, landed: true, pad, thrusting: false }
  }
  return { ...next, crashed: true, reason, thrusting: false }
}
