/**
 * Side-scrolling run-and-gun. Fight right through three stages, aim in eight
 * directions, shoot open the flying pods for new guns, and break the
 * fortress gate at the end of each stage. One hit costs a life.
 */

import { nextRandom } from './random'

export const RAID_W = 400
export const RAID_H = 240
export const FLOOR = 196

const PW = 12
const PH = 24
const PRONE = 10
const GRAV = 0.3
const JUMP = -6.3
const SPEED = 1.55

export type RaidInput = {
  left: boolean
  right: boolean
  up?: boolean
  down?: boolean
  jump: boolean
  fire: boolean
  /** Older name for holding up. */
  aimUp?: boolean
}
export type Weapon = 'N' | 'M' | 'S' | 'L'
export type RaidBullet = {
  x: number
  y: number
  vx: number
  vy: number
  foe: boolean
  kind: 'n' | 'm' | 's' | 'l' | 'e' | 'shell'
  life: number
  hits?: number[]
}
export type FoeKind = 'runner' | 'rifle' | 'turret' | 'drone'
export type Soldier = {
  id: number
  kind: FoeKind
  x: number
  y: number
  w: number
  h: number
  vx: number
  vy: number
  hp: number
  cool: number
  face: 1 | -1
  aimX: number
  aimY: number
  grounded: boolean
  flash: number
  anim: number
  baseY: number
}
export type Pod = { id: number; x: number; y: number; baseY: number; vx: number; t: number; hp: number; weapon: Weapon }
export type Pickup = { x: number; y: number; vx: number; vy: number; weapon: Weapon; life: number }
export type BossPart = {
  kind: 'cannon' | 'core'
  x: number
  y: number
  w: number
  h: number
  hp: number
  max: number
  cool: number
  flash: number
}
export type Boss = { x: number; parts: BossPart[]; awake: boolean; dying: number }
export type Plat = { x: number; y: number; w: number; h: number }
export type Ground = { x0: number; x1: number; y: number }
export type RaidEventType =
  | 'shoot'
  | 'enemyShoot'
  | 'hit'
  | 'kill'
  | 'boom'
  | 'pod'
  | 'pickup'
  | 'jump'
  | 'die'
  | 'respawn'
  | 'oneup'
  | 'boss'
  | 'bossHit'
  | 'clear'
  | 'stage'
  | 'won'
export type RaidEvent = { type: RaidEventType; x: number; y: number; value?: number; big?: boolean }

export type Raid = {
  stage: number
  x: number
  y: number
  vx: number
  vy: number
  face: 1 | -1
  grounded: boolean
  prone: boolean
  holding: boolean
  drop: number
  stride: number
  spin: number
  aimX: number
  aimY: number
  cool: number
  weapon: Weapon
  hurt: number
  dying: number
  cam: number
  bullets: RaidBullet[]
  foes: Soldier[]
  pods: Pod[]
  pickups: Pickup[]
  boss: Boss
  spawned: number
  runnerTimer: number
  nextId: number
  score: number
  nextLife: number
  lives: number
  clear: number
  seed: number
  dead: boolean
  won: boolean
  tick: number
  events: RaidEvent[]
  ground: Ground[]
  platforms: Plat[]
  /** Kept for older callers: the current stage number, starting at 1. */
  wave: number
}

type Spawn = { x: number; kind: FoeKind | 'pod'; y?: number; weapon?: Weapon }
type StageDef = {
  name: string
  length: number
  ground: Ground[]
  ledges: Plat[]
  spawns: Spawn[]
  runnerEvery: number
  cannons: number
}

function ledge(x: number, y: number, w: number): Plat {
  return { x, y, w, h: 6 }
}

