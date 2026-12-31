/**
 * Side-scrolling beat-em-up. Walk the street in two dimensions (along and
 * into the screen), chain punches into an uppercut, kick, and jump-kick
 * through three stages of gangs, each ending with a boss. Enemies wind up
 * before they swing, so every hit can be read and avoided.
 */

import { nextRandom } from './random'

export const BRAWL_W = 400
export const BRAWL_H = 240
export const DEPTH_TOP = 156
export const DEPTH_BOTTOM = 220

export type BrawlInput = {
  left: boolean
  right: boolean
  up?: boolean
  down?: boolean
  punch: boolean
  kick: boolean
  jump?: boolean
}
export type FighterKind = 'hero' | 'thug' | 'swift' | 'brute' | 'boss'
export type FighterState = 'idle' | 'walk' | 'windup' | 'attack' | 'hurt' | 'down' | 'getup' | 'jump' | 'dead'
export type AttackKind = 'jab' | 'cross' | 'upper' | 'kick' | 'flying' | 'swing' | 'slam'
export type Fighter = {
  id: number
  kind: FighterKind
  x: number
  y: number
  z: number
  vz: number
  vx: number
  face: 1 | -1
  hp: number
  max: number
  state: FighterState
  timer: number
  attack: AttackKind | null
  landed: boolean
  chain: number
  queued: boolean
  hits: number
  hitClock: number
  flash: number
  anim: number
  cool: number
  invuln: number
  engaged: boolean
  side: 1 | -1
}
export type Crate = { id: number; x: number; y: number; hp: number }
export type Food = { id: number; x: number; y: number; life: number }
export type BrawlEventType =
  | 'swing'
  | 'hit'
  | 'heavy'
  | 'block'
  | 'down'
  | 'ko'
  | 'hurt'
  | 'die'
  | 'food'
  | 'crate'
  | 'go'
  | 'boss'
  | 'stage'
  | 'won'
  | 'jump'
  | 'land'
export type BrawlEvent = { type: BrawlEventType; x: number; y: number; value?: number }

type WaveDef = { at: number; foes: FighterKind[]; crates?: number[] }
type StageDef = { name: string; length: number; waves: WaveDef[] }

export const BRAWL_STAGES: StageDef[] = [
  {
    name: 'The street',
    length: 1400,
    waves: [
      { at: 120, foes: ['thug', 'thug'], crates: [300] },
      { at: 520, foes: ['thug', 'swift', 'thug'] },
      { at: 1000, foes: ['boss', 'thug'], crates: [1060] },
    ],
  },
  {
    name: 'The warehouse',
    length: 1500,
    waves: [
      { at: 100, foes: ['swift', 'swift', 'thug'], crates: [260] },
      { at: 560, foes: ['brute', 'thug', 'swift', 'thug'], crates: [700] },
      { at: 1100, foes: ['boss', 'swift', 'swift'] },
    ],
  },
  {
    name: 'The roof',
    length: 1600,
    waves: [
      { at: 120, foes: ['brute', 'swift', 'swift'], crates: [320] },
      { at: 620, foes: ['thug', 'thug', 'brute', 'swift', 'swift'], crates: [800] },
      { at: 1200, foes: ['boss', 'brute', 'swift'] },
    ],
  },
]

type Stats = { hp: number; speed: number; damage: number; windup: number; reach: number; points: number }
export const BRAWL_STATS: Record<Exclude<FighterKind, 'hero'>, Stats> = {
  thug: { hp: 34, speed: 0.85, damage: 8, windup: 24, reach: 28, points: 100 },
  swift: { hp: 24, speed: 1.35, damage: 6, windup: 16, reach: 26, points: 150 },
  brute: { hp: 64, speed: 0.6, damage: 14, windup: 32, reach: 32, points: 300 },
  boss: { hp: 150, speed: 0.95, damage: 12, windup: 20, reach: 34, points: 2000 },
}

const HERO_SPEED = 1.6
const DEPTH_SPEED = 1.1
const HERO_HP = 100

