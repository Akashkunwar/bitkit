import { nextRandom } from './random'

export const HOP_COLS = 13
export const HOP_CELL = 36
/** Rows: 0 homes, 1–5 river, 6 median, 7–11 road, 12 start. */
export const HOP_ROWS = 13
export const HOP_W = HOP_COLS * HOP_CELL
export const HOP_START = 12
export const HOP_MEDIAN = 6
/** Centres of the five home bays. */
export const HOP_BAYS = [0.1, 0.3, 0.5, 0.7, 0.9].map((f) => Math.round(HOP_W * f))
export const HOP_LIVES = 4
const HOP_FRAMES = 8
const DYING = 50
/** Seconds each frog has to get home. */
export const HOP_SECONDS = 35
/** Hidden run-off beyond the right edge, so items wrap smoothly. */
const MARGIN = HOP_CELL * 4
const LOOP = HOP_W + MARGIN

export type LaneKind = 'car' | 'racer' | 'truck' | 'dozer' | 'log' | 'turtle'
export type Lane = {
  row: number
  kind: LaneKind
  speed: number
  len: number
  count: number
  offset: number
  dive: boolean
}
export type HopDir = 'up' | 'down' | 'left' | 'right'
export type Frog = { x: number; row: number; fromX: number; fromRow: number; hop: number; face: HopDir }
export type HopEvent =
  | { type: 'hop' }
  | { type: 'forward'; points: number }
  | { type: 'squash'; x: number; row: number }
  | { type: 'splash'; x: number; row: number }
  | { type: 'home'; bay: number; points: number; fly: boolean }
  | { type: 'level'; level: number }
  | { type: 'timeout' }

export type Hopper = {
  frog: Frog
  lanes: Lane[]
  homes: boolean[]
  fly: number
  flyTimer: number
  score: number
  lives: number
  level: number
  /** Frames left for this frog. */
  time: number
  /** Furthest row reached by this frog, for the forward-step bonus. */
  reach: number
  dying: number
  cause: string
  dead: boolean
  queued: { dc: number; dr: number } | null
  tick: number
  seed: number
  events: HopEvent[]
}

const LANES: Array<Omit<Lane, 'offset'>> = [
  { row: 1, kind: 'log', speed: 0.9, len: 3, count: 3, dive: false },
  { row: 2, kind: 'turtle', speed: -1.1, len: 2, count: 4, dive: true },
  { row: 3, kind: 'log', speed: 1.5, len: 5, count: 2, dive: false },
  { row: 4, kind: 'log', speed: 0.7, len: 2, count: 4, dive: false },
  { row: 5, kind: 'turtle', speed: -0.9, len: 3, count: 3, dive: true },
  { row: 7, kind: 'truck', speed: -0.8, len: 2, count: 3, dive: false },
  { row: 8, kind: 'racer', speed: 2.4, len: 1, count: 2, dive: false },
  { row: 9, kind: 'car', speed: -1.2, len: 1, count: 4, dive: false },
  { row: 10, kind: 'dozer', speed: 0.8, len: 1, count: 3, dive: false },
  { row: 11, kind: 'car', speed: -1.0, len: 1, count: 3, dive: false },
]

function startFrog(): Frog {
  const x = Math.floor(HOP_COLS / 2) * HOP_CELL + HOP_CELL / 2
  return { x, row: HOP_START, fromX: x, fromRow: HOP_START, hop: 0, face: 'up' }
}

export function freshHopper(level = 1, seed = 1): Hopper {
  const pace = 1 + (level - 1) * 0.18
  const lanes = LANES.map((lane, i) => ({
    ...lane,
    speed: lane.speed * pace,
    count:
      lane.kind === 'car' || lane.kind === 'dozer' ? lane.count + Math.min(2, Math.floor((level - 1) / 2)) : lane.count,
    offset: (i * 97) % LOOP,
  }))
  return {
    frog: startFrog(),
    lanes,
    homes: [false, false, false, false, false],
    fly: -1,
    flyTimer: 240,
    score: 0,
    lives: HOP_LIVES,
    level,
    time: HOP_SECONDS * 60,
    reach: HOP_START,
    dying: 0,
    cause: '',
    dead: false,
    queued: null,
    tick: 0,
    seed,
    events: [],
  }
}

/** Left edge of item `i` in a lane, in screen pixels. */
export function itemX(lane: Lane, i: number): number {
  const p = ((((i * LOOP) / lane.count + lane.offset) % LOOP) + LOOP) % LOOP
  return p - MARGIN
}

/** 0 floating, 1 sinking (still safe), 2 under water. Only every other turtle group dives. */
export function turtleDepth(lane: Lane, i: number, tick: number): 0 | 1 | 2 {
  if (!lane.dive || i % 2 === 1) return 0
  const t = (tick + i * 70 + lane.row * 50) % 300
  if (t < 190) return 0
  if (t < 220) return 1
  if (t < 270) return 2
  return 1
}

export function frogRow(frog: Frog): number {
  return frog.hop > HOP_FRAMES / 2 ? frog.fromRow : frog.row
}

