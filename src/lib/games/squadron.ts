/**
 * Vertical scrolling shooter. Fly a propeller plane up four stages of open
 * sea, shoot down scripted formations, bombers and gunboats, collect power-ups
 * from bombers and fully downed red squadrons, and break the boss at the end of
 * each stage. A limited evasive roll makes the plane untouchable for a moment.
 */

import { nextRandom } from './random'

export const SQUAD_W = 240
export const SQUAD_H = 320
/** How fast the sea scrolls, in logical pixels per frame. */
export const SCROLL = 0.5
export const LIFE_EVERY = 25000
export const ROLL_TIME = 56
export const MAX_ROLLS = 5

const SPEED = 2.1
const DRAG_SPEED = 3.6
const RESPAWN = 120
const DYING = 70
const CLEAR_TIME = 200
const FIRE_GAP = 7

export type SquadInput = {
  left: boolean
  right: boolean
  up: boolean
  down: boolean
  fire: boolean
  roll?: boolean
  /** A point to fly towards, from a finger dragging on the stage. */
  target?: { x: number; y: number } | null
}
export type FoeKind = 'fighter' | 'looper' | 'crosser' | 'bomber' | 'ship'
export type ItemKind = 'P' | 'E' | 'R'
export type SquadShot = { x: number; y: number; vx: number; vy: number; foe: boolean; r: number; dmg: number }
export type Bandit = {
  id: number
  kind: FoeKind
  x: number
  y: number
  vx: number
  vy: number
  hp: number
  max: number
  t: number
  mode: number
  side: 1 | -1
  cool: number
  flash: number
  /** Red squadron id, or 0. */
  group: number
  cx: number
  cy: number
  ang: number
  turn: number
  shots: number
}
export type BossPart = { dx: number; dy: number; hp: number; max: number; flash: number; cool: number }
export type Boss = {
  x: number
  y: number
  hp: number
  max: number
  t: number
  arrive: number
  parts: BossPart[]
  flash: number
  cool: number
  pattern: number
  dying: number
  w: number
  h: number
}
export type Item = { x: number; y: number; kind: ItemKind; t: number }
type Group = { id: number; total: number; killed: number; gone: number }

export type SquadEventType =
  | 'shoot'
  | 'enemyShoot'
  | 'hit'
  | 'kill'
  | 'part'
  | 'boom'
  | 'power'
  | 'roll'
  | 'die'
  | 'respawn'
  | 'oneup'
  | 'red'
  | 'boss'
  | 'bossDown'
  | 'clear'
  | 'stage'
  | 'won'
export type SquadEvent = { type: SquadEventType; x: number; y: number; value?: number; big?: boolean; item?: ItemKind }

type Wave = {
  t: number
  type: 'v' | 'loop' | 'cross' | 'bomber' | 'ship'
  x?: number
  y?: number
  n?: number
  side?: 1 | -1
  red?: boolean
}
type StageDef = { name: string; sub: string; boss: number; waves: Wave[] }

const v = (t: number, x: number, n = 3): Wave => ({ t, type: 'v', x, n })
const loop = (t: number, x: number, n = 4, red = false): Wave => ({ t, type: 'loop', x, n, red })
const cross = (t: number, side: 1 | -1, y: number, n = 4, red = false): Wave => ({ t, type: 'cross', side, y, n, red })
const bomber = (t: number, x: number): Wave => ({ t, type: 'bomber', x })
const ship = (t: number, x: number): Wave => ({ t, type: 'ship', x })