export const RAID_STAGES: StageDef[] = [
  {
    name: 'Jungle',
    length: 2600,
    ground: [
      { x0: 0, x1: 620, y: FLOOR },
      { x0: 670, x1: 1180, y: FLOOR },
      { x0: 1180, x1: 1420, y: FLOOR - 24 },
      { x0: 1470, x1: 1900, y: FLOOR },
      { x0: 1950, x1: 2600, y: FLOOR },
    ],
    ledges: [
      ledge(180, 150, 110),
      ledge(360, 120, 90),
      ledge(560, 150, 160),
      ledge(820, 140, 120),
      ledge(1000, 110, 100),
      ledge(1260, 120, 120),
      ledge(1500, 146, 140),
      ledge(1700, 116, 120),
      ledge(1900, 146, 90),
      ledge(2100, 140, 120),
    ],
    spawns: [
      { x: 300, kind: 'rifle' },
      { x: 400, kind: 'rifle', y: 120 },
      { x: 480, kind: 'pod', weapon: 'M' },
      { x: 640, kind: 'rifle', y: 150 },
      { x: 860, kind: 'turret' },
      { x: 1040, kind: 'rifle', y: 110 },
      { x: 1150, kind: 'rifle' },
      { x: 1300, kind: 'turret', y: FLOOR - 24 },
      { x: 1320, kind: 'pod', weapon: 'S' },
      { x: 1540, kind: 'rifle', y: 146 },
      { x: 1640, kind: 'rifle' },
      { x: 1760, kind: 'rifle', y: 116 },
      { x: 1860, kind: 'turret' },
      { x: 2060, kind: 'rifle' },
      { x: 2140, kind: 'rifle', y: 140 },
    ],
    runnerEvery: 110,
    cannons: 2,
  },
  {
    name: 'Base',
    length: 2800,
    ground: [
      { x0: 0, x1: 520, y: FLOOR },
      { x0: 520, x1: 770, y: FLOOR - 28 },
      { x0: 820, x1: 1100, y: FLOOR - 28 },
      { x0: 1100, x1: 1510, y: FLOOR },
      { x0: 1550, x1: 1800, y: FLOOR - 20 },
      { x0: 1850, x1: 2140, y: FLOOR },
      { x0: 2190, x1: 2800, y: FLOOR },
    ],
    ledges: [
      ledge(140, 140, 120),
      ledge(330, 110, 110),
      ledge(620, 110, 120),
      ledge(900, 100, 140),
      ledge(1180, 140, 100),
      ledge(1330, 104, 110),
      ledge(1620, 110, 120),
      ledge(1900, 140, 130),
      ledge(2060, 104, 100),
      ledge(2240, 140, 100),
    ],
    spawns: [
      { x: 260, kind: 'turret' },
      { x: 360, kind: 'rifle', y: 110 },
      { x: 420, kind: 'drone' },
      { x: 600, kind: 'rifle', y: FLOOR - 28 },
      { x: 700, kind: 'pod', weapon: 'S' },
      { x: 960, kind: 'turret', y: FLOOR - 28 },
      { x: 980, kind: 'rifle', y: 100 },
      { x: 1160, kind: 'drone' },
      { x: 1240, kind: 'rifle', y: 140 },
      { x: 1380, kind: 'turret' },
      { x: 1400, kind: 'rifle', y: 104 },
      { x: 1500, kind: 'pod', weapon: 'L' },
      { x: 1680, kind: 'rifle', y: 110 },
      { x: 1720, kind: 'drone' },
      { x: 1980, kind: 'turret' },
      { x: 2100, kind: 'rifle', y: 104 },
      { x: 2200, kind: 'drone' },
      { x: 2300, kind: 'rifle', y: 140 },
    ],
    runnerEvery: 95,
    cannons: 3,
  },
  {
    name: 'Hive',
    length: 3000,
    ground: [
      { x0: 0, x1: 410, y: FLOOR },
      { x0: 450, x1: 700, y: FLOOR - 20 },
      { x0: 750, x1: 1010, y: FLOOR },
      { x0: 1046, x1: 1300, y: FLOOR - 30 },
      { x0: 1350, x1: 1710, y: FLOOR },
      { x0: 1750, x1: 2000, y: FLOOR - 24 },
      { x0: 2050, x1: 2360, y: FLOOR },
      { x0: 2410, x1: 3000, y: FLOOR },
    ],
    ledges: [
      ledge(120, 140, 110),
      ledge(300, 110, 100),
      ledge(540, 120, 110),
      ledge(820, 136, 120),
      ledge(1120, 100, 120),
      ledge(1420, 140, 120),
      ledge(1560, 104, 100),
      ledge(1820, 110, 110),
      ledge(2120, 140, 120),
      ledge(2300, 100, 90),
      ledge(2480, 140, 110),
    ],
    spawns: [
      { x: 220, kind: 'drone' },
      { x: 300, kind: 'rifle', y: 110 },
      { x: 380, kind: 'pod', weapon: 'M' },
      { x: 560, kind: 'turret', y: FLOOR - 20 },
      { x: 600, kind: 'rifle', y: 120 },
      { x: 780, kind: 'drone' },
      { x: 900, kind: 'turret' },
      { x: 1150, kind: 'rifle', y: 100 },
      { x: 1200, kind: 'turret', y: FLOOR - 30 },
      { x: 1260, kind: 'pod', weapon: 'S' },
      { x: 1450, kind: 'drone' },
      { x: 1500, kind: 'rifle', y: 140 },
      { x: 1600, kind: 'rifle', y: 104 },
      { x: 1660, kind: 'turret' },
      { x: 1880, kind: 'rifle', y: 110 },
      { x: 1900, kind: 'drone' },
      { x: 2150, kind: 'turret' },
      { x: 2200, kind: 'pod', weapon: 'L' },
      { x: 2340, kind: 'rifle', y: 100 },
      { x: 2380, kind: 'drone' },
      { x: 2500, kind: 'rifle', y: 140 },
    ],
    runnerEvery: 80,
    cannons: 4,
  },
]

