import { nextRandom } from './random'

/**
 * Hill Haul. A jeep is a rigid chassis on two sprung wheels: the
 * springs carry its weight, the tyres grip the ground through friction, and
 * the engine turns the wheels. In the air, gas tips the nose up and the
 * brake tips it down. If the driver's head touches the ground, it is over.
 *
 * World units are pixels with y pointing down. Everything steps once per
 * 60 Hz frame (in small substeps) and advances the state in place.
 */

export const HAUL_W = 640
export const HAUL_H = 360
export const PX_PER_M = 18
export const WHEEL_R = 13
export const START_X = 120

const SUB = 8
const DT = 1 / 60 / SUB
const G = 520
const MASS = 1.6
const INERTIA = (MASS * (68 * 68 + 24 * 24)) / 12
const WHEEL_M = 0.35
const WHEEL_I = 0.5 * WHEEL_M * WHEEL_R * WHEEL_R
const K_UP = 150
const C_UP = 9
const K_SIDE = 2600
const C_SIDE = 60
const REST = 9
const TRAVEL = 7
const TORQUE = 2900
const MAX_SPIN = 460 / WHEEL_R
const REVERSE_SPIN = 170 / WHEEL_R
const BRAKE = 9000
const AIR_TORQUE = 2600
const GRIP = 1.3

/** Wheel anchors in the chassis frame. */
export const ANCHORS: ReadonlyArray<readonly [number, number]> = [
  [-25, 8],
  [25, 8],
]
/** Corners of the body that collide with the ground. */
const HULL: ReadonlyArray<readonly [number, number]> = [
  [-34, -6],
  [34, -6],
  [-34, 9],
  [34, 9],
  [-14, -22],
  [14, -20],
]
export const HEAD: readonly [number, number] = [-3, -27]
export const HEAD_R = 7

export type HaulBody = { x: number; y: number; a: number; vx: number; vy: number; w: number }
export type HaulWheel = { x: number; y: number; vx: number; vy: number; spin: number; w: number; contact: boolean }
export type HaulItem = { kind: 'coin' | 'fuel'; x: number; y: number; taken: boolean }
export type HaulEvent =
  | { type: 'coin'; x: number; y: number }
  | { type: 'fuel'; x: number; y: number }
  | { type: 'land'; force: number }
  | { type: 'flip'; count: number; bonus: number }
  | { type: 'air'; seconds: number; bonus: number }
  | { type: 'marker'; meters: number }
  | { type: 'crash' }
  | { type: 'empty' }
  | { type: 'skid'; x: number; y: number }

export type Haul = {
  car: HaulBody
  wheels: [HaulWheel, HaulWheel]
  fuel: number
  coins: number
  bonus: number
  items: HaulItem[]
  nextCoin: number
  nextFuel: number
  fuelGap: number
  far: number
  air: number
  spun: number
  still: number
  /** Frames since the jeep last got further, for running dry in a dip. */
  stuck: number
  frame: number
  dead: boolean
  reason: '' | 'crash' | 'fuel'
  seed: number
  events: HaulEvent[]
}

/** The ground line in world pixels. Smaller is higher. It starts flat and grows hillier. */
export function haulGround(x: number): number {
  const d = Math.max(0, x - 420)
  const grow = Math.min(1, d / 1800)
  const late = Math.min(1, d / 9000)
  const roll =
    Math.sin(d * 0.0042 + 0.6) * 55 * grow +
    Math.sin(d * 0.0091 + 1.7) * 26 * grow +
    Math.sin(d * 0.0017) * 80 * grow +
    Math.sin(d * 0.0143 + 0.3) * 14 * late +
    Math.sin(d * 0.0061 + 2.2) * 42 * late +
    Math.sin(d * 0.021 + 1.1) * 6 * late
  return 260 - roll - d * 0.02
}

export function haulSlope(x: number): number {
  return Math.atan2(haulGround(x + 4) - haulGround(x - 4), 8)
}

