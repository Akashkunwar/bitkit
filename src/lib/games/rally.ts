import { nextRandom } from './random'

/**
 * A Bike Rally style motorbike race on a pseudo-3D road. The track is a list
 * of fixed-length segments with a curve and a height, so the renderer can
 * project it and the rules can ask where a rider is. Everything steps once
 * per 60 Hz frame and advances the state in place.
 */

export const SEG = 200
/** Half the road width in world units: x = ±1 is the road edge. */
export const ROAD_W = 1400
export const CAM_H = 1000
/** How far the camera sits behind the player's bike. */
export const CAM_BACK = 1600
export const MAX_SPEED = SEG
export const RIDERS = 8
export const COUNTDOWN = 180

export type Sprite = { kind: 'tree' | 'pine' | 'rock' | 'sign' | 'post' | 'barn' | 'flag'; x: number; flip?: boolean }
export type Segment = { index: number; curve: number; y1: number; y2: number; sprites: Sprite[]; band: number }

export type Rider = {
  id: number
  name: string
  color: string
  z: number
  x: number
  speed: number
  top: number
  hp: number
  /** Frames left lying on the road after a knockout. */
  down: number
  cool: number
  /** Frames left in a punch, signed by side. */
  swing: number
  lane: number
}

export type RallyInput = { left: boolean; right: boolean; accel: boolean; brake: boolean; attack: boolean }

export type RallyEvent =
  | { type: 'count'; n: number }
  | { type: 'go' }
  | { type: 'hit'; id: number; ko: boolean }
  | { type: 'miss' }
  | { type: 'hurt'; id: number }
  | { type: 'bump' }
  | { type: 'crash' }
  | { type: 'pass'; id: number }
  | { type: 'finish'; place: number }

export type Rally = {
  z: number
  x: number
  speed: number
  hp: number
  down: number
  cool: number
  swing: number
  steer: number
  rivals: Rider[]
  kos: number
  place: number
  count: number
  time: number
  finished: boolean
  /** Frames since the last bump, so bumps do not chain into noise. */
  bumped: number
  aggression: number
  pace: number
  seed: number
  events: RallyEvent[]
}

type Section = [enter: number, hold: number, leave: number, curve: number, hill: number]

/** Hand-laid sections: [ease in, hold, ease out, curve, height change in segments]. */
const SECTIONS: Section[] = [
  [0, 60, 0, 0, 0],
  [20, 40, 20, 2, 0],
  [25, 50, 25, 0, 20],
  [25, 60, 25, -3, -20],
  [20, 50, 20, 0, 0],
  [20, 30, 20, 4, 30],
  [20, 30, 20, -4, -10],
  [30, 80, 30, 0, -20],
  [25, 40, 25, -2, 40],
  [20, 40, 20, 5, -40],
  [10, 40, 10, 0, 10],
  [20, 30, 20, -3, -10],
  [20, 30, 20, 3, 0],
  [20, 30, 20, -3, 0],
  [30, 90, 30, 0, 50],
  [30, 60, 30, 2, -50],
  [20, 60, 20, -5, 0],
  [25, 40, 25, 0, 30],
  [25, 40, 25, 0, -30],
  [20, 50, 20, 4, 20],
  [20, 40, 20, -2, -20],
  [30, 70, 30, 0, 0],
  [20, 40, 20, 6, 10],
  [20, 40, 20, -6, -10],
  [25, 60, 25, 1, 40],
  [25, 60, 25, -1, -40],
  [20, 30, 20, 3, 0],
  [20, 30, 20, -4, 20],
  [20, 40, 20, 2, -20],
  [30, 120, 30, 0, 0],
]

const TAIL = 260

function ease(a: number, b: number, t: number) {
  return a + (b - a) * (-Math.cos(t * Math.PI) / 2 + 0.5)
}

