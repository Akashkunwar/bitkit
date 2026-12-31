import { nextRandom } from './random'

export const CATCH_W = 420
export const CATCH_H = 560
/** Height of the basket rim. Items crossing it over the basket are caught. */
export const CATCH_RIM = CATCH_H - 62
export const CATCH_BASKET = 78
export const CATCH_WIDE = 124
export const CATCH_MAX_LIVES = 5
const WIDE_FRAMES = 60 * 8

export type ItemKind = 'apple' | 'pear' | 'cherry' | 'star' | 'heart' | 'wide' | 'bomb'
export type CatchItem = { x: number; y: number; vy: number; kind: ItemKind; spin: number }
export type CatchEvent =
  | { type: 'catch'; x: number; y: number; kind: ItemKind; points: number }
  | { type: 'miss'; x: number; kind: ItemKind }
  | { type: 'bomb'; x: number; y: number }
  | { type: 'level'; level: number }

export type CatchGame = {
  x: number
  vx: number
  items: CatchItem[]
  score: number
  caught: number
  lives: number
  combo: number
  bestCombo: number
  wide: number
  level: number
  dead: boolean
  tick: number
  /** Frames until the next item. */
  next: number
  seed: number
  events: CatchEvent[]
}

export const POINTS: Record<ItemKind, number> = {
  apple: 10,
  pear: 10,
  cherry: 20,
  star: 50,
  heart: 0,
  wide: 0,
  bomb: 0,
}
/** Missing one of these costs a life. */
export const FRUIT: ItemKind[] = ['apple', 'pear', 'cherry']

export function freshCatch(seed = 11): CatchGame {
  return {
    x: CATCH_W / 2,
    vx: 0,
    items: [],
    score: 0,
    caught: 0,
    lives: 3,
    combo: 0,
    bestCombo: 0,
    wide: 0,
    level: 1,
    dead: false,
    tick: 0,
    next: 40,
    seed,
    events: [],
  }
}

export function basketWidth(state: CatchGame) {
  return state.wide > 0 ? CATCH_WIDE : CATCH_BASKET
}

export function multiplier(combo: number) {
  return Math.min(5, 1 + Math.floor(combo / 5))
}

/** Picks the next item from the level's mix. */
function pick(level: number, lives: number, r: number): ItemKind {
  const bomb = Math.min(0.3, 0.1 + level * 0.025)
  if (r < bomb) return 'bomb'
  if (r < bomb + 0.04) return 'star'
  if (r < bomb + 0.065) return lives < CATCH_MAX_LIVES ? 'heart' : 'cherry'
  if (r < bomb + 0.09) return 'wide'
  if (r < bomb + 0.24) return 'cherry'
  return r < bomb + 0.6 ? 'apple' : 'pear'
}

export type CatchInput = { dir: -1 | 0 | 1; target?: number | null }

export function stepCatch(state: CatchGame, input: CatchInput | -1 | 0 | 1): CatchGame {
  if (state.dead) return state
  const inp: CatchInput = typeof input === 'number' ? { dir: input } : input
  const events: CatchEvent[] = []
  const tick = state.tick + 1
  const width = basketWidth(state)
  let { x, vx, seed, next, score, caught, lives, combo, bestCombo, level } = state
  const half = width / 2

  if (inp.target !== undefined && inp.target !== null) {
    const target = Math.max(half, Math.min(CATCH_W - half, inp.target))
    const nx = x + (target - x) * 0.4
    vx = nx - x
    x = nx
  } else {
    vx = inp.dir ? Math.max(-9, Math.min(9, vx + inp.dir * 1.3)) : vx * 0.72
    x += vx
  }
  if (x < half) {
    x = half
    vx = 0
  } else if (x > CATCH_W - half) {
    x = CATCH_W - half
    vx = 0
  }

  const rand = () => {
    const r = nextRandom(seed)
    seed = r.seed
    return r.value
  }

  const items: CatchItem[] = state.items.map((item) => ({ ...item }))
  next -= 1
  if (next <= 0) {
    const kind = pick(level, lives, rand())
    const speed = 2.1 + level * 0.28 + rand() * 0.9 + (kind === 'star' ? 1.4 : 0)
    items.push({ x: 24 + rand() * (CATCH_W - 48), y: -20, vy: speed, kind, spin: rand() * 6 })
    next = Math.max(16, 50 - level * 4) + Math.floor(rand() * 18)
  }

  let wide = Math.max(0, state.wide - 1)
  const kept: CatchItem[] = []
  for (const item of items) {
    const prev = item.y
    item.vy += 0.018
    item.y += item.vy
    item.spin += 0.05
    const crossed = prev + 10 < CATCH_RIM && item.y + 10 >= CATCH_RIM
    const inside = Math.abs(item.x - x) < half + 6
    if (crossed && inside) {
      if (item.kind === 'bomb') {
        lives -= 1
        combo = 0
        events.push({ type: 'bomb', x: item.x, y: CATCH_RIM })
      } else {
        combo += 1
        bestCombo = Math.max(bestCombo, combo)
        caught += 1
        const points = POINTS[item.kind] * multiplier(combo)
        score += points
        if (item.kind === 'heart') lives = Math.min(CATCH_MAX_LIVES, lives + 1)
        if (item.kind === 'wide') wide = WIDE_FRAMES
        events.push({ type: 'catch', x: item.x, y: CATCH_RIM, kind: item.kind, points })
        const nextLevel = 1 + Math.floor(caught / 15)
        if (nextLevel > level) {
          level = nextLevel
          events.push({ type: 'level', level })
        }
      }
      continue
    }
    if (item.y > CATCH_H + 24) {
      if (FRUIT.includes(item.kind)) {
        lives -= 1
        combo = 0
        events.push({ type: 'miss', x: item.x, kind: item.kind })
      }
      continue
    }
    kept.push(item)
  }

  return {
    ...state,
    x,
    vx,
    items: kept,
    score,
    caught,
    lives: Math.max(0, lives),
    combo,
    bestCombo,
    wide,
    level,
    dead: lives <= 0,
    tick,
    next,
    seed,
    events,
  }
}
