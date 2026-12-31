/**
 * Single-screen climb. A scrap robot at the top rolls drums down sloped planks;
 * climb the ladders, jump the barrels, grab a hammer to smash them, and reach
 * the captive at the top before the bonus timer runs out. Four stages, each
 * faster than the last.
 */

import { nextRandom } from './random'

export const CLIMB_W = 384
export const CLIMB_H = 416
const PW = 12
const PH = 16
const WALK = 1.15
const CLIMB = 0.85
const JUMP = -3.1
const GRAV = 0.14
const R = 6

export type ClimbInput = { left: boolean; right: boolean; up: boolean; down: boolean; jump?: boolean }
export type Girder = { x0: number; x1: number; yL: number; yR: number }
export type Ladder = { x: number; top: number; bottom: number; broken: boolean }
export type Keg = {
  id: number
  x: number
  y: number
  vx: number
  vy: number
  /** Girder it is on or above. */
  level: number
  mode: 'roll' | 'fall' | 'ladder' | 'wild'
  blue: boolean
  jumped: boolean
  spin: number
}
export type Flame = { id: number; x: number; y: number; level: number; dir: number; ladder: number; timer: number }
export type Hammer = { x: number; y: number; taken: boolean }
export type ClimbEventType =
  'jump' | 'land' | 'hop' | 'smash' | 'hammer' | 'throw' | 'die' | 'fire' | 'clear' | 'stage' | 'won' | 'step' | 'tick'
export type ClimbEvent = { type: ClimbEventType; x: number; y: number; value?: number }

export type Climb = {
  stage: number
  x: number
  y: number
  vx: number
  vy: number
  face: 1 | -1
  level: number
  ladder: number
  grounded: boolean
  holding: boolean
  fallFrom: number
  stride: number
  hammer: number
  hammers: Hammer[]
  barrels: Keg[]
  flames: Flame[]
  throwTimer: number
  throwAnim: number
  thrown: number
  bonus: number
  bonusClock: number
  score: number
  lives: number
  hurt: number
  dying: number
  clear: number
  spawn: number
  nextId: number
  seed: number
  dead: boolean
  won: boolean
  tick: number
  events: ClimbEvent[]
}

/** Planks from the ground up. Drums zigzag down them, from the robot to the fire at the bottom right. */
export const CLIMB_GIRDERS: Girder[] = [
  { x0: 0, x1: 384, yL: 396, yR: 406 },
  { x0: 40, x1: 384, yL: 338, yR: 322 },
  { x0: 0, x1: 340, yL: 250, yR: 268 },
  { x0: 52, x1: 384, yL: 200, yR: 182 },
  { x0: 0, x1: 348, yL: 112, yR: 126 },
  { x0: 150, x1: 270, yL: 52, yR: 52 },
]
/** The plank with the kitten on it. */
export const CLIMB_TOP = CLIMB_GIRDERS.length - 1
/** Kept for older callers: the planks as flat shelves. */
export const CLIMB_SHELVES = CLIMB_GIRDERS.map((g) => ({ x: g.x0, y: Math.min(g.yL, g.yR), w: g.x1 - g.x0 }))

export const CLIMB_LADDERS: Ladder[] = [
  { x: 150, bottom: 0, top: 1, broken: false },
  { x: 214, bottom: 0, top: 1, broken: true },
  { x: 300, bottom: 0, top: 1, broken: false },
  { x: 96, bottom: 1, top: 2, broken: false },
  { x: 170, bottom: 1, top: 2, broken: true },
  { x: 262, bottom: 1, top: 2, broken: false },
  { x: 76, bottom: 2, top: 3, broken: false },
  { x: 196, bottom: 2, top: 3, broken: false },
  { x: 300, bottom: 2, top: 3, broken: true },
  { x: 130, bottom: 3, top: 4, broken: false },
  { x: 232, bottom: 3, top: 4, broken: true },
  { x: 318, bottom: 3, top: 4, broken: false },
  { x: 250, bottom: 4, top: 5, broken: false },
]

export const CLIMB_DRUM = { x: 366, level: 0 }
export const CLIMB_ROBOT = { x: 22, level: CLIMB_TOP - 1 }

type StageTune = { roll: number; every: number; wild: number; blue: number; flames: number; bonus: number }
export const CLIMB_STAGES: StageTune[] = [
  { roll: 1.05, every: 150, wild: 0, blue: 0.2, flames: 2, bonus: 5000 },
  { roll: 1.2, every: 130, wild: 0.12, blue: 0.25, flames: 3, bonus: 6000 },
  { roll: 1.35, every: 115, wild: 0.18, blue: 0.3, flames: 4, bonus: 7000 },
  { roll: 1.5, every: 100, wild: 0.25, blue: 0.35, flames: 5, bonus: 8000 },
]