/** Player attacks: [startup, active, recovery, reach, damage]. */
export const MOVES: Record<'jab' | 'cross' | 'upper' | 'kick' | 'flying', [number, number, number, number, number]> = {
  jab: [3, 4, 7, 28, 6],
  cross: [3, 4, 8, 28, 7],
  upper: [5, 5, 14, 30, 12],
  kick: [7, 5, 14, 38, 10],
  flying: [0, 40, 0, 32, 13],
}

export type Brawl = {
  stage: number
  hero: Fighter
  foes: Fighter[]
  crates: Crate[]
  food: Food[]
  queue: FighterKind[]
  wave: number
  locked: boolean
  cam: number
  go: number
  holding: { punch: boolean; kick: boolean; jump: boolean }
  lives: number
  score: number
  nextId: number
  seed: number
  clear: number
  dead: boolean
  won: boolean
  tick: number
  events: BrawlEvent[]
  /** Kept for older callers. */
  x: number
  hp: number
}

function fighter(id: number, kind: FighterKind, x: number, y: number, face: 1 | -1): Fighter {
  const hp = kind === 'hero' ? HERO_HP : BRAWL_STATS[kind].hp
  return {
    id,
    kind,
    x,
    y,
    z: 0,
    vz: 0,
    vx: 0,
    face,
    hp,
    max: hp,
    state: 'idle',
    timer: 0,
    attack: null,
    landed: false,
    chain: 0,
    queued: false,
    hits: 0,
    hitClock: 0,
    flash: 0,
    anim: 0,
    cool: 40 + id * 7,
    invuln: 0,
    engaged: false,
    side: 1,
  }
}

function load(stage: number, score: number, lives: number, seed: number): Brawl {
  const hero = fighter(0, 'hero', 60, 190, 1)
  const crates: Crate[] = []
  let id = 1
  for (const wave of BRAWL_STAGES[stage].waves)
    for (const x of wave.crates ?? []) crates.push({ id: id++, x, y: 170, hp: 1 })
  return {
    stage,
    hero,
    foes: [],
    crates,
    food: [],
    queue: [],
    wave: 0,
    locked: false,
    cam: 0,
    go: 0,
    holding: { punch: false, kick: false, jump: false },
    lives,
    score,
    nextId: 100,
    seed,
    clear: 0,
    dead: false,
    won: false,
    tick: 0,
    events: [],
    x: hero.x,
    hp: hero.hp,
  }
}

export function freshBrawl(seed = 5, stage = 0): Brawl {
  return load(stage, 0, 3, seed)
}

/** A foe placed for tests and previews. */
export function makeFoe(kind: Exclude<FighterKind, 'hero'>, x: number, y = 190, id = 50): Fighter {
  return { ...fighter(id, kind, x, y, -1), cool: 0 }
}

function rand(s: Brawl): number {
  const next = nextRandom(s.seed)
  s.seed = next.seed
  return next.value
}

function clone(state: Brawl): Brawl {
  return {
    ...state,
    hero: { ...state.hero },
    foes: state.foes.map((f) => ({ ...f })),
    crates: state.crates.map((c) => ({ ...c })),
    food: state.food.map((f) => ({ ...f })),
    queue: [...state.queue],
    holding: { ...state.holding },
    events: [],
  }
}

function busy(f: Fighter) {
  return f.state === 'hurt' || f.state === 'down' || f.state === 'getup' || f.state === 'dead'
}

/** Can `attacker`'s swing reach `target` right now? */
function inReach(attacker: Fighter, target: Fighter, reach: number, depth = 9) {
  const dx = (target.x - attacker.x) * attacker.face
  return dx > -6 && dx < reach && Math.abs(target.y - attacker.y) <= depth && target.z < 26
}

function knockDown(s: Brawl, f: Fighter, dir: number) {
  f.state = 'down'
  f.timer = f.kind === 'hero' ? 56 : 48
  f.vz = 3
  f.z = Math.max(f.z, 1)
  f.vx = dir * 2.2
  f.hits = 0
  f.attack = null
  f.engaged = false
  s.events.push({ type: 'down', x: f.x, y: f.y })
}