export const SQUAD_STAGES: StageDef[] = [
  {
    name: 'Open sea',
    sub: 'Clear the patrol and down the heavy bomber',
    boss: 2100,
    waves: [
      v(90, 120, 5),
      cross(240, 1, 70),
      v(370, 70),
      v(390, 170),
      loop(520, 70, 5, true),
      ship(700, 60),
      cross(740, -1, 100),
      bomber(880, 120),
      v(1080, 120, 5),
      loop(1130, 180, 3),
      cross(1300, 1, 60, 5, true),
      ship(1460, 190),
      v(1480, 80),
      loop(1640, 60, 4),
      loop(1720, 180, 4),
      bomber(1840, 90),
    ],
  },
  {
    name: 'Archipelago',
    sub: 'Gunboats hide between the islands',
    boss: 2200,
    waves: [
      ship(90, 60),
      ship(150, 180),
      v(220, 120, 5),
      loop(380, 180, 5, true),
      cross(520, -1, 80),
      ship(620, 120),
      bomber(700, 70),
      v(860, 170, 5),
      cross(980, 1, 110, 5, true),
      ship(1100, 50),
      ship(1140, 190),
      loop(1240, 60, 4),
      bomber(1400, 160),
      v(1560, 120, 5),
      cross(1700, -1, 60),
      ship(1780, 120),
      loop(1880, 180, 5),
    ],
  },
  {
    name: 'Storm front',
    sub: 'Bombers fly in pairs through the rain',
    boss: 2300,
    waves: [
      v(90, 80, 5),
      v(130, 160, 5),
      bomber(300, 70),
      bomber(340, 170),
      loop(520, 60, 5, true),
      cross(640, 1, 90, 5),
      v(800, 120, 5),
      ship(860, 190),
      bomber(980, 120),
      cross(1120, -1, 70, 5, true),
      loop(1260, 180, 5),
      loop(1300, 60, 5),
      bomber(1460, 60),
      bomber(1500, 180),
      v(1680, 120, 5),
      cross(1820, 1, 110, 5),
      ship(1900, 60),
    ],
  },
  {
    name: 'The fleet',
    sub: 'Break through to the flagship',
    boss: 2400,
    waves: [
      ship(90, 50),
      ship(110, 190),
      v(200, 120, 5),
      cross(360, -1, 70, 5, true),
      ship(480, 120),
      bomber(560, 60),
      bomber(600, 180),
      loop(760, 180, 5),
      v(900, 70, 5),
      ship(980, 190),
      ship(1000, 50),
      loop(1120, 60, 5, true),
      bomber(1280, 120),
      cross(1400, 1, 100, 5),
      v(1540, 170, 5),
      ship(1620, 120),
      loop(1760, 180, 5),
      bomber(1900, 70),
      bomber(1940, 170),
      v(2080, 120, 5),
    ],
  },
]

/** Boss turret layouts per stage, as offsets from the boss centre. */
const BOSS_PARTS: [number, number][][] = [
  [
    [-36, 4],
    [36, 4],
  ],
  [
    [-26, -6],
    [26, -6],
    [0, 16],
  ],
  [
    [-34, 2],
    [34, 2],
    [-14, 14],
    [14, 14],
  ],
  [
    [-44, 6],
    [44, 6],
    [-22, -8],
    [22, -8],
    [0, 18],
  ],
]

const FOE_SIZE: Record<FoeKind, [number, number]> = {
  fighter: [8, 7],
  looper: [8, 7],
  crosser: [8, 7],
  bomber: [24, 13],
  ship: [10, 26],
}

export const FOE_POINTS: Record<FoeKind, number> = {
  fighter: 100,
  looper: 150,
  crosser: 120,
  bomber: 1000,
  ship: 600,
}

export type Squad = {
  stage: number
  phase: 'waves' | 'boss' | 'clear'
  frame: number
  next: number
  x: number
  y: number
  bank: number
  gun: 0 | 1 | 2
  escorts: boolean
  rolls: number
  roll: number
  cool: number
  invuln: number
  dying: number
  lives: number
  score: number
  nextLife: number
  shots: SquadShot[]
  foes: Bandit[]
  items: Item[]
  boss: Boss | null
  groups: Group[]
  drops: number
  clear: number
  bonus: number
  scroll: number
  holding: { roll: boolean }
  nextId: number
  seed: number
  dead: boolean
  won: boolean
  tick: number
  events: SquadEvent[]
}

function load(stage: number, carry?: Squad): Squad {
  return {
    stage,
    phase: 'waves',
    frame: 0,
    next: 0,
    x: carry?.x ?? SQUAD_W / 2,
    y: carry?.y ?? SQUAD_H - 40,
    bank: 0,
    gun: carry?.gun ?? 0,
    escorts: carry?.escorts ?? false,
    rolls: carry?.rolls ?? 3,
    roll: 0,
    cool: 0,
    invuln: 0,
    dying: 0,
    lives: carry?.lives ?? 3,
    score: carry?.score ?? 0,
    nextLife: carry?.nextLife ?? LIFE_EVERY,
    shots: [],
    foes: [],
    items: [],
    boss: null,
    groups: [],
    drops: carry?.drops ?? 0,
    clear: 0,
    bonus: 0,
    scroll: 0,
    holding: { roll: false },
    nextId: carry?.nextId ?? 1,
    seed: carry?.seed ?? 7,
    dead: false,
    won: false,
    tick: carry?.tick ?? 0,
    events: [],
  }
}