export function surface(level: number, x: number): number {
  const g = CLIMB_GIRDERS[level]
  const t = Math.max(0, Math.min(1, (x - g.x0) / (g.x1 - g.x0)))
  return g.yL + (g.yR - g.yL) * t
}

function onGirder(level: number, x: number) {
  const g = CLIMB_GIRDERS[level]
  return x >= g.x0 && x <= g.x1
}

/** Which way a barrel rolls on a girder: downhill. */
function downhill(level: number): number {
  const g = CLIMB_GIRDERS[level]
  return g.yR > g.yL ? 1 : -1
}

function ladderTop(l: Ladder) {
  return surface(l.top, l.x)
}

function ladderBottom(l: Ladder) {
  return surface(l.bottom, l.x)
}

function rand(s: Climb): number {
  const next = nextRandom(s.seed)
  s.seed = next.seed
  return next.value
}

function startHammers(): Hammer[] {
  return [
    { x: 20, y: surface(2, 20) - 26, taken: false },
    { x: 362, y: surface(3, 362) - 26, taken: false },
  ]
}

function load(stage: number, score: number, lives: number, seed: number): Climb {
  const x = 48
  return {
    stage,
    x,
    y: surface(0, x + PW / 2) - PH,
    vx: 0,
    vy: 0,
    face: 1,
    level: 0,
    ladder: -1,
    grounded: true,
    holding: false,
    fallFrom: 0,
    stride: 0,
    hammer: 0,
    hammers: startHammers(),
    barrels: [],
    flames: [],
    throwTimer: 60,
    throwAnim: 0,
    thrown: 0,
    bonus: CLIMB_STAGES[stage].bonus,
    bonusClock: 0,
    score,
    lives,
    hurt: 0,
    dying: 0,
    clear: 0,
    spawn: 60,
    nextId: 1,
    seed,
    dead: false,
    won: false,
    tick: 0,
    events: [],
  }
}

export function freshClimb(seed = 11, stage = 0): Climb {
  return load(stage, 0, 3, seed)
}

function clone(state: Climb): Climb {
  return {
    ...state,
    hammers: state.hammers.map((h) => ({ ...h })),
    barrels: state.barrels.map((b) => ({ ...b })),
    flames: state.flames.map((f) => ({ ...f })),
    events: [],
  }
}

function die(s: Climb) {
  if (s.dying || s.clear) return
  s.dying = 1
  s.hammer = 0
  s.events.push({ type: 'die', x: s.x + PW / 2, y: s.y + PH / 2 })
}

function stepPlayer(s: Climb, input: ClimbInput) {
  const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0)
  const jumpPressed = !!input.jump && !s.holding
  s.holding = !!input.jump

  if (s.ladder >= 0) {
    const l = CLIMB_LADDERS[s.ladder]
    const top = ladderTop(l)
    const bottom = ladderBottom(l)
    if (input.up) s.y -= CLIMB
    else if (input.down) s.y += CLIMB
    if (input.up || input.down) s.stride += 0.08
    if (s.y + PH <= top) {
      s.y = top - PH
      s.ladder = -1
      s.level = l.top
      s.grounded = true
    } else if (s.y + PH >= bottom) {
      s.y = bottom - PH
      s.ladder = -1
      s.level = l.bottom
      s.grounded = true
    }
    return
  }

  if (s.grounded) {
    // Start climbing up from the foot of a ladder, or down from its top.
    const cx = s.x + PW / 2
    if (!s.hammer && (input.up || input.down)) {
      const index = CLIMB_LADDERS.findIndex((l) => {
        if (l.broken || Math.abs(cx - l.x) > 5) return false
        if (input.up) return l.bottom === s.level
        return l.top === s.level
      })
      if (index >= 0) {
        const l = CLIMB_LADDERS[index]
        s.ladder = index
        s.x = l.x - PW / 2
        s.y += input.up ? -1 : 1
        s.grounded = false
        s.vx = 0
        return
      }
    }
    if (jumpPressed && !s.hammer) {
      s.vy = JUMP
      s.vx = dir * WALK
      s.grounded = false
      s.fallFrom = s.y
      s.events.push({ type: 'jump', x: cx, y: s.y + PH })
      return
    }
    s.vx = dir * WALK * (s.hammer ? 0.8 : 1)
    if (dir) s.face = dir > 0 ? 1 : -1
    const g = CLIMB_GIRDERS[s.level]
    s.x = Math.max(g.x0 - PW / 2 + 2, Math.min(g.x1 - PW / 2 - 2, s.x + s.vx))
    s.x = Math.max(2, Math.min(CLIMB_W - PW - 2, s.x))
    s.y = surface(s.level, s.x + PW / 2) - PH
    if (dir) {
      s.stride += 0.12
      if (Math.floor(s.stride * 2) !== Math.floor((s.stride - 0.12) * 2)) s.events.push({ type: 'step', x: cx, y: s.y })
    } else s.stride = 0
    return
  }

  // In the air: a fixed arc, landing on whichever girder is crossed.
  const prevBottom = s.y + PH
  s.vy = Math.min(5, s.vy + GRAV)
  s.x = Math.max(2, Math.min(CLIMB_W - PW - 2, s.x + s.vx))
  s.y += s.vy
  if (s.vy > 0) {
    const cx = s.x + PW / 2
    for (let level = 0; level < CLIMB_GIRDERS.length; level += 1) {
      if (!onGirder(level, cx)) continue
      const top = surface(level, cx)
      if (prevBottom <= top + 1 && s.y + PH >= top) {
        s.y = top - PH
        s.vy = 0
        s.vx = 0
        s.grounded = true
        s.level = level
        if (s.y - s.fallFrom > 34) die(s)
        else s.events.push({ type: 'land', x: cx, y: top })
        return
      }
    }
  }
  if (s.y > CLIMB_H) die(s)
}

