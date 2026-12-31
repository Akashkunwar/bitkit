/**
 * Stack: slabs slide in along alternating axes and stop where they are
 * dropped. Whatever overhangs the slab below is sliced off; a drop within
 * a few units is a perfect one and keeps the full size. A run of perfect
 * drops grows the slab back a little.
 */

export const STACK_BASE = 100
/** Half the travel of a moving slab on either side of the one below. */
export const STACK_RANGE = 150
/** Drops this close to the slab below snap to it exactly. */
export const STACK_PERFECT = 4
const GROW_AFTER = 3
const GROW_BY = 6

export type Axis = 'x' | 'z'
export type Slab = { x: number; z: number; w: number; d: number; hue: number }
export type DropResult = {
  perfect: boolean
  /** The sliced-off part, or the whole slab on a miss. */
  cut: Slab | null
  level: number
  grew: boolean
}

export type StackGame = {
  blocks: Slab[]
  cur: Slab
  axis: Axis
  dir: 1 | -1
  speed: number
  score: number
  combo: number
  perfects: number
  dead: boolean
  last: DropResult | null
}

function spawnFrom(top: Slab, axis: Axis): Slab {
  const next = { ...top, hue: (top.hue + 7) % 360 }
  if (axis === 'x') next.x = top.x - STACK_RANGE
  else next.z = top.z - STACK_RANGE
  return next
}

export function freshStack(hue = 200): StackGame {
  const base: Slab = { x: -STACK_BASE / 2, z: -STACK_BASE / 2, w: STACK_BASE, d: STACK_BASE, hue }
  return {
    blocks: [base],
    cur: spawnFrom(base, 'x'),
    axis: 'x',
    dir: 1,
    speed: 2.6,
    score: 0,
    combo: 0,
    perfects: 0,
    dead: false,
    last: null,
  }
}

export function stepStack(state: StackGame, dt = 1): StackGame {
  if (state.dead) return state
  const top = state.blocks[state.blocks.length - 1]
  const cur = { ...state.cur }
  let dir = state.dir
  const key = state.axis
  const home = top[key]
  cur[key] += dir * state.speed * dt
  if (cur[key] > home + STACK_RANGE) {
    cur[key] = home + STACK_RANGE
    dir = -1
  } else if (cur[key] < home - STACK_RANGE) {
    cur[key] = home - STACK_RANGE
    dir = 1
  }
  return { ...state, cur, dir }
}

export function dropStack(state: StackGame): StackGame {
  if (state.dead) return state
  const top = state.blocks[state.blocks.length - 1]
  const axis = state.axis
  const size: 'w' | 'd' = axis === 'x' ? 'w' : 'd'
  const delta = state.cur[axis] - top[axis]
  const level = state.blocks.length
  const cur = { ...state.cur }

  if (Math.abs(delta) <= STACK_PERFECT) {
    cur[axis] = top[axis]
    const combo = state.combo + 1
    let grew = false
    if (combo >= GROW_AFTER) {
      // Grow the narrower side, so a run of perfect drops repairs earlier cuts.
      const side: 'w' | 'd' = cur.w <= cur.d ? 'w' : 'd'
      const along: Axis = side === 'w' ? 'x' : 'z'
      const grow = Math.min(GROW_BY, STACK_BASE - cur[side])
      if (grow > 0) {
        cur[side] += grow
        cur[along] -= grow / 2
        grew = true
      }
    }
    return advance(state, cur, { perfect: true, cut: null, level, grew }, combo, state.perfects + 1)
  }

  const left = Math.max(cur[axis], top[axis])
  const right = Math.min(cur[axis] + cur[size], top[axis] + top[size])
  const overlap = right - left
  if (overlap <= 0) {
    return { ...state, dead: true, combo: 0, last: { perfect: false, cut: cur, level, grew: false } }
  }
  const cut = { ...cur }
  if (delta > 0) {
    cut[axis] = right
    cut[size] = cur[axis] + cur[size] - right
  } else {
    cut[size] = left - cur[axis]
  }
  cur[axis] = left
  cur[size] = overlap
  return advance(state, cur, { perfect: false, cut, level, grew: false }, 0, state.perfects)
}

function advance(state: StackGame, placed: Slab, last: DropResult, combo: number, perfects: number): StackGame {
  const axis: Axis = state.axis === 'x' ? 'z' : 'x'
  const blocks = state.blocks.concat(placed)
  return {
    ...state,
    blocks,
    cur: spawnFrom(placed, axis),
    axis,
    dir: 1,
    speed: Math.min(5.4, 2.6 + blocks.length * 0.07),
    score: state.score + 1,
    combo,
    perfects,
    last,
  }
}