function groundNormal(x: number) {
  const slope = (haulGround(x + 1) - haulGround(x - 1)) / 2
  const len = Math.hypot(1, slope)
  return { nx: slope / len, ny: -1 / len, tx: 1 / len, ty: slope / len, len }
}

function local(car: HaulBody, lx: number, ly: number) {
  const c = Math.cos(car.a)
  const s = Math.sin(car.a)
  return { x: car.x + lx * c - ly * s, y: car.y + lx * s + ly * c }
}

export function freshHaul(seed = 1): Haul {
  const car: HaulBody = { x: START_X, y: 0, a: 0, vx: 0, vy: 0, w: 0 }
  car.y = haulGround(START_X) - WHEEL_R - REST - ANCHORS[0][1] + 2
  const wheels = ANCHORS.map(([ax, ay]) => {
    const p = local(car, ax, ay + REST)
    return { x: p.x, y: p.y, vx: 0, vy: 0, spin: 0, w: 0, contact: true }
  }) as [HaulWheel, HaulWheel]
  const state: Haul = {
    car,
    wheels,
    fuel: 100,
    coins: 0,
    bonus: 0,
    items: [],
    nextCoin: 420,
    nextFuel: 3200,
    fuelGap: 4200,
    far: START_X,
    air: 0,
    spun: 0,
    still: 0,
    stuck: 0,
    frame: 0,
    dead: false,
    reason: '',
    seed,
    events: [],
  }
  spawnItems(state)
  return state
}

export function haulMeters(state: Haul): number {
  return Math.max(0, Math.floor((state.far - START_X) / PX_PER_M))
}

export function haulScore(state: Haul): number {
  return haulMeters(state) + state.coins + state.bonus
}

function rand(state: Haul) {
  const next = nextRandom(state.seed)
  state.seed = next.seed
  return next.value
}

function spawnItems(state: Haul) {
  const horizon = state.car.x + 1400
  while (state.nextCoin < horizon) {
    const count = 4 + Math.floor(rand(state) * 4)
    for (let i = 0; i < count; i += 1) {
      const x = state.nextCoin + i * 24
      if (Math.abs(x - state.nextFuel) < 60) continue
      state.items.push({ kind: 'coin', x, y: haulGround(x) - 28, taken: false })
    }
    state.nextCoin += count * 24 + 600 + rand(state) * 700
  }
  while (state.nextFuel < horizon) {
    const x = state.nextFuel
    state.items.push({ kind: 'fuel', x, y: haulGround(x) - 26, taken: false })
    state.fuelGap *= 1.1
    state.nextFuel += state.fuelGap
  }
  state.items = state.items.filter((item) => item.x > state.car.x - 600)
}