function damage(s: Brawl, target: Fighter, amount: number, dir: number, heavy: boolean) {
  if (target.invuln > 0 || target.state === 'down' || target.state === 'dead' || target.state === 'getup') return false
  target.hp = Math.max(0, target.hp - amount)
  target.flash = 8
  target.hitClock = 60
  target.hits += 1
  target.face = dir > 0 ? -1 : 1
  target.attack = null
  s.events.push({ type: heavy ? 'heavy' : 'hit', x: target.x - dir * 4, y: target.y - 30 - target.z, value: amount })
  const tough = target.kind === 'boss' || target.kind === 'brute'
  if (target.hp <= 0 || heavy || target.hits >= (tough ? 5 : 4)) knockDown(s, target, dir)
  else {
    target.state = 'hurt'
    target.timer = tough ? 10 : 16
    target.x += dir * (tough ? 2 : 5)
  }
  if (target.kind === 'hero') s.events.push({ type: 'hurt', x: target.x, y: target.y })
  return true
}

function stepHero(s: Brawl, input: BrawlInput) {
  const h = s.hero
  const pressPunch = input.punch && !s.holding.punch
  const pressKick = input.kick && !s.holding.kick
  const pressJump = !!input.jump && !s.holding.jump
  s.holding = { punch: input.punch, kick: input.kick, jump: !!input.jump }
  h.invuln = Math.max(0, h.invuln - 1)
  h.flash = Math.max(0, h.flash - 1)
  h.hitClock = Math.max(0, h.hitClock - 1)
  if (h.hitClock === 0) h.hits = 0
  h.anim += 1

  if (h.state === 'dead') return
  if (h.state === 'down') {
    stepAirborne(h)
    h.timer -= 1
    if (h.timer <= 0 && h.z === 0) {
      if (h.hp <= 0) {
        h.state = 'dead'
        h.timer = 60
        return
      }
      h.state = 'getup'
      h.timer = 18
    }
    return
  }
  if (h.state === 'getup') {
    h.timer -= 1
    if (h.timer <= 0) {
      h.state = 'idle'
      h.invuln = 45
    }
    return
  }
  if (h.state === 'hurt') {
    h.timer -= 1
    if (h.timer <= 0) h.state = 'idle'
    return
  }

  const dx = (input.right ? 1 : 0) - (input.left ? 1 : 0)
  const dy = (input.down ? 1 : 0) - (input.up ? 1 : 0)

  if (h.state === 'jump') {
    h.x += h.vx
    h.vz -= 0.32
    h.z += h.vz
    if ((pressKick || pressPunch) && !h.attack) {
      h.attack = 'flying'
      h.timer = MOVES.flying[1]
      h.landed = false
      s.events.push({ type: 'swing', x: h.x, y: h.y })
    }
    if (h.attack === 'flying' && !h.landed) heroStrike(s, 'flying')
    if (h.z <= 0) {
      h.z = 0
      h.vz = 0
      h.state = 'attack'
      h.attack = null
      h.timer = 6
      s.events.push({ type: 'land', x: h.x, y: h.y })
    }
    clampHero(s)
    return
  }

  if (h.state === 'attack') {
    h.timer -= 1
    if (pressPunch && h.attack !== 'kick') h.queued = true
    if (h.attack && h.attack !== 'flying') {
      const [startup, active, recovery] = MOVES[h.attack as 'jab']
      const elapsed = startup + active + recovery - h.timer
      if (elapsed >= startup && elapsed < startup + active && !h.landed) heroStrike(s, h.attack as 'jab')
      if (h.attack === 'kick') h.x += h.face * 0.3
    }
    if (h.timer <= 0) {
      if (h.queued && h.attack !== 'kick' && h.chain < 3) {
        startMove(s, h.chain === 1 ? 'cross' : 'upper')
        return
      }
      h.state = 'idle'
      h.attack = null
      h.chain = 0
    }
    return
  }

  if (pressJump) {
    h.state = 'jump'
    h.vz = 5.2
    h.vx = dx * HERO_SPEED * 1.1
    if (dx) h.face = dx > 0 ? 1 : -1
    h.attack = null
    s.events.push({ type: 'jump', x: h.x, y: h.y })
    return
  }
  if (pressPunch) {
    h.chain = 0
    startMove(s, 'jab')
    return
  }
  if (pressKick) {
    h.chain = 0
    startMove(s, 'kick')
    return
  }

  if (dx || dy) {
    h.state = 'walk'
    if (dx) h.face = dx > 0 ? 1 : -1
    h.x += dx * HERO_SPEED
    h.y += dy * DEPTH_SPEED
  } else h.state = 'idle'
  clampHero(s)
}