function spawnBarrel(s: Climb) {
  const tune = CLIMB_STAGES[s.stage]
  const wild = rand(s) < tune.wild
  const id = s.nextId++
  const blue = !wild && (s.thrown === 0 || rand(s) < tune.blue)
  const x = CLIMB_ROBOT.x + 30
  if (wild) {
    s.barrels.push({
      id,
      x,
      y: surface(CLIMB_ROBOT.level, x) - R,
      vx: 0.8,
      vy: -1,
      level: CLIMB_ROBOT.level,
      mode: 'wild',
      blue: false,
      jumped: false,
      spin: 0,
    })
  } else {
    s.barrels.push({
      id,
      x,
      y: surface(CLIMB_ROBOT.level, x) - R,
      vx: tune.roll,
      vy: 0,
      level: CLIMB_ROBOT.level,
      mode: 'roll',
      blue,
      jumped: false,
      spin: 0,
    })
  }
  s.thrown += 1
  s.events.push({ type: 'throw', x, y: surface(CLIMB_ROBOT.level, x) - 10 })
}

function stepBarrels(s: Climb) {
  const tune = CLIMB_STAGES[s.stage]
  const px = s.x + PW / 2
  for (const b of s.barrels) {
    b.spin += b.vx * 0.2 || 0.1
    if (b.mode === 'roll') {
      const dir = downhill(b.level)
      const prevX = b.x
      b.x += dir * tune.roll
      b.vx = dir * tune.roll
      // Take a ladder down sometimes, more often when the player is below.
      if (b.level > 0) {
        for (let index = 0; index < CLIMB_LADDERS.length; index += 1) {
          const l = CLIMB_LADDERS[index]
          if (l.broken || l.top !== b.level) continue
          if ((prevX - l.x) * (b.x - l.x) > 0 && prevX !== l.x) continue
          const below = s.level < b.level
          const near = Math.abs(px - l.x) < 70
          const chance = below && near ? 0.55 : 0.18
          if (rand(s) < chance) {
            b.mode = 'ladder'
            b.x = l.x
            b.vx = 0
          }
          break
        }
      }
      if (b.mode === 'roll') {
        if (!onGirder(b.level, b.x)) {
          b.mode = 'fall'
          b.vy = 0.5
        } else b.y = surface(b.level, b.x) - R
      }
    } else if (b.mode === 'ladder') {
      b.y += 1.1
      const below = b.level - 1
      if (b.y + R >= surface(below, b.x)) {
        b.level = below
        b.y = surface(below, b.x) - R
        b.mode = 'roll'
      }
    } else if (b.mode === 'fall') {
      b.vy = Math.min(5, b.vy + 0.25)
      b.y += b.vy
      b.x += b.vx * 0.4
      const below = b.level - 1
      if (below >= 0 && onGirder(below, b.x) && b.y + R >= surface(below, b.x)) {
        b.level = below
        b.y = surface(below, b.x) - R
        b.mode = 'roll'
      }
    } else {
      // Wild barrels bounce straight down through the girders toward the player.
      b.vy = Math.min(4, b.vy + 0.18)
      b.y += b.vy
      b.x += b.vx
      if (b.x < 10 || b.x > CLIMB_W - 10) b.vx = -b.vx
      const below = b.level - 1
      if (below >= 0 && b.y + R >= surface(below, b.x)) {
        b.level = below
        b.vy = -2.2
        b.vx = Math.sign(px - b.x || 1) * (0.6 + rand(s) * 0.6)
        s.events.push({ type: 'land', x: b.x, y: b.y })
      }
    }
    // Barrels that reach the drum feed the fire.
    if (b.level === 0 && b.mode === 'roll' && b.x >= CLIMB_DRUM.x - 10) {
      b.y = 9999
      if (b.blue && s.flames.length < tune.flames) {
        s.flames.push({
          id: s.nextId++,
          x: CLIMB_DRUM.x - 14,
          y: surface(0, CLIMB_DRUM.x - 14) - 10,
          level: 0,
          dir: -1,
          ladder: -1,
          timer: 40,
        })
        s.events.push({ type: 'fire', x: CLIMB_DRUM.x, y: surface(0, CLIMB_DRUM.x) - 20 })
      }
    }
  }
  s.barrels = s.barrels.filter((b) => b.y < CLIMB_H + 20)
}