function buildTrack(): { track: Segment[]; finish: number } {
  const track: Segment[] = []
  let lastY = 0
  const add = (curve: number, y: number) => {
    const index = track.length
    track.push({ index, curve, y1: lastY, y2: y, sprites: [], band: Math.floor(index / 3) % 2 })
    lastY = y
  }
  for (const section of SECTIONS) {
    const [enter, hold, leave] = section.slice(0, 3).map((n) => Math.round(n * 1.4))
    const [, , , curve, hill] = section
    const start = lastY
    const end = start + hill * SEG
    const total = enter + hold + leave
    for (let n = 0; n < enter; n += 1) add(ease(0, curve, n / enter), ease(start, end, n / total))
    for (let n = 0; n < hold; n += 1) add(curve, ease(start, end, (enter + n) / total))
    for (let n = 0; n < leave; n += 1) add(ease(curve, 0, n / leave), ease(start, end, (enter + hold + n) / total))
  }
  const finish = track.length - 20
  for (let n = 0; n < TAIL; n += 1) add(0, lastY)

  let seed = 77
  const roll = () => {
    const next = nextRandom(seed)
    seed = next.seed
    return next.value
  }
  for (const seg of track) {
    const i = seg.index
    if (i < 8) continue
    if (Math.abs(seg.curve) > 2.5 && i % 12 === 0) {
      seg.sprites.push({ kind: 'sign', x: seg.curve > 0 ? -1.35 : 1.35, flip: seg.curve < 0 })
    }
    if (i % 4 === 0) {
      const side = roll() < 0.5 ? -1 : 1
      const r = roll()
      const kind: Sprite['kind'] = r < 0.42 ? 'pine' : r < 0.78 ? 'tree' : r < 0.94 ? 'rock' : 'barn'
      const off = kind === 'barn' ? 3.4 + roll() * 1.5 : 1.45 + roll() * 2.4
      seg.sprites.push({ kind, x: side * off, flip: roll() < 0.5 })
    }
    if (i % 20 === 0) {
      seg.sprites.push({ kind: 'post', x: -1.18 })
      seg.sprites.push({ kind: 'post', x: 1.18 })
    }
  }
  for (let n = finish - 2; n <= finish + 2; n += 2) {
    track[n].sprites.push({ kind: 'flag', x: -1.3 }, { kind: 'flag', x: 1.3, flip: true })
  }
  return { track, finish }
}

const built = buildTrack()
export const RALLY_TRACK: Segment[] = built.track
/** The finish line, in world z. */
export const RALLY_FINISH = built.finish * SEG
export const RALLY_START = 12 * SEG

export function segmentAt(z: number): Segment {
  const index = Math.max(0, Math.min(RALLY_TRACK.length - 1, Math.floor(z / SEG)))
  return RALLY_TRACK[index]
}

export function curveAt(z: number): number {
  return segmentAt(z).curve
}

export function heightAt(z: number): number {
  const seg = segmentAt(z)
  const t = (z % SEG) / SEG
  return seg.y1 + (seg.y2 - seg.y1) * t
}

const NAMES = ['Viper', 'Slick', 'Duke', 'Natasha', 'Biff', 'Rocco', 'Sid', 'Lola', 'Axel', 'Moxie']
const COLORS = ['#ff6b5b', '#60a5fa', '#ffd54a', '#b794f6', '#2dd4bf', '#ff9f43', '#f472b6', '#67e8f9']

export type RallyLevel = 'easy' | 'normal' | 'hard'
const SPREAD = [1, 0.99, 0.98, 0.965, 0.945, 0.92, 0.89]
/** Riders this far ahead ease off a little, so the leaders stay within reach. */
const BAND_AHEAD = 6000
const LEVELS: Record<RallyLevel, { pace: number; aggression: number }> = {
  easy: { pace: 0.9, aggression: 0.006 },
  normal: { pace: 0.985, aggression: 0.012 },
  hard: { pace: 0.99, aggression: 0.022 },
}

export function freshRally(level: RallyLevel = 'normal', seed = 3): Rally {
  const { pace, aggression } = LEVELS[level]
  const rivals: Rider[] = []
  let s = seed
  for (let i = 0; i < RIDERS - 1; i += 1) {
    const r = nextRandom(s)
    s = r.seed
    const row = Math.floor(i / 2) + 1
    const x = i % 2 === 0 ? -0.45 : 0.45
    rivals.push({
      id: i + 1,
      name: NAMES[(i + seed) % NAMES.length],
      color: COLORS[i % COLORS.length],
      z: RALLY_START + row * SEG * 3,
      x,
      speed: 0,
      // A spread of riders: a couple of quick ones, a middle, and some stragglers.
      top: MAX_SPEED * pace * (SPREAD[(i + seed) % SPREAD.length] + (r.value - 0.5) * 0.006),
      hp: 100,
      down: 0,
      cool: 60,
      swing: 0,
      lane: x,
    })
  }
  return {
    z: RALLY_START,
    x: 0,
    speed: 0,
    hp: 100,
    down: 0,
    cool: 0,
    swing: 0,
    steer: 0,
    rivals,
    kos: 0,
    place: RIDERS,
    count: COUNTDOWN,
    time: 0,
    finished: false,
    bumped: 0,
    aggression,
    pace,
    seed: s,
    events: [],
  }
}