/** Kept so older code still sees a list of platforms; these are the first stage's ledges. */
export const RAID_PLATS: Plat[] = RAID_STAGES[0].ledges

function makeBoss(def: StageDef): Boss {
  const x = def.length - 84
  const parts: BossPart[] = []
  const slots = [
    { x: x - 6, y: 40 },
    { x: x - 6, y: 84 },
    { x: x + 30, y: 22 },
    { x: x - 6, y: 128 },
  ]
  for (let i = 0; i < def.cannons; i += 1) {
    parts.push({
      kind: 'cannon',
      x: slots[i].x,
      y: slots[i].y,
      w: 22,
      h: 14,
      hp: 10,
      max: 10,
      cool: 50 + i * 30,
      flash: 0,
    })
  }
  parts.push({ kind: 'core', x: x + 4, y: FLOOR - 48, w: 26, h: 34, hp: 36, max: 36, cool: 0, flash: 0 })
  return { x, parts, awake: false, dying: 0 }
}

function loadStage(stage: number, score: number, lives: number, seed: number, nextLife: number): Raid {
  const def = RAID_STAGES[stage]
  return {
    stage,
    x: 40,
    y: FLOOR - PH,
    vx: 0,
    vy: 0,
    face: 1,
    grounded: true,
    prone: false,
    holding: false,
    drop: 0,
    stride: 0,
    spin: 0,
    aimX: 1,
    aimY: 0,
    cool: 0,
    weapon: 'N',
    hurt: 90,
    dying: 0,
    cam: 0,
    bullets: [],
    foes: [],
    pods: [],
    pickups: [],
    boss: makeBoss(def),
    spawned: 0,
    runnerTimer: def.runnerEvery,
    nextId: 1,
    score,
    nextLife,
    lives,
    clear: 0,
    seed,
    dead: false,
    won: false,
    tick: 0,
    events: [],
    ground: def.ground,
    platforms: def.ledges,
    wave: stage + 1,
  }
}

export function freshRaid(seed = 7, stage = 0): Raid {
  return loadStage(stage, 0, 3, seed, 20000)
}

/** The first `count` foes of a stage, placed for tests and previews. */
export function raidWave(wave: number): Soldier[] {
  const def = RAID_STAGES[Math.max(0, Math.min(RAID_STAGES.length - 1, wave - 1))]
  const s = loadStage(0, 0, 3, 1, 20000)
  return def.spawns.filter((spawn) => spawn.kind !== 'pod').map((spawn) => makeFoe(s, spawn))
}

function rand(s: Raid): number {
  const next = nextRandom(s.seed)
  s.seed = next.seed
  return next.value
}

function overlap(ax: number, ay: number, aw: number, ah: number, bx: number, by: number, bw: number, bh: number) {
  return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by
}

function floorAt(s: Raid, x: number, w: number): number {
  let top = Infinity
  for (const g of s.ground) if (x + w > g.x0 && x < g.x1) top = Math.min(top, g.y)
  return top
}