export function freshSquadron(seed = 7, stage = 0): Squad {
  return { ...load(stage), seed }
}

function rand(s: Squad): number {
  const next = nextRandom(s.seed)
  s.seed = next.seed
  return next.value
}

function clone(state: Squad): Squad {
  return {
    ...state,
    shots: state.shots.map((shot) => ({ ...shot })),
    foes: state.foes.map((f) => ({ ...f })),
    items: state.items.map((item) => ({ ...item })),
    boss: state.boss ? { ...state.boss, parts: state.boss.parts.map((p) => ({ ...p })) } : null,
    groups: state.groups.map((g) => ({ ...g })),
    holding: { ...state.holding },
    events: [],
  }
}

/** An enemy plane or boat, for tests and spawning. */
export function makeBandit(kind: FoeKind, x: number, y: number, stage = 0, id = 1): Bandit {
  const hp = kind === 'bomber' ? 14 + stage * 4 : kind === 'ship' ? 10 + stage * 2 : 1
  return {
    id,
    kind,
    x,
    y,
    vx: 0,
    vy: kind === 'ship' ? SCROLL : kind === 'bomber' ? 0.6 : 1.5 + stage * 0.1,
    hp,
    max: hp,
    t: 0,
    mode: 0,
    side: 1,
    cool: 60,
    flash: 0,
    group: 0,
    cx: x,
    cy: y,
    ang: 0,
    turn: 120,
    shots: 0,
  }
}

/** The end-of-stage boss, waiting just above the screen. */
export function makeBoss(stage: number): Boss {
  const hp = 70 + stage * 25
  return {
    x: SQUAD_W / 2,
    y: -50,
    hp,
    max: hp,
    t: 0,
    arrive: 0,
    parts: BOSS_PARTS[stage % BOSS_PARTS.length].map(([dx, dy], i) => ({
      dx,
      dy,
      hp: 12 + stage * 3,
      max: 12 + stage * 3,
      flash: 0,
      cool: 60 + i * 17,
    })),
    flash: 0,
    cool: 90,
    pattern: 0,
    dying: 0,
    w: 40 + stage * 4,
    h: 16,
  }
}

function spawnWave(s: Squad, wave: Wave) {
  const n = wave.n ?? 1
  let group = 0
  if (wave.red) {
    group = s.nextId++
    s.groups.push({ id: group, total: n, killed: 0, gone: 0 })
  }
  const add = (f: Bandit) => {
    f.id = s.nextId++
    f.group = group
    f.cool = 50 + Math.floor(rand(s) * 90)
    s.foes.push(f)
  }
  if (wave.type === 'v') {
    for (let i = 0; i < n; i += 1) {
      const k = Math.ceil(i / 2) * (i % 2 ? -1 : 1)
      const f = makeBandit('fighter', (wave.x ?? 120) + k * 16, -12 - Math.abs(k) * 12, s.stage)
      f.side = k < 0 ? -1 : k > 0 ? 1 : rand(s) < 0.5 ? -1 : 1
      f.turn = 110 + rand(s) * 40
      add(f)
    }
  } else if (wave.type === 'loop') {
    const x = wave.x ?? 120
    for (let i = 0; i < n; i += 1) {
      const f = makeBandit('looper', x, -12 - i * 22, s.stage)
      f.side = x < SQUAD_W / 2 ? 1 : -1
      f.vy = 1.8
      add(f)
    }
  } else if (wave.type === 'cross') {
    const side = wave.side ?? 1
    for (let i = 0; i < n; i += 1) {
      const x = side > 0 ? -12 - i * 22 : SQUAD_W + 12 + i * 22
      const f = makeBandit('crosser', x, wave.y ?? 80, s.stage)
      f.side = side
      f.vx = side * (1.4 + s.stage * 0.1)
      f.vy = 0
      f.cy = wave.y ?? 80
      f.t = i * 9
      add(f)
    }
  } else {
    add(makeBandit(wave.type, wave.x ?? 120, wave.type === 'ship' ? -40 : -30, s.stage))
  }
}

