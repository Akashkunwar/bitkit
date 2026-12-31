import { nextRandom } from './random'

export const MOLE_HOLES = 9
export const MOLE_SECONDS = 60
const FPS = 60
const RISE = 9
const SINK = 9
const DAZED = 26

export type MoleKind = 'mole' | 'gold' | 'bomb'
/** `t` counts frames since the mole started rising; `hit` frames since it was whacked (-1 if not). */
export type Hole = { kind: MoleKind | null; t: number; stay: number; hit: number }
export type MoleLevel = 'easy' | 'normal' | 'hard'
export type MoleEvent =
  | { type: 'whack'; hole: number; kind: MoleKind; points: number }
  | { type: 'whiff'; hole: number }
  | { type: 'escape'; hole: number }
  | { type: 'pop'; hole: number; kind: MoleKind }
  | { type: 'end' }

export type Mole = {
  holes: Hole[]
  score: number
  combo: number
  bestCombo: number
  hits: number
  misses: number
  /** Frames left in the round. */
  time: number
  total: number
  next: number
  level: MoleLevel
  seed: number
  dead: boolean
  events: MoleEvent[]
}

const STAY: Record<MoleLevel, number> = { easy: 72, normal: 54, hard: 40 }
const GAP: Record<MoleLevel, number> = { easy: 46, normal: 36, hard: 28 }

export function freshMole(level: MoleLevel = 'normal', seed = 5): Mole {
  return {
    holes: Array.from({ length: MOLE_HOLES }, () => ({ kind: null, t: 0, stay: 0, hit: -1 })),
    score: 0,
    combo: 0,
    bestCombo: 0,
    hits: 0,
    misses: 0,
    time: MOLE_SECONDS * FPS,
    total: MOLE_SECONDS * FPS,
    next: 30,
    level,
    seed,
    dead: false,
    events: [],
  }
}

/** How far out of its hole a mole is, 0 to 1. */
export function moleHeight(hole: Hole): number {
  if (!hole.kind) return 0
  if (hole.hit >= 0) return Math.max(0, 1 - Math.max(0, hole.hit - DAZED * 0.6) / (DAZED * 0.4))
  if (hole.t < RISE) return hole.t / RISE
  if (hole.t < RISE + hole.stay) return 1
  return Math.max(0, 1 - (hole.t - RISE - hole.stay) / SINK)
}

export function canWhack(hole: Hole): boolean {
  return !!hole.kind && hole.hit < 0 && moleHeight(hole) > 0.3
}

export function multiplier(combo: number) {
  return Math.min(4, 1 + Math.floor(combo / 5))
}

export function stepMole(state: Mole): Mole {
  if (state.dead) return state
  const events: MoleEvent[] = []
  let { seed, next, combo, misses } = state
  const rand = () => {
    const r = nextRandom(seed)
    seed = r.seed
    return r.value
  }
  const holes = state.holes.map((hole, index) => {
    if (!hole.kind) return hole
    if (hole.hit >= 0) {
      return hole.hit + 1 >= DAZED ? { kind: null, t: 0, stay: 0, hit: -1 } : { ...hole, hit: hole.hit + 1 }
    }
    const t = hole.t + 1
    if (t >= RISE + hole.stay + SINK) {
      if (hole.kind !== 'bomb') {
        combo = 0
        misses += 1
        events.push({ type: 'escape', hole: index })
      }
      return { kind: null, t: 0, stay: 0, hit: -1 }
    }
    return { ...hole, t }
  })

  const time = state.time - 1
  const progress = 1 - time / state.total
  next -= 1
  const up = holes.filter((hole) => hole.kind).length
  const limit = 1 + Math.floor(progress * 3)
  if (next <= 0 && up < limit) {
    const free = holes.flatMap((hole, index) => (hole.kind ? [] : [index]))
    if (free.length) {
      const index = free[Math.floor(rand() * free.length)]
      const r = rand()
      const kind: MoleKind = r < 0.1 + progress * 0.1 ? 'bomb' : r > 0.93 ? 'gold' : 'mole'
      const stay = Math.round(STAY[state.level] * (1 - progress * 0.4) * (kind === 'gold' ? 0.6 : 1))
      holes[index] = { kind, t: 0, stay, hit: -1 }
      events.push({ type: 'pop', hole: index, kind })
    }
    next = Math.round(GAP[state.level] * (1 - progress * 0.45) * (0.6 + rand() * 0.8))
  }
  const dead = time <= 0
  if (dead) events.push({ type: 'end' })
  return { ...state, holes, time: Math.max(0, time), next, seed, combo, misses, dead, events }
}

export function whack(state: Mole, index: number): Mole {
  if (state.dead) return state
  const hole = state.holes[index]
  if (!hole || !canWhack(hole) || !hole.kind) {
    return { ...state, combo: 0, events: [...state.events, { type: 'whiff', hole: index }] }
  }
  const holes = state.holes.slice()
  holes[index] = { ...hole, hit: 0 }
  if (hole.kind === 'bomb') {
    return {
      ...state,
      holes,
      combo: 0,
      time: Math.max(0, state.time - 5 * FPS),
      events: [...state.events, { type: 'whack', hole: index, kind: 'bomb', points: 0 }],
    }
  }
  const combo = state.combo + 1
  const points = (hole.kind === 'gold' ? 50 : 10) * multiplier(combo)
  return {
    ...state,
    holes,
    combo,
    bestCombo: Math.max(state.bestCombo, combo),
    hits: state.hits + 1,
    score: state.score + points,
    time: hole.kind === 'gold' ? Math.min(state.total, state.time + 2 * FPS) : state.time,
    events: [...state.events, { type: 'whack', hole: index, kind: hole.kind, points }],
  }
}