function startMove(s: Brawl, move: 'jab' | 'cross' | 'upper' | 'kick') {
  const h = s.hero
  const [startup, active, recovery] = MOVES[move]
  h.state = 'attack'
  h.attack = move
  h.timer = startup + active + recovery
  h.landed = false
  h.queued = false
  h.chain += 1
  s.events.push({ type: 'swing', x: h.x, y: h.y })
}

function heroStrike(s: Brawl, move: keyof typeof MOVES) {
  const h = s.hero
  const [, , , reach, dmg] = MOVES[move]
  let hit = false
  for (const f of s.foes) {
    if (!inReach(h, f, reach)) continue
    const heavy = move === 'upper' || move === 'flying'
    if (damage(s, f, dmg, h.face, heavy)) {
      hit = true
      if (move === 'kick') f.x += h.face * 10
      if (f.hp <= 0) killed(s, f)
    }
  }
  for (const c of s.crates) {
    if (c.hp > 0 && Math.abs(c.x - (h.x + h.face * 16)) < 22 && Math.abs(c.y - h.y) < 22) {
      c.hp = 0
      hit = true
      s.food.push({ id: s.nextId++, x: c.x, y: c.y + 10, life: 900 })
      s.score += 50
      s.events.push({ type: 'crate', x: c.x, y: c.y - 10, value: 50 })
    }
  }
  if (hit) h.landed = true
}

function killed(s: Brawl, f: Fighter) {
  const points = f.kind === 'hero' ? 0 : BRAWL_STATS[f.kind].points
  s.score += points
  s.events.push({ type: 'ko', x: f.x, y: f.y - 30, value: points })
}

function stepAirborne(f: Fighter) {
  if (f.z > 0 || f.vz > 0) {
    f.vz -= 0.3
    f.z = Math.max(0, f.z + f.vz)
    f.x += f.vx
    if (f.z === 0) f.vz = 0
  } else f.vx *= 0.8
}

function clampHero(s: Brawl) {
  const h = s.hero
  const left = s.cam + 12
  const right = s.locked ? s.cam + BRAWL_W - 12 : Math.min(BRAWL_STAGES[s.stage].length - 12, s.cam + BRAWL_W - 12)
  h.x = Math.max(left, Math.min(right, h.x))
  h.y = Math.max(DEPTH_TOP, Math.min(DEPTH_BOTTOM, h.y))
}