function aimed(s: Squad, x: number, y: number, speed: number, spread = 0) {
  const dx = s.x - x
  const dy = s.y - y
  const angle = Math.atan2(dy, dx) + spread
  s.shots.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, foe: true, r: 2.6, dmg: 1 })
}

function bulletSpeed(s: Squad) {
  return 1.45 + s.stage * 0.18
}

function alive(s: Squad) {
  return s.dying === 0 && !s.dead
}

function stepFoe(s: Squad, f: Bandit) {
  f.t += 1
  f.flash = Math.max(0, f.flash - 1)
  const px = f.x
  const py = f.y
  switch (f.kind) {
    case 'fighter':
      f.y += f.vy
      if (f.y > f.turn) {
        f.vx = Math.max(-2, Math.min(2, f.vx + f.side * 0.06))
        f.vy = Math.max(0.9, f.vy - 0.012)
      }
      f.x += f.vx
      break
    case 'looper':
      if (f.mode === 0) {
        f.y += 1.8
        if (f.y >= 96) {
          f.mode = 1
          f.cx = f.x + f.side * 26
          f.cy = f.y
          f.ang = f.side > 0 ? Math.PI : 0
          f.turn = 0
        }
      } else if (f.mode === 1) {
        const da = 0.055 * (f.side > 0 ? -1 : 1)
        f.ang += da
        f.turn += Math.abs(da)
        f.x = f.cx + Math.cos(f.ang) * 26
        f.y = f.cy + Math.sin(f.ang) * 26
        if (f.turn >= Math.PI * 2) f.mode = 2
      } else f.y += 2.2
      f.vx = f.x - px
      f.vy = f.y - py
      break
    case 'crosser':
      f.x += f.vx
      f.y = f.cy + Math.sin(f.t * 0.05) * 12
      f.vy = f.y - py
      break
    case 'bomber':
      if (f.y < 56 && f.t < 640) f.y += 0.6
      else if (f.t < 640) f.x += Math.sin(f.t / 60) * 0.45
      else f.y += 0.6
      f.vx = f.x - px
      break
    case 'ship':
      f.y += SCROLL
      break
  }

  f.cool -= 1
  if (f.cool > 0 || !alive(s) || f.y < 8 || f.y > SQUAD_H * 0.72 || f.x < 4 || f.x > SQUAD_W - 4) return
  const speed = bulletSpeed(s)
  if (f.kind === 'bomber') {
    for (const a of [-0.28, 0, 0.28]) aimed(s, f.x, f.y + 8, speed, a)
    f.cool = 84 - s.stage * 8
  } else if (f.kind === 'ship') {
    aimed(s, f.x, f.y - 4, speed * 0.95)
    if (s.stage >= 2) aimed(s, f.x, f.y - 4, speed * 1.25)
    f.cool = 100 - s.stage * 10
  } else {
    if (f.shots >= (s.stage >= 2 ? 2 : 1) || f.y > s.y - 40) return
    aimed(s, f.x, f.y + 4, speed)
    f.shots += 1
    f.cool = 60 + Math.floor(rand(s) * 50)
  }
  s.events.push({ type: 'enemyShoot', x: f.x, y: f.y })
}

function offscreen(f: Bandit) {
  if (f.kind === 'crosser') return (f.side > 0 && f.x > SQUAD_W + 30) || (f.side < 0 && f.x < -30)
  return f.y > SQUAD_H + 40 || (f.t > 60 && (f.x < -40 || f.x > SQUAD_W + 40))
}

function drop(s: Squad, x: number, y: number, kind: ItemKind) {
  s.items.push({ x, y, kind, t: 0 })
}

function killFoe(s: Squad, f: Bandit) {
  const points = FOE_POINTS[f.kind]
  s.score += points
  const big = f.kind === 'bomber' || f.kind === 'ship'
  s.events.push({ type: 'kill', x: f.x, y: f.y, value: points, big })
  if (f.kind === 'bomber') {
    drop(s, f.x, f.y, s.drops % 2 === 0 ? 'P' : 'R')
    s.drops += 1
  } else if (f.kind === 'ship' && rand(s) < 0.35) drop(s, f.x, f.y, 'R')
  if (f.group) {
    const group = s.groups.find((g) => g.id === f.group)
    if (group) {
      group.killed += 1
      if (group.killed === group.total) {
        s.score += 500
        s.events.push({ type: 'red', x: f.x, y: f.y, value: 500 })
        drop(s, f.x, f.y, s.drops % 2 === 0 ? 'P' : 'E')
        s.drops += 1
      }
    }
  }
}