function stepFlames(s: Climb) {
  const px = s.x + PW / 2
  for (const f of s.flames) {
    f.timer -= 1
    if (f.ladder >= 0) {
      const l = CLIMB_LADDERS[f.ladder]
      const goingUp = f.dir < 0
      f.y += goingUp ? -0.5 : 0.5
      const top = ladderTop(l) - 10
      const bottom = ladderBottom(l) - 10
      if (goingUp && f.y <= top) {
        f.y = top
        f.level = l.top
        f.ladder = -1
        f.dir = rand(s) < 0.5 ? -1 : 1
      } else if (!goingUp && f.y >= bottom) {
        f.y = bottom
        f.level = l.bottom
        f.ladder = -1
        f.dir = rand(s) < 0.5 ? -1 : 1
      }
      continue
    }
    if (f.timer <= 0) {
      // Drift toward the player on the same girder, otherwise wander.
      f.dir = s.level === f.level ? Math.sign(px - f.x) || 1 : rand(s) < 0.5 ? -1 : 1
      f.timer = 60 + Math.floor(rand(s) * 80)
    }
    const prev = f.x
    f.x += f.dir * 0.55
    const g = CLIMB_GIRDERS[f.level]
    if (f.x < g.x0 + 6 || f.x > g.x1 - 6) {
      f.dir = -f.dir
      f.x = Math.max(g.x0 + 6, Math.min(g.x1 - 6, f.x))
    }
    f.y = surface(f.level, f.x) - 10
    for (let index = 0; index < CLIMB_LADDERS.length; index += 1) {
      const l = CLIMB_LADDERS[index]
      if (l.broken || (prev - l.x) * (f.x - l.x) > 0) continue
      const up = l.bottom === f.level && l.top < CLIMB_TOP
      const down = l.top === f.level
      const wantUp = s.level > f.level
      if (up && (wantUp ? rand(s) < 0.6 : rand(s) < 0.15)) {
        f.ladder = index
        f.dir = -1
        f.x = l.x
      } else if (down && (!wantUp && s.level < f.level ? rand(s) < 0.6 : rand(s) < 0.1)) {
        f.ladder = index
        f.dir = 1
        f.x = l.x
      }
      break
    }
  }
}

export function hammerBox(s: Pick<Climb, 'x' | 'y' | 'face' | 'tick'>) {
  const up = Math.floor(s.tick / 8) % 2 === 0
  return up
    ? { x: s.x - 2, y: s.y - 14, w: PW + 4, h: 14 }
    : { x: s.face > 0 ? s.x + PW : s.x - 14, y: s.y, w: 14, h: PH }
}

function overlap(ax: number, ay: number, aw: number, ah: number, bx: number, by: number, bw: number, bh: number) {
  return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by
}