function stepFoe(s: Brawl, f: Fighter) {
  const h = s.hero
  const stats = BRAWL_STATS[f.kind as Exclude<FighterKind, 'hero'>]
  f.flash = Math.max(0, f.flash - 1)
  f.hitClock = Math.max(0, f.hitClock - 1)
  if (f.hitClock === 0) f.hits = 0
  f.anim += 1
  f.cool = Math.max(0, f.cool - 1)
  if (f.state === 'dead') {
    f.timer -= 1
    return
  }
  if (f.state === 'down') {
    stepAirborne(f)
    f.timer -= 1
    if (f.timer <= 0 && f.z === 0) {
      if (f.hp <= 0) {
        f.state = 'dead'
        f.timer = 40
        return
      }
      f.state = 'getup'
      f.timer = 20
    }
    return
  }
  if (f.state === 'getup') {
    f.timer -= 1
    if (f.timer <= 0) {
      f.state = 'idle'
      f.cool = 30
    }
    return
  }
  if (f.state === 'hurt') {
    f.timer -= 1
    if (f.timer <= 0) {
      f.state = 'idle'
      f.cool = Math.max(f.cool, 18)
    }
    return
  }
  if (f.state === 'windup') {
    f.timer -= 1
    f.face = h.x > f.x ? 1 : -1
    if (f.timer <= 0) {
      f.state = 'attack'
      f.timer = 10
      f.landed = false
      s.events.push({ type: 'swing', x: f.x, y: f.y })
    }
    return
  }
  if (f.state === 'attack') {
    f.timer -= 1
    if (!f.landed && f.timer >= 6) {
      if (inReach(f, h, stats.reach + 2, 10) && h.state !== 'dead') {
        const heavy = f.attack === 'slam' || (f.kind === 'boss' && f.chain >= 1)
        if (damage(s, h, stats.damage, f.face, heavy)) f.landed = true
      }
    }
    if (f.timer <= 0) {
      // The boss throws a second swing straight after the first.
      if (f.kind === 'boss' && f.chain === 0 && rand(s) < 0.6) {
        f.chain = 1
        f.state = 'windup'
        f.timer = 10
        return
      }
      f.chain = 0
      f.state = 'idle'
      f.cool = 50 + Math.floor(rand(s) * 50) - s.stage * 8
    }
    return
  }

  // Approach: engaged foes go for the side they are on; others hang back.
  if (h.state === 'dead') {
    f.state = 'idle'
    return
  }
  const side = f.x < h.x ? -1 : 1
  f.side = side
  const gap = f.engaged ? stats.reach - 6 : 64 + (f.id % 3) * 14
  const tx = h.x + side * gap
  const ty = f.engaged ? h.y : h.y + ((f.id % 3) - 1) * 18
  const ddx = tx - f.x
  const ddy = ty - f.y
  const speed = stats.speed
  let moved = false
  if (Math.abs(ddx) > 2) {
    f.x += Math.sign(ddx) * Math.min(speed, Math.abs(ddx))
    moved = true
  }
  if (Math.abs(ddy) > 1) {
    f.y += Math.sign(ddy) * Math.min(speed * 0.7, Math.abs(ddy))
    moved = true
  }
  f.y = Math.max(DEPTH_TOP, Math.min(DEPTH_BOTTOM, f.y))
  f.face = h.x > f.x ? 1 : -1
  f.state = moved ? 'walk' : 'idle'
  if (f.engaged && f.cool === 0 && inReach(f, h, stats.reach, 6) && h.state !== 'down' && h.state !== 'getup') {
    f.state = 'windup'
    f.timer = stats.windup - s.stage * 2
    f.attack = f.kind === 'brute' ? 'slam' : 'swing'
  }
}

function spawnFoe(s: Brawl, kind: FighterKind) {
  const fromLeft = s.foes.length % 2 === 1 && kind !== 'boss'
  const x = fromLeft ? s.cam - 20 : s.cam + BRAWL_W + 20
  const y = DEPTH_TOP + rand(s) * (DEPTH_BOTTOM - DEPTH_TOP)
  const f = fighter(s.nextId++, kind, x, y, fromLeft ? 1 : -1)
  f.cool = 50 + Math.floor(rand(s) * 40)
  s.foes.push(f)
  if (kind === 'boss') s.events.push({ type: 'boss', x: f.x, y: f.y })
}