function hurtBoss(s: Squad, b: Boss, shot: SquadShot): boolean {
  for (const part of b.parts) {
    if (part.hp <= 0) continue
    if (Math.abs(shot.x - (b.x + part.dx)) < 7 && Math.abs(shot.y - (b.y + part.dy)) < 7) {
      part.hp -= shot.dmg
      part.flash = 4
      if (part.hp <= 0) {
        s.score += 500
        s.events.push({ type: 'part', x: b.x + part.dx, y: b.y + part.dy, value: 500 })
      } else s.events.push({ type: 'hit', x: shot.x, y: shot.y })
      return true
    }
  }
  if (Math.abs(shot.x - b.x) < b.w && Math.abs(shot.y - b.y) < b.h) {
    b.hp -= shot.dmg
    b.flash = 3
    s.events.push({ type: 'hit', x: shot.x, y: shot.y })
    if (b.hp <= 0) {
      const points = 5000 + s.stage * 2500
      s.score += points
      b.hp = 0
      b.dying = 1
      s.shots = s.shots.filter((other) => !other.foe)
      s.events.push({ type: 'bossDown', x: b.x, y: b.y, value: points, big: true })
    }
    return true
  }
  return false
}

function stepBoss(s: Squad, b: Boss) {
  b.t += 1
  b.flash = Math.max(0, b.flash - 1)
  for (const part of b.parts) part.flash = Math.max(0, part.flash - 1)
  if (b.dying) {
    b.dying += 1
    b.y += 0.25
    if (b.dying % 7 === 0) {
      s.events.push({
        type: 'boom',
        x: b.x + (rand(s) - 0.5) * b.w * 2,
        y: b.y + (rand(s) - 0.5) * b.h * 2,
        big: b.dying > 90,
      })
    }
    if (b.dying > 110) {
      s.events.push({ type: 'boom', x: b.x, y: b.y, big: true })
      s.boss = null
      s.phase = 'clear'
      s.clear = 0
    }
    return
  }
  const amp = SQUAD_W / 2 - b.w - 8
  b.x = SQUAD_W / 2 + Math.sin(b.t / 110) * amp
  if (!b.arrive) {
    b.y += 0.7
    if (b.y >= 62) {
      b.y = 62
      b.arrive = b.t
    }
    return
  }
  const settle = Math.min(1, (b.t - b.arrive) / 60)
  b.y = 62 + Math.sin((b.t - b.arrive) / 50) * 6 * settle
  if (!alive(s)) return
  const speed = bulletSpeed(s)
  const intact = b.parts.filter((p) => p.hp > 0)
  intact.forEach((part) => {
    part.cool -= 1
    if (part.cool > 0) return
    aimed(s, b.x + part.dx, b.y + part.dy + 4, speed)
    part.cool = 96 - s.stage * 10 + Math.floor(rand(s) * 30)
    s.events.push({ type: 'enemyShoot', x: b.x + part.dx, y: b.y + part.dy })
  })
  b.cool -= 1
  if (b.cool > 0) return
  const pattern = b.pattern % 3
  b.pattern += 1
  if (pattern === 0) {
    const count = 5 + s.stage
    for (let i = 0; i < count; i += 1) aimed(s, b.x, b.y + b.h, speed * 0.9, (i - (count - 1) / 2) * 0.16)
  } else if (pattern === 1) {
    const count = 10 + s.stage * 2
    for (let i = 0; i < count; i += 1) {
      const a = (i / count) * Math.PI * 2 + b.t * 0.05
      s.shots.push({
        x: b.x,
        y: b.y,
        vx: Math.cos(a) * speed * 0.8,
        vy: Math.sin(a) * speed * 0.8,
        foe: true,
        r: 2.6,
        dmg: 1,
      })
    }
  } else {
    for (let k = 0; k < 3 + Math.min(2, s.stage); k += 1) aimed(s, b.x, b.y + b.h, speed * (0.9 + k * 0.22))
  }
  s.events.push({ type: 'enemyShoot', x: b.x, y: b.y, big: true })
  b.cool = (intact.length ? 120 : 80) - s.stage * 10
}