export function frogPos(frog: Frog) {
  const t = 1 - frog.hop / HOP_FRAMES
  return {
    x: frog.fromX + (frog.x - frog.fromX) * t,
    y: (frog.fromRow + (frog.row - frog.fromRow) * t) * HOP_CELL + HOP_CELL / 2,
    lift: Math.sin(t * Math.PI),
  }
}

function die(state: Hopper, cause: string, event: HopEvent): Hopper {
  return {
    ...state,
    dying: DYING,
    cause,
    lives: state.lives - 1,
    queued: null,
    events: [...state.events, event],
  }
}

export function stepHopper(state: Hopper, hop: { dc: number; dr: number } | null): Hopper {
  if (state.dead) return state
  const tick = state.tick + 1
  const lanes = state.lanes.map((lane) => ({ ...lane, offset: lane.offset + lane.speed }))
  let next: Hopper = { ...state, lanes, tick, events: [] }

  if (next.dying > 0) {
    next.dying -= 1
    if (next.dying === 0) {
      if (next.lives <= 0) return { ...next, dead: true }
      next = { ...next, frog: startFrog(), time: HOP_SECONDS * 60, reach: HOP_START, cause: '' }
    }
    return next
  }

  // The fly visits empty bays now and then.
  let { fly, flyTimer, seed } = next
  flyTimer -= 1
  if (flyTimer <= 0) {
    const r = nextRandom(seed)
    seed = r.seed
    const empty = next.homes.flatMap((home, i) => (home ? [] : [i]))
    fly = fly >= 0 || !empty.length ? -1 : empty[Math.floor(r.value * empty.length)]
    flyTimer = fly >= 0 ? 300 : 360
  }
  next = { ...next, fly, flyTimer, seed }

  const frog = { ...next.frog }
  const want = hop ?? next.queued
  next.queued = null
  if (want && frog.hop > 2) next.queued = want
  else if (want && frog.hop <= 2) {
    const row = Math.max(0, Math.min(HOP_START, frog.row + want.dr))
    const x = Math.max(HOP_CELL / 2, Math.min(HOP_W - HOP_CELL / 2, frog.x + want.dc * HOP_CELL))
    if (row !== frog.row || x !== frog.x) {
      frog.fromX = frogPos(frog).x
      frog.fromRow = frog.row
      frog.x = x
      frog.row = row
      frog.hop = HOP_FRAMES
      next.events.push({ type: 'hop' })
    }
    frog.face = want.dr < 0 ? 'up' : want.dr > 0 ? 'down' : want.dc < 0 ? 'left' : 'right'
  }
  if (frog.hop > 0) frog.hop -= 1
  next.frog = frog

  if (frog.hop === 0 && frog.row < next.reach && frog.row > 0) {
    next.reach = frog.row
    next.score += 10
    next.events.push({ type: 'forward', points: 10 })
  }

  next.time -= 1
  if (next.time <= 0) return die(next, 'Out of time', { type: 'timeout' })

  const row = frogRow(frog)
  const pos = frogPos(frog)
  const lane = lanes.find((l) => l.row === row)
  if (lane && row >= 7) {
    for (let i = 0; i < lane.count; i += 1) {
      const left = itemX(lane, i)
      if (pos.x + 11 > left + 3 && pos.x - 11 < left + lane.len * HOP_CELL - 3)
        return die(next, 'Hit by traffic', { type: 'squash', x: pos.x, row })
    }
  }
  if (frog.hop > 0) return next

  if (row >= 1 && row <= 5) {
    let carried = false
    for (let i = 0; lane && i < lane.count; i += 1) {
      const left = itemX(lane, i)
      const onIt = frog.x > left + 4 && frog.x < left + lane.len * HOP_CELL - 4
      if (onIt && (lane.kind !== 'turtle' || turtleDepth(lane, i, tick) < 2)) carried = true
    }
    if (!carried || !lane) return die(next, 'Fell in the river', { type: 'splash', x: frog.x, row })
    frog.x += lane.speed
    frog.fromX = frog.x
    if (frog.x < 6 || frog.x > HOP_W - 6) return die(next, 'Swept away', { type: 'splash', x: frog.x, row })
  }

  if (frog.row === 0) {
    const bay = HOP_BAYS.findIndex((cx) => Math.abs(frog.x - cx) < 18)
    if (bay < 0 || next.homes[bay])
      return die(next, bay < 0 ? 'Missed the bay' : 'That bay is taken', { type: 'splash', x: frog.x, row: 0 })
    const homes = next.homes.slice()
    homes[bay] = true
    const bonus = next.fly === bay
    const points = 50 + Math.floor(next.time / 60) * 10 + (bonus ? 200 : 0)
    next.score += points
    next.events.push({ type: 'home', bay, points, fly: bonus })
    next = { ...next, homes, fly: bonus ? -1 : next.fly, frog: startFrog(), time: HOP_SECONDS * 60, reach: HOP_START }
    if (homes.every(Boolean)) {
      const level = next.level + 1
      const fresh = freshHopper(level, next.seed)
      next = {
        ...fresh,
        score: next.score + 1000,
        lives: next.lives,
        tick,
        events: [...next.events, { type: 'level', level }],
      }
    }
  }
  return next
}