/** Places run from 1; ties go to the player. */
export function placeOf(state: Rally): number {
  return 1 + state.rivals.filter((rider) => rider.z > state.z).length
}

/** Points for a finish: the place, plus a bonus for every knockout. */
export function rallyScore(state: Rally): number {
  const table = [0, 5000, 3500, 2500, 1800, 1200, 800, 500, 300]
  return (state.finished ? (table[state.place] ?? 0) : 0) + state.kos * 300
}

function rand(state: Rally) {
  const next = nextRandom(state.seed)
  state.seed = next.seed
  return next.value
}

const ATTACK_RANGE = 300
const ATTACK_SIDE = 0.62
/** Nobody throws a punch in the first seconds, while the pack is bunched up. */
const GRACE = 300

function stepRival(state: Rally, rider: Rider) {
  if (rider.swing) rider.swing -= Math.sign(rider.swing)
  if (rider.cool > 0) rider.cool -= 1
  if (rider.down > 0) {
    rider.down -= 1
    rider.speed *= 0.93
    rider.x += (Math.sign(rider.x || 1) * 1.5 - rider.x) * 0.03
    if (rider.down === 0) {
      rider.hp = 70
      rider.lane = Math.sign(rider.x) * 0.6
    }
    rider.z += rider.speed
    return
  }
  const gap = rider.z - state.z
  let target = rider.top
  // Rubber band: the pack never drifts out of reach, nor runs away.
  if (gap > BAND_AHEAD) target *= 0.95
  else if (gap < -3000) target *= 1.06
  const curve = Math.abs(curveAt(rider.z + SEG * 4))
  if (curve > 3) target *= 1 - (curve - 3) * 0.025
  if (state.count > 0) target = 0
  rider.speed += Math.max(-MAX_SPEED / 120, Math.min(MAX_SPEED / 330, target - rider.speed))

  // Look ahead for anyone to steer around.
  let lane = rider.lane
  const others = [{ z: state.z, x: state.x }, ...state.rivals.filter((other) => other !== rider)]
  for (const other of others) {
    const ahead = other.z - rider.z
    if (ahead > 0 && ahead < 700 && Math.abs(other.x - rider.x) < 0.35 && rider.speed > MAX_SPEED * 0.4) {
      lane = other.x > rider.x ? other.x - 0.55 : other.x + 0.55
      if (Math.abs(lane) > 0.85) lane = other.x > 0 ? other.x - 0.55 : other.x + 0.55
      break
    }
  }
  // Riders alongside the player close in to fight.
  const beside = Math.abs(gap) < ATTACK_RANGE * 2 && state.down === 0 && state.time > GRACE
  if (beside && rand(state) < state.aggression * 6) lane = state.x + (rider.x > state.x ? 0.4 : -0.4)
  rider.lane = Math.max(-0.85, Math.min(0.85, lane))
  rider.x += Math.max(-0.014, Math.min(0.014, rider.lane - rider.x))
  rider.x -= curveAt(rider.z) * (rider.speed / MAX_SPEED) * 0.0012

  if (
    beside &&
    rider.cool === 0 &&
    Math.abs(gap) < ATTACK_RANGE &&
    Math.abs(rider.x - state.x) < ATTACK_SIDE &&
    rand(state) < state.aggression
  ) {
    const side = Math.sign(state.x - rider.x) || 1
    rider.swing = 14 * side
    rider.cool = 120 + Math.floor(rand(state) * 120)
    state.hp = Math.max(0, state.hp - 10)
    state.x += side * 0.12
    state.speed *= 0.9
    state.events.push({ type: 'hurt', id: rider.id })
    if (state.hp <= 0) crash(state)
  }
  rider.z += rider.speed
}

function crash(state: Rally) {
  if (state.down) return
  state.down = 110
  state.events.push({ type: 'crash' })
}