function stepWaves(s: Brawl) {
  const def = BRAWL_STAGES[s.stage]
  const h = s.hero
  if (!s.locked) {
    const next = def.waves[s.wave]
    // Scroll with the hero, but stop at the next fight.
    const target = h.x - BRAWL_W * 0.4
    const limit = next ? next.at : def.length - BRAWL_W
    s.cam = Math.max(s.cam, Math.min(limit, target))
    if (next && s.cam >= next.at - 0.5) {
      s.locked = true
      s.go = 0
      s.queue = [...next.foes]
    } else if (!next && h.x >= def.length - 40 && !s.clear) {
      s.clear = 1
      s.events.push({ type: 'stage', x: h.x, y: h.y, value: s.stage })
    }
    return
  }
  const alive = s.foes.filter((f) => f.state !== 'dead')
  if (s.queue.length && alive.length < 3) spawnFoe(s, s.queue.shift()!)
  if (!s.queue.length && alive.length === 0) {
    s.locked = false
    s.wave += 1
    s.go = 160
    s.events.push({ type: 'go', x: h.x, y: h.y })
  }
}

/** At most two foes swing at once; the rest circle until a slot frees up. */
function assignTokens(s: Brawl) {
  const h = s.hero
  const ready = s.foes
    .filter((f) => !busy(f) || f.state === 'hurt')
    .sort((a, b) => Math.abs(a.x - h.x) - Math.abs(b.x - h.x))
  const limit = s.stage >= 2 ? 3 : 2
  ready.forEach((f, index) => {
    f.engaged = index < limit || f.kind === 'boss'
  })
}

export function stepBrawl(state: Brawl, input: BrawlInput): Brawl {
  if (state.dead || state.won) return state
  const s = clone(state)
  s.tick += 1
  s.go = Math.max(0, s.go - 1)

  if (s.clear) {
    s.clear += 1
    s.hero.x += 1.2
    s.hero.state = 'walk'
    s.hero.face = 1
    s.hero.anim += 1
    if (s.clear > 140) {
      if (s.stage + 1 >= BRAWL_STAGES.length) {
        s.won = true
        s.events.push({ type: 'won', x: s.hero.x, y: s.hero.y })
        return s
      }
      const next = load(s.stage + 1, s.score, s.lives, s.seed)
      next.hero.hp = Math.min(HERO_HP, s.hero.hp + 40)
      next.events = [{ type: 'stage', x: next.hero.x, y: next.hero.y, value: next.stage }]
      return next
    }
    return s
  }

  stepHero(s, input)
  const h = s.hero
  if (h.state === 'dead') {
    h.timer -= 1
    if (h.timer === 59) s.events.push({ type: 'die', x: h.x, y: h.y })
    if (h.timer <= 0) {
      s.lives -= 1
      if (s.lives <= 0) {
        s.lives = 0
        s.dead = true
        return s
      }
      h.hp = HERO_HP
      h.state = 'idle'
      h.invuln = 150
      // Knock everyone back so the hero gets a breath.
      for (const f of s.foes) {
        if (f.state === 'dead') continue
        f.x += (f.x < h.x ? -1 : 1) * 40
        f.cool = 80
      }
    }
  }

  assignTokens(s)
  for (const f of s.foes) stepFoe(s, f)
  // Foes do not stack on one spot.
  for (const a of s.foes) {
    for (const b of s.foes) {
      if (a === b || a.state === 'dead' || b.state === 'dead') continue
      if (Math.abs(a.x - b.x) < 14 && Math.abs(a.y - b.y) < 6) {
        a.x += a.x < b.x ? -0.5 : 0.5
        a.y += a.y < b.y ? -0.4 : 0.4
      }
    }
  }
  s.foes = s.foes.filter((f) => !(f.state === 'dead' && f.timer <= 0))
  s.crates = s.crates.filter((c) => c.hp > 0)

  for (const item of s.food) {
    item.life -= 1
    if (h.state !== 'dead' && Math.abs(item.x - h.x) < 16 && Math.abs(item.y - h.y) < 12) {
      item.life = 0
      h.hp = Math.min(HERO_HP, h.hp + 40)
      s.score += 100
      s.events.push({ type: 'food', x: item.x, y: item.y - 10, value: 40 })
    }
  }
  s.food = s.food.filter((item) => item.life > 0)

  stepWaves(s)
  s.x = h.x
  s.hp = h.hp
  return s
}