function die(s: Squad) {
  s.dying = DYING
  s.lives = Math.max(0, s.lives - 1)
  s.gun = Math.max(0, s.gun - 1) as 0 | 1 | 2
  s.escorts = false
  s.roll = 0
  s.events.push({ type: 'die', x: s.x, y: s.y })
}

function stepPlayer(s: Squad, input: SquadInput) {
  const pressRoll = !!input.roll && !s.holding.roll
  s.holding.roll = !!input.roll
  s.cool = Math.max(0, s.cool - 1)
  s.invuln = Math.max(0, s.invuln - 1)
  if (s.roll > 0) s.roll -= 1
  if (s.dying > 0) {
    s.dying -= 1
    if (s.dying === 0) {
      if (s.lives <= 0) {
        s.dead = true
        return
      }
      s.x = SQUAD_W / 2
      s.y = SQUAD_H - 40
      s.invuln = RESPAWN
      s.rolls = Math.max(s.rolls, 3)
      s.events.push({ type: 'respawn', x: s.x, y: s.y })
    }
    return
  }
  let dx = (input.right ? 1 : 0) - (input.left ? 1 : 0)
  const dy = (input.down ? 1 : 0) - (input.up ? 1 : 0)
  if (input.target) {
    const tx = input.target.x - s.x
    const ty = input.target.y - s.y
    const d = Math.hypot(tx, ty)
    const step = Math.min(d, DRAG_SPEED)
    if (d > 0.5) {
      s.x += (tx / d) * step
      s.y += (ty / d) * step
    }
    dx = Math.abs(tx) > 1 ? Math.sign(tx) : 0
  } else if (dx || dy) {
    const len = Math.hypot(dx, dy)
    s.x += (dx / len) * SPEED
    s.y += (dy / len) * SPEED
  }
  s.bank += (dx - s.bank) * 0.2
  s.x = Math.max(10, Math.min(SQUAD_W - 10, s.x))
  s.y = Math.max(24, Math.min(SQUAD_H - 14, s.y))

  if (pressRoll && s.rolls > 0 && s.roll === 0) {
    s.roll = ROLL_TIME
    s.rolls -= 1
    s.events.push({ type: 'roll', x: s.x, y: s.y })
  }

  if (input.fire && s.roll === 0 && s.cool === 0 && s.phase !== 'clear') {
    s.cool = FIRE_GAP
    const shot = (x: number, y: number, vx: number, dmg = 1) =>
      s.shots.push({ x, y, vx, vy: -6.2, foe: false, r: 2, dmg })
    if (s.gun === 0) shot(s.x, s.y - 10, 0, 1.5)
    else if (s.gun === 1) {
      shot(s.x - 4, s.y - 9, 0)
      shot(s.x + 4, s.y - 9, 0)
    } else {
      shot(s.x - 4, s.y - 9, 0)
      shot(s.x + 4, s.y - 9, 0)
      shot(s.x - 6, s.y - 7, -1.1)
      shot(s.x + 6, s.y - 7, 1.1)
    }
    if (s.escorts) {
      shot(s.x - 20, s.y - 2, 0, 0.75)
      shot(s.x + 20, s.y - 2, 0, 0.75)
    }
    s.events.push({ type: 'shoot', x: s.x, y: s.y - 10, value: s.gun })
  }
}

function stepItems(s: Squad) {
  for (const item of s.items) {
    item.t += 1
    item.y += 0.5
    item.x += Math.sin(item.t / 20) * 0.4
    if (!alive(s) || Math.abs(item.x - s.x) > 13 || Math.abs(item.y - s.y) > 13) continue
    item.t = -1
    if (item.kind === 'P') {
      if (s.gun < 2) s.gun = (s.gun + 1) as 1 | 2
      else s.score += 1000
    } else if (item.kind === 'E') {
      if (s.escorts) s.score += 1000
      s.escorts = true
    } else {
      if (s.rolls >= MAX_ROLLS) s.score += 1000
      s.rolls = Math.min(MAX_ROLLS, s.rolls + 1)
    }
    s.events.push({ type: 'power', x: item.x, y: item.y, item: item.kind })
  }
  s.items = s.items.filter((item) => item.t >= 0 && item.y < SQUAD_H + 12)
}