function makeFoe(s: Raid, spawn: Spawn): Soldier {
  const id = s.nextId
  s.nextId += 1
  const base = {
    id,
    vx: 0,
    vy: 0,
    cool: 60,
    face: -1 as const,
    aimX: -1,
    aimY: 0,
    grounded: true,
    flash: 0,
    anim: 0,
  }
  if (spawn.kind === 'turret') {
    const top = spawn.y ?? floorAt(s, spawn.x, 20)
    return { ...base, kind: 'turret', x: spawn.x, y: top - 18, w: 20, h: 18, hp: 8, baseY: top - 18, cool: 70 }
  }
  if (spawn.kind === 'drone') {
    return { ...base, kind: 'drone', x: spawn.x + 120, y: 50, w: 18, h: 12, hp: 2, baseY: 50, vx: -1.2, cool: 90 }
  }
  if (spawn.kind === 'runner') {
    const top = floorAt(s, spawn.x, 12)
    return {
      ...base,
      kind: 'runner',
      x: spawn.x,
      y: (top === Infinity ? FLOOR : top) - 22,
      w: 12,
      h: 22,
      hp: 1,
      baseY: 0,
      vx: -1.3,
    }
  }
  const top = spawn.y ?? floorAt(s, spawn.x, 12)
  return { ...base, kind: 'rifle', x: spawn.x, y: top - 22, w: 12, h: 22, hp: 1, baseY: top - 22, cool: 90 }
}

const POINTS: Record<FoeKind, number> = { runner: 100, rifle: 200, turret: 500, drone: 300 }

function addScore(s: Raid, value: number) {
  s.score += value
  if (s.score >= s.nextLife) {
    s.lives += 1
    s.nextLife += s.nextLife < 50000 ? 30000 : 50000
    s.events.push({ type: 'oneup', x: s.x, y: s.y })
  }
}

/** Snaps an analogue direction to one of eight. */
function aim(dx: number, dy: number): [number, number] {
  const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4)
  return [Math.cos(angle), Math.sin(angle)]
}

export function bodyBox(s: Pick<Raid, 'x' | 'y' | 'prone' | 'grounded'>) {
  if (s.prone) return { x: s.x - 4, y: s.y + PH - PRONE, w: PW + 8, h: PRONE }
  if (!s.grounded) return { x: s.x, y: s.y + 6, w: PW, h: PH - 10 }
  return { x: s.x + 1, y: s.y + 2, w: PW - 2, h: PH - 2 }
}

export function muzzle(s: Pick<Raid, 'x' | 'y' | 'prone' | 'aimX' | 'aimY' | 'face'>) {
  if (s.prone) return { x: s.x + PW / 2 + s.face * 14, y: s.y + PH - 6 }
  return { x: s.x + PW / 2 + s.aimX * 11, y: s.y + 9 + s.aimY * 10 }
}

function fire(s: Raid) {
  const m = muzzle(s)
  const dx = s.prone ? s.face : s.aimX
  const dy = s.prone ? 0 : s.aimY
  const add = (angle: number, speed: number, kind: RaidBullet['kind'], life: number) => {
    const base = Math.atan2(dy, dx) + angle
    s.bullets.push({ x: m.x, y: m.y, vx: Math.cos(base) * speed, vy: Math.sin(base) * speed, foe: false, kind, life })
  }
  if (s.weapon === 'S') {
    for (const angle of [-0.3, -0.15, 0, 0.15, 0.3]) add(angle, 5, 's', 46)
    s.cool = 14
  } else if (s.weapon === 'L') {
    add(0, 8, 'l', 40)
    s.bullets[s.bullets.length - 1].hits = []
    s.cool = 20
  } else if (s.weapon === 'M') {
    add((rand(s) - 0.5) * 0.05, 6, 'm', 50)
    s.cool = 6
  } else {
    add(0, 5.5, 'n', 52)
    s.cool = 11
  }
  s.events.push({ type: 'shoot', x: m.x, y: m.y, value: s.weapon === 'L' ? 2 : s.weapon === 'S' ? 1 : 0 })
}

function enemyShot(s: Raid, x: number, y: number, tx: number, ty: number, speed: number) {
  const dx = tx - x
  const dy = ty - y
  const d = Math.hypot(dx, dy) || 1
  s.bullets.push({ x, y, vx: (dx / d) * speed, vy: (dy / d) * speed, foe: true, kind: 'e', life: 260 })
  s.events.push({ type: 'enemyShoot', x, y })
}