export function stepRally(state: Rally, input: RallyInput): Rally {
  state.events = []
  if (state.finished) {
    state.speed *= 0.97
    state.z += state.speed
    for (const rider of state.rivals) stepRival(state, rider)
    return state
  }
  if (state.count > 0) {
    if (state.count % 60 === 0) state.events.push({ type: 'count', n: state.count / 60 })
    state.count -= 1
    if (state.count === 0) state.events.push({ type: 'go' })
    for (const rider of state.rivals) stepRival(state, rider)
    return state
  }
  state.time += 1
  if (state.bumped > 0) state.bumped -= 1
  if (state.cool > 0) state.cool -= 1
  if (state.swing) state.swing -= Math.sign(state.swing)
  const pct = state.speed / MAX_SPEED

  if (state.down > 0) {
    state.down -= 1
    state.speed *= 0.92
    if (state.down === 0) {
      state.hp = 100
      if (Math.abs(state.x) > 1) state.x = Math.sign(state.x) * 0.8
    }
  } else {
    if (input.accel) state.speed += MAX_SPEED / 330
    else if (input.brake) state.speed -= MAX_SPEED / 70
    else state.speed -= MAX_SPEED / 600
    const turn = (1 / 60) * (0.7 + 1.6 * pct)
    const steer = (input.right ? 1 : 0) - (input.left ? 1 : 0)
    state.steer += (steer - state.steer) * 0.2
    state.x += turn * steer
    // A bend throws the bike outward, harder the faster it goes.
    state.x -= (1 / 60) * 2 * pct * pct * curveAt(state.z) * 0.32
    if (Math.abs(state.x) > 1 && state.speed > MAX_SPEED / 4) state.speed -= MAX_SPEED / 110
    state.speed = Math.max(0, Math.min(MAX_SPEED, state.speed))

    if (input.attack && state.cool === 0) attack(state)
  }
  state.x = Math.max(-2.4, Math.min(2.4, state.x))

  const before = state.z
  state.z += state.speed

  // Roadside objects stop a bike dead.
  if (Math.abs(state.x) > 1 && state.down === 0) {
    const seg = segmentAt(state.z)
    for (const sprite of seg.sprites) {
      const half = SPRITE_HALF[sprite.kind]
      if (half && Math.abs(state.x - sprite.x) < half + 0.12) {
        if (state.speed > MAX_SPEED * 0.3) {
          state.hp = Math.max(0, state.hp - 25)
          crash(state)
          state.speed = 0
        } else {
          state.events.push({ type: 'bump' })
          state.speed *= 0.3
          state.x -= Math.sign(state.x) * 0.12
        }
        state.z = before
        break
      }
    }
  }

  for (const rider of state.rivals) {
    const wasAhead = rider.z > before
    stepRival(state, rider)
    // Bikes are solid: a rider directly ahead holds you up.
    const gap = rider.z - state.z
    if (rider.down === 0 && state.down === 0 && Math.abs(gap) < 160 && Math.abs(rider.x - state.x) < 0.24) {
      if (gap > 0) {
        state.z = rider.z - 160
        state.speed = Math.min(state.speed, rider.speed * 0.85)
      } else {
        rider.speed = Math.min(rider.speed, state.speed * 0.92)
      }
      const push = Math.sign(state.x - rider.x) || 1
      state.x += push * 0.05
      rider.x -= push * 0.05
      if (!state.bumped) {
        state.events.push({ type: 'bump' })
        state.bumped = 20
      }
    }
    if (wasAhead && rider.z <= state.z) state.events.push({ type: 'pass', id: rider.id })
  }
  state.place = placeOf(state)

  if (state.z >= RALLY_FINISH) {
    state.finished = true
    state.events.push({ type: 'finish', place: state.place })
  }
  return state
}

/** Half-widths of the roadside objects a bike can run into, in road units. */
export const SPRITE_HALF: Record<Sprite['kind'], number> = {
  tree: 0.32,
  pine: 0.24,
  rock: 0.2,
  sign: 0.18,
  post: 0,
  barn: 0.9,
  flag: 0,
}

function attack(state: Rally) {
  state.cool = 26
  let target: Rider | null = null
  let best = Infinity
  for (const rider of state.rivals) {
    if (rider.down) continue
    const dz = Math.abs(rider.z - state.z)
    const dx = Math.abs(rider.x - state.x)
    if (dz < ATTACK_RANGE && dx < ATTACK_SIDE && dz + dx * 400 < best) {
      best = dz + dx * 400
      target = rider
    }
  }
  const side = target ? Math.sign(target.x - state.x) || 1 : state.steer >= 0 ? 1 : -1
  state.swing = 16 * side
  if (!target) {
    state.events.push({ type: 'miss' })
    return
  }
  target.hp -= 34
  target.x += side * 0.18
  target.speed *= 0.9
  target.cool = Math.max(target.cool, 30)
  const ko = target.hp <= 0
  if (ko) {
    target.down = 150
    target.hp = 0
    state.kos += 1
  }
  state.events.push({ type: 'hit', id: target.id, ko })
}