function substep(state: Haul, gas: boolean, brake: boolean) {
  const car = state.car
  const cos = Math.cos(car.a)
  const sin = Math.sin(car.a)
  const airborne = !state.wheels[0].contact && !state.wheels[1].contact
  car.vy += G * DT

  state.wheels.forEach((wheel, i) => {
    wheel.vy += G * DT
    const [ax, ay] = ANCHORS[i]
    const rest = local(car, ax, ay + REST)
    const rx = rest.x - car.x
    const ry = rest.y - car.y
    const restVx = car.vx - car.w * ry
    const restVy = car.vy + car.w * rx
    const dx = wheel.x - rest.x
    const dy = wheel.y - rest.y
    // Chassis axes: along the body and "down" through the floor.
    const along = dx * cos + dy * sin
    const down = -dx * sin + dy * cos
    const rvx = wheel.vx - restVx
    const rvy = wheel.vy - restVy
    const rvAlong = rvx * cos + rvy * sin
    const rvDown = -rvx * sin + rvy * cos
    let fDown = -K_UP * down - C_UP * rvDown
    if (down < -TRAVEL) fDown += (-TRAVEL - down) * 4000
    if (down > TRAVEL) fDown -= (down - TRAVEL) * 4000
    const fAlong = -K_SIDE * along - C_SIDE * rvAlong
    const fx = fAlong * cos - fDown * sin
    const fy = fAlong * sin + fDown * cos
    wheel.vx += (fx / WHEEL_M) * DT
    wheel.vy += (fy / WHEEL_M) * DT
    car.vx -= (fx / MASS) * DT
    car.vy -= (fy / MASS) * DT
    car.w += ((rx * -fy - ry * -fx) / INERTIA) * DT

    const fuelled = state.fuel > 0
    if (gas && fuelled) {
      if (wheel.w < MAX_SPIN) {
        wheel.w += (TORQUE / WHEEL_I) * DT * (1 - Math.max(0, wheel.w) / MAX_SPIN)
        car.w -= ((TORQUE * 0.12) / INERTIA) * DT
      }
    } else if (brake) {
      if (wheel.w > 0.5) wheel.w = Math.max(0, wheel.w - (BRAKE / WHEEL_I) * DT)
      else if (fuelled && wheel.w > -REVERSE_SPIN) {
        wheel.w -= ((TORQUE * 0.6) / WHEEL_I) * DT
        car.w += ((TORQUE * 0.08) / INERTIA) * DT
      }
    } else wheel.w *= 0.9996
  })

  if (airborne) {
    const tilt = (gas && state.fuel > 0 ? -1 : 0) + (brake ? 1 : 0)
    car.w += ((tilt * AIR_TORQUE) / INERTIA) * DT
  }
  car.w *= 0.9995

  car.x += car.vx * DT
  car.y += car.vy * DT
  car.a += car.w * DT
  if (airborne) state.spun += car.w * DT

  for (const wheel of state.wheels) {
    wheel.x += wheel.vx * DT
    wheel.y += wheel.vy * DT
    wheel.spin += wheel.w * DT
    const g = groundNormal(wheel.x)
    const dist = (haulGround(wheel.x) - wheel.y) / g.len
    wheel.contact = dist < WHEEL_R + 0.5
    if (dist >= WHEEL_R) continue
    const pen = WHEEL_R - dist
    wheel.x += g.nx * pen
    wheel.y += g.ny * pen
    const vn = wheel.vx * g.nx + wheel.vy * g.ny
    let load = WHEEL_M * G * DT * 0.5
    if (vn < 0) {
      wheel.vx -= g.nx * vn * 1.05
      wheel.vy -= g.ny * vn * 1.05
      load += -vn * WHEEL_M * 1.05
    }
    const vt = wheel.vx * g.tx + wheel.vy * g.ty - wheel.w * WHEEL_R
    let j = -vt / (1 / WHEEL_M + (WHEEL_R * WHEEL_R) / WHEEL_I)
    const cap = GRIP * load
    if (Math.abs(j) > cap) j = Math.sign(j) * cap
    wheel.vx += (g.tx * j) / WHEEL_M
    wheel.vy += (g.ty * j) / WHEEL_M
    wheel.w -= (WHEEL_R * j) / WHEEL_I
  }

  const head = local(car, HEAD[0], HEAD[1])
  const hg = groundNormal(head.x)
  if ((haulGround(head.x) - head.y) / hg.len < HEAD_R) {
    state.dead = true
    state.reason = 'crash'
    return
  }
  for (const [lx, ly] of HULL) {
    const p = local(car, lx, ly)
    const g = groundNormal(p.x)
    const dist = (haulGround(p.x) - p.y) / g.len
    if (dist >= 1) continue
    const pen = 1 - dist
    car.x += g.nx * pen
    car.y += g.ny * pen
    const rx = p.x - car.x
    const ry = p.y - car.y
    const vpx = car.vx - car.w * ry
    const vpy = car.vy + car.w * rx
    const vn = vpx * g.nx + vpy * g.ny
    if (vn >= 0) continue
    const rn = rx * g.ny - ry * g.nx
    const jn = (-1.2 * vn) / (1 / MASS + (rn * rn) / INERTIA)
    car.vx += (g.nx * jn) / MASS
    car.vy += (g.ny * jn) / MASS
    car.w += (rn * jn) / INERTIA
    const vt = vpx * g.tx + vpy * g.ty
    const rt = rx * g.ty - ry * g.tx
    let jt = -vt / (1 / MASS + (rt * rt) / INERTIA)
    jt = Math.max(-0.5 * jn, Math.min(0.5 * jn, jt))
    car.vx += (g.tx * jt) / MASS
    car.vy += (g.ty * jt) / MASS
    car.w += (rt * jt) / INERTIA
  }
}