function killPlayer(s: Raid) {
  if (s.hurt > 0 || s.dying || s.clear) return
  s.dying = 1
  s.vy = -3.5
  s.vx = -s.face * 1.2
  s.events.push({ type: 'die', x: s.x + PW / 2, y: s.y + PH / 2 })
}

function stepPlayer(s: Raid, input: RaidInput) {
  const up = !!(input.up || input.aimUp)
  const down = !!input.down
  const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0)
  const pressed = input.jump && !s.holding
  s.holding = input.jump
  s.drop = Math.max(0, s.drop - 1)

  s.prone = s.grounded && down && dir === 0 && !up
  if (dir !== 0) s.face = dir > 0 ? 1 : -1
  s.vx = s.prone ? 0 : dir * SPEED

  if (pressed && s.grounded) {
    const onLedge = s.platforms.some((p) => s.x + PW > p.x && s.x < p.x + p.w && Math.abs(s.y + PH - p.y) < 1)
    if (down && onLedge) {
      s.drop = 14
      s.grounded = false
      s.y += 2
    } else {
      s.vy = JUMP
      s.grounded = false
      s.prone = false
      s.events.push({ type: 'jump', x: s.x + PW / 2, y: s.y + PH })
    }
  }

  // Aim: eight directions from the held arrows.
  if (up && dir !== 0) [s.aimX, s.aimY] = aim(dir, -1)
  else if (up) [s.aimX, s.aimY] = [0, -1]
  else if (down && !s.grounded && dir === 0) [s.aimX, s.aimY] = [0, 1]
  else if (down && dir !== 0) [s.aimX, s.aimY] = aim(dir, 1)
  else [s.aimX, s.aimY] = [s.face, 0]

  // Horizontal movement, blocked by raised ground.
  let nx = s.x + s.vx
  nx = Math.max(s.cam + 2, Math.min(s.cam + RAID_W - PW - 2, nx))
  if (!s.boss.dying) nx = Math.min(nx, s.boss.x - 30)
  for (const g of s.ground) {
    if (nx + PW > g.x0 && nx < g.x1 && s.y + PH > g.y + 2) {
      nx = s.vx > 0 ? g.x0 - PW : g.x1
    }
  }
  s.x = nx

  // Vertical movement: solid ground, and ledges you can jump up through.
  const prevBottom = s.y + PH
  s.vy = Math.min(7, s.vy + GRAV)
  s.y += s.vy
  s.grounded = false
  if (s.vy >= 0) {
    let top = Infinity
    for (const g of s.ground)
      if (s.x + PW > g.x0 && s.x < g.x1 && prevBottom <= g.y + 0.5 && s.y + PH >= g.y) top = Math.min(top, g.y)
    if (!s.drop) {
      for (const p of s.platforms) {
        if (s.x + PW > p.x && s.x < p.x + p.w && prevBottom <= p.y + 0.5 && s.y + PH >= p.y) top = Math.min(top, p.y)
      }
    }
    if (top !== Infinity) {
      s.y = top - PH
      s.vy = 0
      s.grounded = true
    }
  }
  if (!s.grounded) s.spin += 0.35 * s.face
  else s.spin = 0
  s.stride = s.grounded && s.vx !== 0 ? s.stride + 0.14 : 0
  if (s.y > RAID_H + 20) {
    s.hurt = 0
    killPlayer(s)
  }

  s.cool = Math.max(0, s.cool - 1)
  if (input.fire && s.cool === 0) fire(s)
}

