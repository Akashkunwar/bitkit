export const FLAP_W = 400
export const FLAP_H = 600
export const GROUND_Y = FLAP_H - 84
export const BIRD_X = 112
export const BIRD_R = 13
export const PIPE_W = 66
export const PIPE_SPACING = 214
export const SPEED = 2.6
const GRAVITY = 0.46
const LIFT = -7.7
const TERMINAL = 11

export type Pipe = { x: number; gap: number; size: number; scored: boolean }
export type FlapEvent = 'flap' | 'score' | 'hit' | 'ground'
export type Flap = {
  y: number
  vy: number
  pipes: Pipe[]
  score: number
  /** The bird has crashed (into a pipe or the ground) and is falling. */
  hit: boolean
  /** The bird is on the ground and the run is over. */
  dead: boolean
  /** The bird hovers until the first flap. */
  started: boolean
  passed: number
  /** Distance scrolled, for the parallax layers. */
  scroll: number
  frame: number
  events: FlapEvent[]
}

export function freshFlap(): Flap {
  return {
    y: FLAP_H * 0.42,
    vy: 0,
    pipes: [],
    score: 0,
    hit: false,
    dead: false,
    started: false,
    passed: 0,
    scroll: 0,
    frame: 0,
    events: [],
  }
}

/** Gap height narrows gently with the score but never below a fair size. */
export function gapSize(score: number): number {
  return Math.max(128, 158 - score)
}

/** The next gap stays within reach of the last one, so no pipe pair is impossible. */
export function nextGap(prev: number | null, size: number, rand: () => number): number {
  const min = 64
  const max = GROUND_Y - size - 64
  if (prev === null) return min + (max - min) * (0.35 + rand() * 0.3)
  const reach = 150
  const lo = Math.max(min, prev - reach)
  const hi = Math.min(max, prev + reach)
  return lo + rand() * (hi - lo)
}

function circleHitsRect(cx: number, cy: number, r: number, x: number, y: number, w: number, h: number) {
  const nx = Math.max(x, Math.min(cx, x + w))
  const ny = Math.max(y, Math.min(cy, y + h))
  return (cx - nx) ** 2 + (cy - ny) ** 2 < r * r
}

export function stepFlap(state: Flap, flap: boolean, rand: () => number = Math.random): Flap {
  if (state.dead) return state
  const events: FlapEvent[] = []
  const next: Flap = { ...state, frame: state.frame + 1, events }

  if (!next.started) {
    if (!flap) {
      next.y = FLAP_H * 0.42 + Math.sin(next.frame / 9) * 6
      next.scroll += SPEED
      return next
    }
    next.started = true
  }

  if (next.hit) {
    next.vy = Math.min(TERMINAL + 2, next.vy + GRAVITY * 1.3)
    next.y = Math.min(GROUND_Y - BIRD_R, next.y + next.vy)
    if (next.y >= GROUND_Y - BIRD_R) {
      next.dead = true
      events.push('ground')
    }
    return next
  }

  if (flap) {
    next.vy = LIFT
    events.push('flap')
  } else next.vy = Math.min(TERMINAL, next.vy + GRAVITY)
  // The sky has a ceiling so the bird never vanishes off the top.
  next.y = next.y + next.vy
  if (next.y < BIRD_R) {
    next.y = BIRD_R
    next.vy = Math.max(0, next.vy)
  }
  next.scroll += SPEED

  let pipes = state.pipes.map((pipe) => ({ ...pipe, x: pipe.x - SPEED }))
  const last = pipes[pipes.length - 1]
  if (!last || last.x < FLAP_W - PIPE_SPACING) {
    const size = gapSize(next.score)
    pipes.push({
      x: last ? last.x + PIPE_SPACING : FLAP_W + 120,
      gap: nextGap(last ? last.gap : null, size, rand),
      size,
      scored: false,
    })
  }
  pipes = pipes.filter((pipe) => pipe.x > -PIPE_W - 10)
  for (const pipe of pipes) {
    if (!pipe.scored && pipe.x + PIPE_W / 2 < BIRD_X) {
      pipe.scored = true
      next.score += 1
      next.passed += 1
      events.push('score')
    }
  }
  next.pipes = pipes

  // A slightly smaller hit circle than the drawing keeps near misses fair.
  const r = BIRD_R - 2.5
  const crashed = pipes.some(
    (pipe) =>
      circleHitsRect(BIRD_X, next.y, r, pipe.x, -200, PIPE_W, pipe.gap + 200) ||
      circleHitsRect(BIRD_X, next.y, r, pipe.x, pipe.gap + pipe.size, PIPE_W, FLAP_H),
  )
  if (next.y + r >= GROUND_Y) {
    next.y = GROUND_Y - BIRD_R
    next.hit = true
    next.dead = true
    events.push('hit', 'ground')
  } else if (crashed) {
    next.hit = true
    next.vy = Math.max(0, next.vy)
    events.push('hit')
  }
  return next
}

export type Medal = 'bronze' | 'silver' | 'gold' | 'platinum' | null

export function medalFor(score: number): Medal {
  if (score >= 40) return 'platinum'
  if (score >= 30) return 'gold'
  if (score >= 20) return 'silver'
  if (score >= 10) return 'bronze'
  return null
}