export function stepClimb(state: Climb, input: ClimbInput): Climb {
  if (state.dead || state.won) return state
  const s = clone(state)
  s.tick += 1
  const tune = CLIMB_STAGES[s.stage]

  if (s.clear) {
    s.clear += 1
    if (s.clear === 2) {
      s.score += s.bonus
      s.events.push({ type: 'clear', x: s.x, y: s.y, value: s.bonus })
    }
    if (s.clear > 170) {
      if (s.stage + 1 >= CLIMB_STAGES.length) {
        s.won = true
        s.events.push({ type: 'won', x: s.x, y: s.y })
        return s
      }
      const next = load(s.stage + 1, s.score, s.lives, s.seed)
      next.events = [{ type: 'stage', x: next.x, y: next.y, value: next.stage }]
      return next
    }
    return s
  }

  if (s.dying) {
    s.dying += 1
    if (s.dying > 120) {
      s.lives -= 1
      if (s.lives <= 0) {
        s.lives = 0
        s.dead = true
        return s
      }
      const again = load(s.stage, s.score, s.lives, s.seed)
      again.hammers = s.hammers
      again.events = [{ type: 'stage', x: again.x, y: again.y, value: s.stage }]
      return again
    }
    return s
  }

  stepPlayer(s, input)
  if (s.dying) return s
  s.hammer = Math.max(0, s.hammer - 1)

  // The robot.
  s.throwTimer -= 1
  if (s.throwTimer === 24) s.throwAnim = 24
  if (s.throwAnim > 0) s.throwAnim -= 1
  if (s.throwTimer <= 0) {
    spawnBarrel(s)
    s.throwTimer = Math.max(60, tune.every - s.thrown * 2 + Math.floor(rand(s) * 50))
  }
  stepBarrels(s)
  stepFlames(s)

  // Bonus timer.
  s.bonusClock += 1
  if (s.bonusClock >= 120) {
    s.bonusClock = 0
    s.bonus = Math.max(0, s.bonus - 100)
    if (s.bonus <= 1000) s.events.push({ type: 'tick', x: 0, y: 0 })
    if (s.bonus === 0) {
      die(s)
      return s
    }
  }

  // Hammers.
  for (const h of s.hammers) {
    if (h.taken || s.ladder >= 0) continue
    if (overlap(s.x, s.y - 12, PW, PH + 12, h.x - 5, h.y - 7, 10, 14)) {
      h.taken = true
      s.hammer = 560
      s.events.push({ type: 'hammer', x: h.x, y: h.y })
    }
  }

  const px = s.x + PW / 2
  // Smash with the hammer.
  if (s.hammer > 0) {
    // The swing covers the front and the space overhead.
    const box = { x: s.face > 0 ? s.x - 2 : s.x - 16, y: s.y - 14, w: PW + 18, h: PH + 14 }
    for (const b of s.barrels) {
      if (overlap(box.x, box.y, box.w, box.h, b.x - R, b.y - R, R * 2, R * 2)) {
        s.events.push({ type: 'smash', x: b.x, y: b.y, value: 300 })
        b.y = 99999
        s.score += 300
      }
    }
    for (const f of s.flames) {
      if (overlap(box.x, box.y, box.w, box.h, f.x - 6, f.y - 6, 12, 14)) {
        f.y = 99999
        s.score += 500
        s.events.push({ type: 'smash', x: f.x, y: box.y + 6, value: 500 })
      }
    }
    s.barrels = s.barrels.filter((b) => b.y < 9000)
    s.flames = s.flames.filter((f) => f.y < 9000)
  }

  // Points for jumping a barrel.
  if (!s.grounded && s.ladder < 0) {
    for (const b of s.barrels) {
      if (b.jumped || b.mode === 'wild') continue
      if (Math.abs(b.x - px) < 8 && b.y > s.y + PH && b.y - (s.y + PH) < 28) {
        b.jumped = true
        s.score += 100
        s.events.push({ type: 'hop', x: px, y: s.y - 4, value: 100 })
      }
    }
  }

  // Getting hit.
  const hit =
    s.barrels.some((b) => overlap(s.x + 2, s.y + 2, PW - 4, PH - 2, b.x - R + 1, b.y - R + 1, R * 2 - 2, R * 2 - 2)) ||
    s.flames.some((f) => overlap(s.x + 2, s.y + 2, PW - 4, PH - 2, f.x - 5, f.y - 4, 10, 12))
  if (hit) {
    die(s)
    return s
  }

  // Reaching the captive.
  if (s.level === CLIMB_TOP && s.grounded) {
    s.clear = 1
    s.barrels = []
    s.flames = []
  }
  return s
}

export const CLIMB_BODY = { w: PW, h: PH, barrel: R }