function stepFoes(s: Raid) {
  const px = s.x + PW / 2
  const py = s.y + (s.prone ? PH - 6 : 10)
  for (const f of s.foes) {
    f.flash = Math.max(0, f.flash - 1)
    f.anim += 1
    const cx = f.x + f.w / 2
    const cy = f.y + f.h / 2
    if (f.kind === 'runner') {
      f.vy = Math.min(7, f.vy + GRAV)
      const prevBottom = f.y + f.h
      f.x += f.vx
      f.y += f.vy
      f.face = f.vx > 0 ? 1 : -1
      const top = floorAt(s, f.x, f.w)
      if (top !== Infinity && prevBottom <= top + 0.5 && f.y + f.h >= top) {
        f.y = top - f.h
        f.vy = 0
        f.grounded = true
        // Jump the edge of a pit about half the time.
        const ahead = floorAt(s, f.x + f.vx * 14, f.w)
        if (ahead === Infinity && f.id % 2 === 0) f.vy = -5.5
        if (ahead < top - 4) f.vy = -5
      } else f.grounded = false
      for (const g of s.ground) {
        if (f.x + f.w > g.x0 && f.x < g.x1 && f.y + f.h > g.y + 2 && f.grounded) f.vy = -5
      }
      if (f.y > RAID_H + 20) f.hp = 0
      continue
    }
    if (f.kind === 'drone') {
      f.x += f.vx
      f.y = f.baseY + Math.sin(f.anim / 22) * 26 + (py - f.baseY) * 0.2
      if (f.x < s.cam + 40 && f.vx < 0) f.vx = 1.2
      if (f.x > s.cam + RAID_W - 40 && f.vx > 0) f.vx = -1.2
      f.face = f.vx > 0 ? 1 : -1
      f.cool -= 1
      if (f.cool <= 0 && f.x > s.cam && f.x < s.cam + RAID_W) {
        enemyShot(s, cx, cy + 4, px, py, 2.1)
        f.cool = 120
      }
      continue
    }
    // Riflemen and turrets aim at the player and fire on a cooldown.
    const [ax, ay] = aim(px - cx, py - cy)
    f.aimX = ax
    f.aimY = ay
    f.face = px < cx ? -1 : 1
    const onScreen = f.x + f.w > s.cam && f.x < s.cam + RAID_W
    f.cool -= 1
    if (f.cool <= 0 && onScreen && !s.dying) {
      const speed = f.kind === 'turret' ? 2.5 : 2.2
      if (f.kind === 'turret') enemyShot(s, cx + ax * 12, cy + ay * 12 - 2, px, py, speed)
      else enemyShot(s, cx + ax * 10, f.y + 9 + ay * 8, px, py, speed)
      f.cool = (f.kind === 'turret' ? 80 : 100) - s.stage * 12 + Math.floor(rand(s) * 30)
    }
  }
}

function stepBoss(s: Raid) {
  const boss = s.boss
  if (!boss.awake) return
  if (boss.dying) {
    boss.dying += 1
    if (boss.dying % 6 === 0) {
      s.events.push({
        type: 'boom',
        x: boss.x + rand(s) * 70 - 10,
        y: 30 + rand(s) * (FLOOR - 40),
        big: boss.dying % 18 === 0,
      })
    }
    if (boss.dying === 90) {
      s.clear = 1
      s.events.push({ type: 'clear', x: s.x, y: s.y })
    }
    return
  }
  const px = s.x + PW / 2
  const py = s.y + 10
  for (const part of boss.parts) {
    part.flash = Math.max(0, part.flash - 1)
    if (part.hp <= 0 || part.kind !== 'cannon') continue
    part.cool -= 1
    if (part.cool <= 0 && !s.dying) {
      // Lobbed shells arc toward where the player stands.
      const sx = part.x
      const sy = part.y + part.h / 2
      const dx = px - sx
      const t = 60 + rand(s) * 20
      s.bullets.push({
        x: sx,
        y: sy,
        vx: dx / t,
        vy: (py - sy) / t - 0.12 * t * 0.5,
        foe: true,
        kind: 'shell',
        life: 300,
      })
      s.events.push({ type: 'enemyShoot', x: sx, y: sy })
      part.cool = 90 - s.stage * 12 + Math.floor(rand(s) * 40)
    }
  }
}