export type HaulInput = { gas: boolean; brake: boolean }

export function stepHaul(state: Haul, input: HaulInput): Haul {
  state.events = []
  if (state.dead) return state
  state.frame += 1
  const { gas, brake } = input
  const wasAir = !state.wheels[0].contact && !state.wheels[1].contact
  const fallSpeed = state.car.vy
  if (state.fuel > 0) {
    state.fuel = Math.max(0, state.fuel - (gas ? 0.068 : brake ? 0.04 : 0.022))
    if (state.fuel === 0) state.events.push({ type: 'empty' })
  }
  for (let i = 0; i < SUB && !state.dead; i += 1) substep(state, gas, brake)
  if (state.dead) {
    state.events.push({ type: 'crash' })
    return state
  }
  const car = state.car
  const air = !state.wheels[0].contact && !state.wheels[1].contact
  if (air) state.air += 1
  else {
    if (wasAir) {
      if (state.air > 50) {
        const seconds = Math.floor(state.air / 60) || 1
        const bonus = Math.max(5, Math.round(state.air / 12))
        state.bonus += bonus
        state.events.push({ type: 'air', seconds, bonus })
      }
      const flips = Math.floor(Math.abs(state.spun) / (Math.PI * 2) + 0.15)
      if (flips > 0) {
        const bonus = flips * 50
        state.bonus += bonus
        state.events.push({ type: 'flip', count: flips, bonus })
      }
      state.events.push({ type: 'land', force: Math.max(0, fallSpeed) })
    }
    state.air = 0
    state.spun = 0
  }
  // Keep the angle near zero so flips are counted from the air, not wound up.
  if (!air) car.a = Math.atan2(Math.sin(car.a), Math.cos(car.a))

  const before = haulMeters(state)
  state.stuck = car.x > state.far ? 0 : state.stuck + 1
  state.far = Math.max(state.far, car.x)
  const meters = haulMeters(state)
  if (Math.floor(meters / 100) > Math.floor(before / 100))
    state.events.push({ type: 'marker', meters: Math.floor(meters / 100) * 100 })

  for (const item of state.items) {
    if (item.taken) continue
    const near = (x: number, y: number) => Math.abs(item.x - x) < 26 && Math.abs(item.y - y) < 30
    if (near(car.x, car.y) || state.wheels.some((wheel) => near(wheel.x, wheel.y))) {
      item.taken = true
      if (item.kind === 'coin') {
        state.coins += 5
        state.events.push({ type: 'coin', x: item.x, y: item.y })
      } else {
        state.fuel = 100
        state.events.push({ type: 'fuel', x: item.x, y: item.y })
      }
    }
  }
  spawnItems(state)

  for (const wheel of state.wheels) {
    const slip = Math.abs(Math.hypot(wheel.vx, wheel.vy) - Math.abs(wheel.w * WHEEL_R))
    if (wheel.contact && slip > 120 && state.frame % 3 === 0)
      state.events.push({ type: 'skid', x: wheel.x, y: wheel.y + WHEEL_R })
  }

  const speed = Math.hypot(car.vx, car.vy)
  if (state.fuel <= 0 && speed < 8) state.still += 1
  else state.still = 0
  if (state.still > 100 || (state.fuel <= 0 && state.stuck > 300)) {
    state.dead = true
    state.reason = 'fuel'
  }
  return state
}
