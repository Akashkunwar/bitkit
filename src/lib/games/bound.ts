import { nextRandom } from './random'

export const BOUND_W = 360
export const BOUND_H = 560
/** Half the player's width, for landing and drawing. */
export const BOUND_HALF = 14

const GRAVITY = 0.35
const BOUNCE = -11
const SPRING = -17.5
/** The highest a normal bounce reaches, so generated gaps always stay below it. */
const REACH = (BOUNCE * BOUNCE) / (2 * GRAVITY)

export type PadKind = 'normal' | 'moving' | 'breaking' | 'vanish'
export type BoundPad = {
  id: number
  x: number
  y: number
  w: number
  kind: PadKind
  vx: number
  /** Offset of a spring from the pad's left edge, or -1. */
  spring: number
  sprung: number
  broken: boolean
  fall: number
}
export type BoundEvent =
  | { type: 'bounce'; x: number; y: number; kind: PadKind }
  | { type: 'spring'; x: number; y: number }
  | { type: 'break'; x: number; y: number }
  | { type: 'fall' }

export type Bound = {
  /** Centre of the feet, in world units; y grows downwards and the start pad sits at 0. */
  x: number
  y: number
  vx: number
  vy: number
  face: -1 | 1
  pads: BoundPad[]
  /** World y at the top edge of the screen. */
  cam: number
  /** Highest world y generated so far (smallest number). */
  top: number
  height: number
  score: number
  dead: boolean
  seed: number
  nextId: number
  tick: number
  events: BoundEvent[]
}

function rng(seed: number) {
  let s = seed
  return {
    next: () => {
      const r = nextRandom(s)
      s = r.seed
      return r.value
    },
    seed: () => s,
  }
}

function difficulty(height: number) {
  return Math.min(1, height / 9000)
}

/** Adds pads above `top` until the screen above the camera is filled. */
function generate(state: Bound): Bound {
  let { top, nextId } = state
  const pads = state.pads
  const r = rng(state.seed)
  while (top > state.cam - 140) {
    const d = difficulty(-top)
    const gap = Math.min(REACH * 0.82, 38 + d * 46 + r.next() * (34 + d * 52))
    const y = top - gap
    const w = Math.round(60 - d * 14)
    const roll = r.next()
    const kind: PadKind = roll < 0.06 + d * 0.16 ? 'vanish' : roll < 0.14 + d * 0.36 ? 'moving' : 'normal'
    const speed = (0.8 + d * 1.6 + r.next() * 0.6) * (r.next() < 0.5 ? -1 : 1)
    pads.push({
      id: nextId++,
      x: 6 + r.next() * (BOUND_W - w - 12),
      y,
      w,
      kind,
      vx: kind === 'moving' ? speed : 0,
      spring: kind !== 'vanish' && r.next() < 0.07 ? 8 + r.next() * (w - 26) : -1,
      sprung: 0,
      broken: false,
      fall: 0,
    })
    // Breaking pads are decoys between the safe ones, never the only way up.
    if (gap > 54 && r.next() < 0.16 + d * 0.2) {
      pads.push({
        id: nextId++,
        x: 6 + r.next() * (BOUND_W - w - 12),
        y: y + gap * (0.35 + r.next() * 0.3),
        w,
        kind: 'breaking',
        vx: 0,
        spring: -1,
        sprung: 0,
        broken: false,
        fall: 0,
      })
    }
    top = y
  }
  return { ...state, pads, top, seed: r.seed(), nextId }
}

export function freshBound(seed = 3): Bound {
  const start: BoundPad = {
    id: 0,
    x: BOUND_W / 2 - 30,
    y: 0,
    w: 60,
    kind: 'normal',
    vx: 0,
    spring: -1,
    sprung: 0,
    broken: false,
    fall: 0,
  }
  return generate({
    x: BOUND_W / 2,
    y: 0,
    vx: 0,
    vy: BOUNCE,
    face: 1,
    pads: [start],
    cam: -BOUND_H + 90,
    top: 0,
    height: 0,
    score: 0,
    dead: false,
    seed,
    nextId: 1,
    tick: 0,
    events: [],
  })
}

/** `steer` runs from -1 (full left) to 1 (full right); tilt gives values in between. */
export function stepBound(state: Bound, steer: number): Bound {
  if (state.dead) return state
  const events: BoundEvent[] = []
  const s = Math.max(-1, Math.min(1, steer))
  let vx = state.vx + (s * 6.4 - state.vx) * (s ? 0.22 : 0.12)
  if (Math.abs(vx) < 0.02) vx = 0
  let vy = Math.min(13, state.vy + GRAVITY)
  let x = state.x + vx
  const prev = state.y
  let y = state.y + vy
  if (x < 0) x += BOUND_W
  if (x >= BOUND_W) x -= BOUND_W
  const face: -1 | 1 = s < -0.1 ? -1 : s > 0.1 ? 1 : state.face

  const pads = state.pads.map((pad) => {
    const next = { ...pad, sprung: Math.max(0, pad.sprung - 1) }
    if (pad.kind === 'moving') {
      next.x += pad.vx
      if (next.x < 4 || next.x + next.w > BOUND_W - 4) {
        next.vx = -pad.vx
        next.x = Math.max(4, Math.min(BOUND_W - 4 - next.w, next.x))
      }
    }
    if (pad.broken) {
      next.fall += 0.4
      next.y += next.fall
    }
    return next
  })

  const removed = new Set<number>()
  if (vy > 0) {
    // Land on the highest pad crossed this frame.
    const hits = pads
      .filter((pad) => !pad.broken && prev <= pad.y && y >= pad.y)
      .filter((pad) => x + BOUND_HALF * 0.75 > pad.x && x - BOUND_HALF * 0.75 < pad.x + pad.w)
      .sort((a, b) => a.y - b.y)
    for (const pad of hits) {
      if (pad.kind === 'breaking') {
        pad.broken = true
        events.push({ type: 'break', x: pad.x + pad.w / 2, y: pad.y })
        continue
      }
      y = pad.y
      const onSpring = pad.spring >= 0 && Math.abs(x - (pad.x + pad.spring + 7)) < 14
      if (onSpring) {
        vy = SPRING
        pad.sprung = 14
        events.push({ type: 'spring', x, y })
      } else {
        vy = BOUNCE
        events.push({ type: 'bounce', x, y, kind: pad.kind })
      }
      if (pad.kind === 'vanish') removed.add(pad.id)
      break
    }
  }

  const height = Math.max(state.height, -y)
  const cam = Math.min(state.cam, y - BOUND_H * 0.42)
  const kept = pads.filter((pad) => !removed.has(pad.id) && pad.y < cam + BOUND_H + 60)
  let next: Bound = {
    ...state,
    x,
    y,
    vx,
    vy,
    face,
    pads: kept,
    cam,
    height,
    score: Math.floor(height / 10),
    tick: state.tick + 1,
    events,
  }
  next = generate(next)
  if (y > cam + BOUND_H + 30) {
    next.dead = true
    events.push({ type: 'fall' })
  }
  return next
}