function stepBullets(s: Raid) {
  for (const b of s.bullets) {
    b.x += b.vx
    b.y += b.vy
    if (b.kind === 'shell') b.vy += 0.12
    b.life -= 1
    if (b.foe && b.y > FLOOR + 30) b.life = 0
  }
  // Player shots against foes, pods, and the boss.
  for (const b of s.bullets) {
    if (b.foe || b.life <= 0) continue
    const size = b.kind === 'l' ? 8 : 4
    for (const f of s.foes) {
      if (f.hp <= 0 || !overlap(b.x - size / 2, b.y - 2, size, 4, f.x, f.y, f.w, f.h)) continue
      if (b.hits) {
        if (b.hits.includes(f.id)) continue
        b.hits.push(f.id)
        f.hp -= 3
      } else {
        f.hp -= 1
        b.life = 0
      }
      f.flash = 6
      s.events.push({ type: 'hit', x: b.x, y: b.y })
      if (f.hp <= 0) {
        addScore(s, POINTS[f.kind])
        s.events.push({
          type: 'kill',
          x: f.x + f.w / 2,
          y: f.y + f.h / 2,
          value: POINTS[f.kind],
          big: f.kind === 'turret',
        })
      }
      if (b.life <= 0) break
    }
    if (b.life <= 0) continue
    for (const pod of s.pods) {
      if (pod.hp <= 0 || !overlap(b.x - 2, b.y - 2, 4, 4, pod.x - 10, pod.y - 6, 20, 12)) continue
      pod.hp -= 1
      if (!b.hits) b.life = 0
      if (pod.hp <= 0) {
        addScore(s, 300)
        s.pickups.push({ x: pod.x, y: pod.y, vx: 0.8, vy: -3, weapon: pod.weapon, life: 600 })
        s.events.push({ type: 'pod', x: pod.x, y: pod.y, value: 300 })
      }
    }
    if (b.life <= 0 || !s.boss.awake || s.boss.dying) continue
    for (const part of s.boss.parts) {
      if (part.hp <= 0 || !overlap(b.x - 2, b.y - 2, 4, 4, part.x, part.y, part.w, part.h)) continue
      part.hp -= b.kind === 'l' ? 3 : 1
      part.flash = 4
      b.life = 0
      s.events.push({ type: 'bossHit', x: b.x, y: b.y })
      if (part.hp <= 0) {
        addScore(s, part.kind === 'core' ? 5000 : 1000)
        s.events.push({
          type: 'kill',
          x: part.x + part.w / 2,
          y: part.y + part.h / 2,
          value: part.kind === 'core' ? 5000 : 1000,
          big: true,
        })
        if (part.kind === 'core') {
          s.boss.dying = 1
          s.bullets = s.bullets.filter((item) => !item.foe)
        }
      }
      break
    }
  }
  s.bullets = s.bullets.filter(
    (b) => b.life > 0 && b.x > s.cam - 40 && b.x < s.cam + RAID_W + 40 && b.y > -60 && b.y < RAID_H + 20,
  )
}

function spawnStuff(s: Raid) {
  const def = RAID_STAGES[s.stage]
  while (s.spawned < def.spawns.length && def.spawns[s.spawned].x < s.cam + RAID_W + 20) {
    const spawn = def.spawns[s.spawned]
    s.spawned += 1
    if (spawn.kind === 'pod') {
      s.pods.push({
        id: s.nextId++,
        x: s.cam - 10,
        y: 60,
        baseY: 60,
        vx: 1.6,
        t: 0,
        hp: 1,
        weapon: spawn.weapon ?? 'M',
      })
    } else s.foes.push(makeFoe(s, spawn))
  }
  const arena = s.cam >= def.length - RAID_W - 4
  if (!arena) {
    s.runnerTimer -= 1
    if (s.runnerTimer <= 0) {
      const fromLeft = rand(s) < 0.2 && s.cam > 40
      const x = fromLeft ? s.cam - 10 : s.cam + RAID_W + 4
      const top = floorAt(s, x, 12)
      if (top !== Infinity) {
        const foe = makeFoe(s, { x, kind: 'runner' })
        if (fromLeft) foe.vx = 1.3
        s.foes.push(foe)
      }
      s.runnerTimer = def.runnerEvery + Math.floor(rand(s) * 60)
    }
  }
}

function clone(state: Raid): Raid {
  return {
    ...state,
    bullets: state.bullets.map((b) => ({ ...b, hits: b.hits ? [...b.hits] : undefined })),
    foes: state.foes.map((f) => ({ ...f })),
    pods: state.pods.map((p) => ({ ...p })),
    pickups: state.pickups.map((p) => ({ ...p })),
    boss: { ...state.boss, parts: state.boss.parts.map((part) => ({ ...part })) },
    events: [],
  }
}