function collide(s: Squad) {
  // Player shots against planes, boats, and the boss.
  for (const shot of s.shots) {
    if (shot.foe || shot.dmg <= 0) continue
    if (s.boss && !s.boss.dying && s.boss.arrive && hurtBoss(s, s.boss, shot)) {
      shot.dmg = 0
      continue
    }
    for (const f of s.foes) {
      if (f.hp <= 0) continue
      const [w, h] = FOE_SIZE[f.kind]
      if (Math.abs(shot.x - f.x) > w || Math.abs(shot.y - f.y) > h) continue
      f.hp -= shot.dmg
      f.flash = 4
      shot.dmg = 0
      if (f.hp <= 0) killFoe(s, f)
      else s.events.push({ type: 'hit', x: shot.x, y: shot.y })
      break
    }
  }
  s.shots = s.shots.filter((shot) => shot.foe || shot.dmg > 0)
  s.foes = s.foes.filter((f) => f.hp > 0)

  if (!alive(s) || s.roll > 0 || s.invuln > 0) return
  // The hitbox is the cockpit, much smaller than the drawn plane.
  for (const shot of s.shots) {
    if (shot.foe && Math.hypot(shot.x - s.x, shot.y - s.y) < shot.r + 2.5) {
      die(s)
      return
    }
  }
  for (const f of s.foes) {
    if (f.kind === 'ship') continue
    const [w, h] = FOE_SIZE[f.kind]
    if (Math.abs(f.x - s.x) < w * 0.75 + 3 && Math.abs(f.y - s.y) < h * 0.75 + 3) {
      die(s)
      return
    }
  }
  const b = s.boss
  if (b && !b.dying && Math.abs(b.x - s.x) < b.w * 0.8 && Math.abs(b.y - s.y) < b.h) die(s)
}

export function stepSquadron(state: Squad, input: SquadInput): Squad {
  if (state.dead || state.won) return state
  const s = clone(state)
  s.tick += 1
  s.frame += 1
  s.scroll += SCROLL

  stepPlayer(s, input)
  if (s.dead) return s

  if (s.phase === 'waves') {
    const def = SQUAD_STAGES[s.stage]
    while (s.next < def.waves.length && def.waves[s.next].t <= s.frame) {
      spawnWave(s, def.waves[s.next])
      s.next += 1
    }
    const flying = s.foes.some((f) => f.kind !== 'ship')
    if (s.frame >= def.boss && (!flying || s.frame >= def.boss + 300)) {
      s.phase = 'boss'
      s.boss = makeBoss(s.stage)
      s.events.push({ type: 'boss', x: SQUAD_W / 2, y: 0 })
    }
  }

  for (const f of s.foes) stepFoe(s, f)
  if (s.boss) stepBoss(s, s.boss)
  for (const shot of s.shots) {
    shot.x += shot.vx
    shot.y += shot.vy
  }
  s.shots = s.shots.filter((shot) => shot.y > -12 && shot.y < SQUAD_H + 12 && shot.x > -12 && shot.x < SQUAD_W + 12)
  collide(s)
  for (const f of s.foes) {
    if (!offscreen(f)) continue
    f.hp = 0
    const group = f.group ? s.groups.find((g) => g.id === f.group) : null
    if (group) group.gone += 1
  }
  s.foes = s.foes.filter((f) => f.hp > 0)
  s.groups = s.groups.filter((g) => g.killed + g.gone < g.total)
  stepItems(s)

  while (s.score >= s.nextLife) {
    s.lives += 1
    s.nextLife += LIFE_EVERY
    s.events.push({ type: 'oneup', x: s.x, y: s.y })
  }

  if (s.phase === 'clear') {
    s.clear += 1
    if (s.clear === 40) {
      s.bonus = 1000 * (s.stage + 1) + s.rolls * 300
      s.score += s.bonus
      s.events.push({ type: 'clear', x: SQUAD_W / 2, y: SQUAD_H / 2, value: s.bonus })
    }
    if (s.clear >= CLEAR_TIME && s.dying === 0) {
      if (s.stage + 1 >= SQUAD_STAGES.length) {
        s.won = true
        s.events.push({ type: 'won', x: s.x, y: s.y })
        return s
      }
      const next = load(s.stage + 1, s)
      next.events = [{ type: 'stage', x: next.x, y: next.y, value: next.stage }]
      return next
    }
  }
  return s
}