export function stepRaid(state: Raid, input: RaidInput): Raid {
  if (state.dead || state.won) return state
  const s = clone(state)
  s.tick += 1
  const def = RAID_STAGES[s.stage]

  if (s.clear) {
    s.clear += 1
    s.x += 1.4
    s.face = 1
    s.stride += 0.14
    s.bullets = []
    if (s.clear > 150) {
      if (s.stage + 1 >= RAID_STAGES.length) {
        s.won = true
        s.events.push({ type: 'won', x: s.x, y: s.y })
        return s
      }
      const next = loadStage(s.stage + 1, s.score, s.lives, s.seed, s.nextLife)
      next.events = [{ type: 'stage', x: next.x, y: next.y, value: next.stage }]
      return next
    }
    return s
  }

  if (s.dying) {
    s.dying += 1
    s.vy = Math.min(7, s.vy + 0.25)
    s.x += s.vx
    s.y = Math.min(s.y + s.vy, FLOOR - 8 + (floorAt(s, s.x, PW) === Infinity ? 60 : 0))
    if (s.dying > 80) {
      s.lives -= 1
      if (s.lives <= 0) {
        s.lives = 0
        s.dead = true
        return s
      }
      s.dying = 0
      s.weapon = 'N'
      s.hurt = 140
      s.x = s.cam + 30
      s.y = -30
      s.vy = 0
      s.vx = 0
      s.grounded = false
      // Make sure there is ground to drop onto.
      for (let tries = 0; tries < 20 && floorAt(s, s.x, PW) === Infinity; tries += 1) s.x += 20
      s.events.push({ type: 'respawn', x: s.x, y: 0 })
    }
  } else {
    stepPlayer(s, input)
  }
  s.hurt = Math.max(0, s.hurt - 1)

  // Camera scrolls forward only, and stops at the fortress.
  const limit = def.length - RAID_W
  const target = Math.min(limit, s.x - RAID_W * 0.42)
  if (target > s.cam) s.cam = Math.min(target, s.cam + 3)
  if (!s.boss.awake && s.cam >= limit - 2) {
    s.boss.awake = true
    s.events.push({ type: 'boss', x: s.boss.x, y: 80 })
  }

  spawnStuff(s)
  stepFoes(s)
  stepBoss(s)
  for (const pod of s.pods) {
    pod.t += 1
    pod.x += pod.vx
    pod.y = pod.baseY + Math.sin(pod.t / 16) * 18
  }
  s.pods = s.pods.filter((pod) => pod.hp > 0 && pod.x < s.cam + RAID_W + 30)
  for (const item of s.pickups) {
    item.vy = Math.min(5, item.vy + 0.2)
    item.x += item.vx
    item.y += item.vy
    const top = floorAt(s, item.x - 6, 12)
    if (top !== Infinity && item.y + 6 >= top && item.vy > 0) {
      item.y = top - 6
      item.vy = item.life > 520 ? -2.5 : 0
      item.vx *= 0.6
    }
    item.life -= 1
  }
  stepBullets(s)

  // Collisions with the player.
  if (!s.dying && !s.clear) {
    const body = bodyBox(s)
    for (const item of s.pickups) {
      if (item.life > 0 && overlap(body.x, body.y, body.w, body.h, item.x - 8, item.y - 6, 16, 12)) {
        item.life = 0
        s.weapon = item.weapon
        addScore(s, 1000)
        s.events.push({ type: 'pickup', x: item.x, y: item.y, value: 1000 })
      }
    }
    if (s.hurt === 0) {
      const shot = s.bullets.find((b) => b.foe && overlap(b.x - 2, b.y - 2, 4, 4, body.x, body.y, body.w, body.h))
      const touched = s.foes.some(
        (f) =>
          f.hp > 0 &&
          f.kind !== 'turret' &&
          overlap(body.x, body.y, body.w, body.h, f.x + 2, f.y + 2, f.w - 4, f.h - 4),
      )
      if (shot || touched) {
        if (shot) shot.life = 0
        killPlayer(s)
      }
    }
  }
  s.pickups = s.pickups.filter((item) => item.life > 0 && item.y < RAID_H + 20)
  s.foes = s.foes.filter((f) => f.hp > 0 && f.x > s.cam - 80 && f.x < s.cam + RAID_W + 200 && f.y < RAID_H + 30)
  s.bullets = s.bullets.filter((b) => b.life > 0)
  return s
}

export const RAID_BODY = { w: PW, h: PH }
