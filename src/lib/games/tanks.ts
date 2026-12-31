/**
 * Top-down tank battle on a 13 by 13 arena. Bricks chip away a strip at a
 * time, steel stops shells until the gun is fully upgraded, water blocks
 * tanks but not shells, trees hide whatever drives under them, and ice
 * keeps a tank sliding. Each stage sends a fixed reserve of enemy tanks from
 * three gates at the top; the player guards the beacon at the bottom.
 *
 * Units: a cell is 16 units, a tank fills one cell, terrain is stored in
 * half cells (8 units), and bricks in 4-unit bits so shells can bite off
 * thin strips.
 */

import { nextRandom } from './random'

export const TANK_CELL = 16
export const TANK_N = 13
export const ARENA = TANK_CELL * TANK_N
const HALF = 26
const BITS = 52
const BIT = 4
const SIZE = 16

export type TankDir = 'up' | 'down' | 'left' | 'right'
export type TankInput = { dir: TankDir | null; fire: boolean }
export type FoeKind = 'basic' | 'fast' | 'heavy' | 'armor'
export type TankKind = 'player' | FoeKind
export type PowerKind = 'star' | 'helmet' | 'shovel' | 'clock' | 'grenade' | 'tank'

export type TankUnit = {
  id: number
  kind: TankKind
  x: number
  y: number
  dir: TankDir
  hp: number
  cool: number
  moving: boolean
  tread: number
  /** Frames of spawn sparkle left; the tank is not in play until it ends. */
  spawn: number
  shield: number
  /** A flashing carrier drops a power-up when first hit. */
  bonus: boolean
  slide: number
  turn: number
  stuck: number
  flash: number
}

export type Shell = {
  id: number
  x: number
  y: number
  dir: TankDir
  speed: number
  owner: number
  foe: boolean
  power: boolean
}
export type PowerUp = { kind: PowerKind; x: number; y: number; life: number }
export type TankEventType =
  | 'fire'
  | 'brick'
  | 'steel'
  | 'hit'
  | 'kill'
  | 'die'
  | 'respawn'
  | 'base'
  | 'spawn'
  | 'drop'
  | 'power'
  | 'cancel'
  | 'clear'
  | 'stage'
  | 'won'
export type TankEvent = { type: TankEventType; x: number; y: number; value?: number; kind?: string }

export type Tanks = {
  stage: number
  /** Brick bits, BITS x BITS, 1 = standing. */
  bricks: number[]
  /** Half-cell ground, HALF x HALF: '.', 'S' steel, '~' water, '%' trees, '=' ice. */
  ground: string[]
  player: TankUnit
  level: number
  foes: TankUnit[]
  shells: Shell[]
  powerups: PowerUp[]
  reserve: FoeKind[]
  spawned: number
  spawnClock: number
  gate: number
  respawn: number
  freeze: number
  fortify: number
  base: boolean
  kills: Record<FoeKind, number>
  score: number
  lives: number
  seed: number
  nextId: number
  clear: number
  dead: boolean
  won: boolean
  lost: '' | 'base' | 'tank'
  tick: number
  events: TankEvent[]
}

const STEP: Record<TankDir, [number, number]> = {
  up: [0, -1],
  down: [0, 1],
  left: [-1, 0],
  right: [1, 0],
}

/**
 * Cell maps. '#' brick, '-' '_' '[' ']' half bricks (top, bottom, left,
 * right), 'S' steel, '~' water, '%' trees, '=' ice. The gates, the player's
 * start and the beacon's wall are added by the loader.
 */
export const TANK_MAPS: string[][] = [
  [
    '.............',
    '..%%.....%%..',
    '.####.#.####.',
    '.....-#-.....',
    '.%%#.....#%%.',
    '...#.SSS.#...',
    '##.#.....#.##',
    '...]..#..[...',
    '.##..###..##.',
    '.#..%...%..#.',
    '.#.##...##.#.',
    '.....]...[...',
    '.............',
  ],
  [
    '.............',
    '.#.#..S..#.#.',
    '.#.#.....#.#.',
    '...%%%.%%%...',
    '.##.......##.',
    '~~~.~~~~~.~~~',
    '..#..#.#..#..',
    '..#..#.#..#..',
    '~~~.~~~~~.~~~',
    '.#...[.]...#.',
    '.#.#.....#.#.',
    '...#.....#...',
    '.............',
  ],
  [
    '.............',
    '.S.#.###.#.S.',
    '.....===.....',
    '##.=======.##',
    '...==#.#==...',
    '.#.==...==.#.',
    '.#..=.S.=..#.',
    '.#.==...==.#.',
    '...==#.#==...',
    '##.=======.##',
    '.....===.....',
    '.S.#.....#.S.',
    '.............',
  ],
  [
    '.............',
    '.SS.#####.SS.',
    '.S.........S.',
    '...#S.%.S#...',
    '.#.#..%..#.#.',
    '.#...###...#.',
    '.SS.%%#%%.SS.',
    '.....###.....',
    '.#.#.....#.#.',
    '.#.#.S.S.#.#.',
    '...#.....#...',
    '.~~.......~~.',
    '.............',
  ],
  [
    '.............',
    '%%%.##.##.%%%',
    '%S%.%%.%%.%S%',
    '%%%...#...%%%',
    '.#..%%%%%..#.',
    '.#.%%###%%.#.',
    '...%#.S.#%...',
    '.#.%%###%%.#.',
    '.#..%%%%%..#.',
    '%%%...#...%%%',
    '%#%.......%#%',
    '%%%.......%%%',
    '.............',
  ],
  [
    '.............',
    '.#S#.#.#.#S#.',
    '.#.#.#.#.#.#.',
    '.#.#SS.SS#.#.',
    '...~~...~~...',
    'S#.~~.#.~~.#S',
    '...#.###.#...',
    '.#.#..S..#.#.',
    '.#....#....#.',
    '..##.....##..',
    '.#..#.#.#..#.',
    '.#.........#.',
    '.............',
  ],
]

export const TANK_STAGE_NAMES = ['Orchard', 'Canal', 'Ice yard', 'Steel maze', 'Deep woods', 'Fortress']

/** Reserve per stage as [basic, fast, heavy, armor], and how many may be on the field at once. */
const RESERVES: Array<{ mix: [number, number, number, number]; field: number }> = [
  { mix: [14, 4, 0, 0], field: 3 },
  { mix: [10, 5, 3, 0], field: 3 },
  { mix: [8, 5, 4, 2], field: 4 },
  { mix: [6, 6, 4, 4], field: 4 },
  { mix: [4, 6, 5, 5], field: 4 },
  { mix: [2, 6, 6, 6], field: 4 },
]

export const FOE_STATS: Record<FoeKind, { speed: number; shell: number; hp: number; points: number }> = {
  basic: { speed: 0.5, shell: 2.2, hp: 1, points: 100 },
  fast: { speed: 1, shell: 2.4, hp: 1, points: 200 },
  heavy: { speed: 0.55, shell: 3.6, hp: 1, points: 300 },
  armor: { speed: 0.5, shell: 2.6, hp: 4, points: 400 },
}

const PLAYER_SPEED = 0.75
const POWERS: PowerKind[] = ['star', 'helmet', 'shovel', 'clock', 'grenade', 'tank', 'star']
export const GATES = [6 * TANK_CELL, 12 * TANK_CELL, 0]
export const PLAYER_START = { x: 4 * TANK_CELL, y: 12 * TANK_CELL }
export const BASE_AT = { x: 6 * TANK_CELL, y: 12 * TANK_CELL }
/** Half cells of the wall round the beacon. */
const WALL: Array<[number, number]> = [
  [11, 23],
  [12, 23],
  [13, 23],
  [14, 23],
  [11, 24],
  [11, 25],
  [14, 24],
  [14, 25],
]

function rand(s: Tanks): number {
  const next = nextRandom(s.seed)
  s.seed = next.seed
  return next.value
}

function setBrickHalf(bricks: number[], hx: number, hy: number, on: number) {
  for (let by = hy * 2; by < hy * 2 + 2; by += 1)
    for (let bx = hx * 2; bx < hx * 2 + 2; bx += 1) bricks[by * BITS + bx] = on
}

function buildTerrain(stage: number) {
  const map = TANK_MAPS[stage % TANK_MAPS.length]
  const bricks = new Array<number>(BITS * BITS).fill(0)
  const ground = new Array<string>(HALF * HALF).fill('.')
  map.forEach((row, r) => {
    ;[...row].forEach((ch, c) => {
      const halves: Array<[number, number]> = [
        [c * 2, r * 2],
        [c * 2 + 1, r * 2],
        [c * 2, r * 2 + 1],
        [c * 2 + 1, r * 2 + 1],
      ]
      const pick =
        ch === '-'
          ? halves.slice(0, 2)
          : ch === '_'
            ? halves.slice(2)
            : ch === '['
              ? [halves[0], halves[2]]
              : ch === ']'
                ? [halves[1], halves[3]]
                : halves
      if (ch === '#' || ch === '-' || ch === '_' || ch === '[' || ch === ']')
        for (const [hx, hy] of pick) setBrickHalf(bricks, hx, hy, 1)
      else if (ch !== '.') for (const [hx, hy] of halves) ground[hy * HALF + hx] = ch
    })
  })
  // Gates, the player's start, and the beacon's surroundings stay open.
  const open = (c: number, r: number) => {
    for (let hy = r * 2; hy < r * 2 + 2; hy += 1)
      for (let hx = c * 2; hx < c * 2 + 2; hx += 1) {
        ground[hy * HALF + hx] = '.'
        setBrickHalf(bricks, hx, hy, 0)
      }
  }
  open(0, 0)
  open(6, 0)
  open(12, 0)
  open(4, 12)
  open(8, 12)
  for (const [c, r] of [
    [5, 11],
    [6, 11],
    [7, 11],
    [5, 12],
    [6, 12],
    [7, 12],
  ])
    open(c, r)
  for (const [hx, hy] of WALL) setBrickHalf(bricks, hx, hy, 1)
  return { bricks, ground }
}

function makeTank(id: number, kind: TankKind, x: number, y: number, dir: TankDir): TankUnit {
  return {
    id,
    kind,
    x,
    y,
    dir,
    hp: kind === 'player' ? 1 : FOE_STATS[kind].hp,
    cool: 0,
    moving: false,
    tread: 0,
    spawn: 40,
    shield: kind === 'player' ? 180 : 0,
    bonus: false,
    slide: 0,
    turn: 40,
    stuck: 0,
    flash: 0,
  }
}

function buildReserve(stage: number, seed: number): { reserve: FoeKind[]; seed: number } {
  const def = RESERVES[Math.min(stage, RESERVES.length - 1)]
  const kinds: FoeKind[] = ['basic', 'fast', 'heavy', 'armor']
  const list: FoeKind[] = []
  def.mix.forEach((count, i) => {
    for (let k = 0; k < count; k += 1) list.push(kinds[i])
  })
  // Shuffle the light tanks, but keep armour toward the back of the queue.
  let s = seed
  for (let i = list.length - 1; i > 0; i -= 1) {
    const next = nextRandom(s)
    s = next.seed
    const j = Math.floor(next.value * (i + 1))
    ;[list[i], list[j]] = [list[j], list[i]]
  }
  list.sort((a, b) => (a === 'armor' ? 1 : 0) - (b === 'armor' ? 1 : 0))
  return { reserve: list, seed: s }
}

export function loadStage(stage: number, score: number, lives: number, seed: number, level = 0): Tanks {
  const { bricks, ground } = buildTerrain(stage)
  const { reserve, seed: next } = buildReserve(stage, seed)
  const player = makeTank(0, 'player', PLAYER_START.x, PLAYER_START.y, 'up')
  return {
    stage,
    bricks,
    ground,
    player,
    level,
    foes: [],
    shells: [],
    powerups: [],
    reserve,
    spawned: 0,
    spawnClock: 30,
    gate: 0,
    respawn: 0,
    freeze: 0,
    fortify: 0,
    base: true,
    kills: { basic: 0, fast: 0, heavy: 0, armor: 0 },
    score,
    lives,
    seed: next,
    nextId: 1,
    clear: 0,
    dead: false,
    won: false,
    lost: '',
    tick: 0,
    events: [],
  }
}

export function freshTanks(seed = 7, stage = 0): Tanks {
  return loadStage(stage, 0, 3, seed)
}

export function fieldLimit(stage: number): number {
  return RESERVES[Math.min(stage, RESERVES.length - 1)].field
}

/** Enemies still to beat this stage, on the field or waiting. */
export function enemiesLeft(s: Tanks): number {
  return s.reserve.length + s.foes.length
}

export function brickAt(s: Tanks, bx: number, by: number): boolean {
  if (bx < 0 || by < 0 || bx >= BITS || by >= BITS) return false
  return s.bricks[by * BITS + bx] === 1
}

export function groundAt(s: Tanks, hx: number, hy: number): string {
  if (hx < 0 || hy < 0 || hx >= HALF || hy >= HALF) return '.'
  return s.ground[hy * HALF + hx]
}

function clone(state: Tanks): Tanks {
  return {
    ...state,
    bricks: state.bricks.slice(),
    ground: state.ground.slice(),
    player: { ...state.player },
    foes: state.foes.map((f) => ({ ...f })),
    shells: state.shells.map((b) => ({ ...b })),
    powerups: state.powerups.map((p) => ({ ...p })),
    reserve: [...state.reserve],
    kills: { ...state.kills },
    events: [],
  }
}

/* ---------- Collision ---------- */

function terrainBlocks(s: Tanks, x: number, y: number, w: number, h: number): boolean {
  if (x < 0 || y < 0 || x + w > ARENA || y + h > ARENA) return true
  const x1 = x + w - 0.01
  const y1 = y + h - 0.01
  for (let by = Math.floor(y / BIT); by <= Math.floor(y1 / BIT); by += 1)
    for (let bx = Math.floor(x / BIT); bx <= Math.floor(x1 / BIT); bx += 1) if (brickAt(s, bx, by)) return true
  for (let hy = Math.floor(y / 8); hy <= Math.floor(y1 / 8); hy += 1)
    for (let hx = Math.floor(x / 8); hx <= Math.floor(x1 / 8); hx += 1) {
      const g = groundAt(s, hx, hy)
      if (g === 'S' || g === '~') return true
    }
  return false
}

function overlaps(ax: number, ay: number, bx: number, by: number, size = SIZE) {
  return ax < bx + size && ax + size > bx && ay < by + size && ay + size > by
}

function inPlay(t: TankUnit) {
  return t.spawn <= 0 && t.hp > 0
}

function tankBlocks(s: Tanks, me: TankUnit, x: number, y: number): boolean {
  if (overlaps(x, y, BASE_AT.x, BASE_AT.y)) return true
  const others = [s.player, ...s.foes]
  for (const o of others) {
    if (o === me || o.hp <= 0) continue
    if (o === s.player && s.respawn > 0) continue
    // Tanks already touching (a fresh spawn) may drive apart.
    if (overlaps(x, y, o.x, o.y) && !overlaps(me.x, me.y, o.x, o.y)) return true
  }
  return false
}

function blocked(s: Tanks, me: TankUnit, x: number, y: number) {
  return terrainBlocks(s, x, y, SIZE, SIZE) || tankBlocks(s, me, x, y)
}

function onIce(s: Tanks, t: TankUnit) {
  const hx = Math.floor((t.x + 8) / 8)
  const hy = Math.floor((t.y + 8) / 8)
  return groundAt(s, hx - 1, hy - 1) === '=' || groundAt(s, hx, hy) === '='
}

/**
 * Turning snaps the tank onto the half-cell grid across its new heading, so
 * it lines up with corridors one tank wide.
 */
function face(t: TankUnit, dir: TankDir) {
  if (dir === t.dir) return
  const vertical = dir === 'up' || dir === 'down'
  const wasVertical = t.dir === 'up' || t.dir === 'down'
  if (vertical !== wasVertical) {
    if (vertical) t.x = Math.round(t.x / 8) * 8
    else t.y = Math.round(t.y / 8) * 8
  }
  t.dir = dir
}

/** Moves up to `speed` along the heading; returns false when stopped short. */
function drive(s: Tanks, t: TankUnit, speed: number): boolean {
  const [dx, dy] = STEP[t.dir]
  let left = speed
  while (left > 0.0001) {
    const d = Math.min(0.25, left)
    const nx = t.x + dx * d
    const ny = t.y + dy * d
    if (blocked(s, t, nx, ny)) return false
    t.x = nx
    t.y = ny
    left -= d
  }
  t.tread += speed
  return true
}

/* ---------- Shells ---------- */

function shellsOf(s: Tanks, owner: number) {
  return s.shells.filter((b) => b.owner === owner).length
}

function fire(s: Tanks, t: TankUnit) {
  const player = t.kind === 'player'
  const limit = player && s.level >= 2 ? 2 : 1
  if (shellsOf(s, t.id) >= limit || t.cool > 0) return false
  const [dx, dy] = STEP[t.dir]
  const speed = player ? (s.level >= 1 ? 3.8 : 2.8) : FOE_STATS[t.kind as FoeKind].shell
  s.shells.push({
    id: s.nextId++,
    x: t.x + 8 + dx * 8,
    y: t.y + 8 + dy * 8,
    dir: t.dir,
    speed,
    owner: t.id,
    foe: !player,
    power: player && s.level >= 3,
  })
  t.cool = player ? (s.level >= 2 ? 10 : 16) : 30
  s.events.push({ type: 'fire', x: t.x + 8 + dx * 10, y: t.y + 8 + dy * 10, value: player ? 1 : 0 })
  return true
}

/** Bites a strip 16 units wide off the bricks (and steel, for a powered shell). */
function impact(s: Tanks, b: Shell): 'brick' | 'steel' | null {
  const vertical = b.dir === 'up' || b.dir === 'down'
  const [dx, dy] = STEP[b.dir]
  const lead = { x: b.x + dx * 2, y: b.y + dy * 2 }
  // What the shell's own nose touches.
  let hitBrick = false
  let hitSteel = false
  for (const off of [-1.5, 0, 1.5]) {
    const px = vertical ? lead.x + off : lead.x
    const py = vertical ? lead.y : lead.y + off
    if (brickAt(s, Math.floor(px / BIT), Math.floor(py / BIT))) hitBrick = true
    const g = groundAt(s, Math.floor(px / 8), Math.floor(py / 8))
    if (g === 'S') hitSteel = true
  }
  if (!hitBrick && !hitSteel) return null
  const depth = b.power ? 2 : 1
  const lo = (vertical ? b.x : b.y) - 8
  const hi = (vertical ? b.x : b.y) + 8
  const across0 = Math.floor(lo / BIT)
  const across1 = Math.floor((hi - 0.01) / BIT)
  const along = Math.floor((vertical ? lead.y : lead.x) / BIT)
  for (let k = 0; k < depth; k += 1) {
    const a = along + (vertical ? dy : dx) * k
    for (let c = across0; c <= across1; c += 1) {
      const bx = vertical ? c : a
      const by = vertical ? a : c
      if (bx >= 0 && by >= 0 && bx < BITS && by < BITS) s.bricks[by * BITS + bx] = 0
    }
  }
  if (hitSteel && b.power) {
    const h0 = Math.floor(lo / 8)
    const h1 = Math.floor((hi - 0.01) / 8)
    const ha = Math.floor((vertical ? lead.y : lead.x) / 8)
    for (let c = h0; c <= h1; c += 1) {
      const hx = vertical ? c : ha
      const hy = vertical ? ha : c
      if (groundAt(s, hx, hy) === 'S') s.ground[hy * HALF + hx] = '.'
    }
  }
  return hitSteel ? 'steel' : 'brick'
}

function loseBase(s: Tanks) {
  if (!s.base) return
  s.base = false
  s.lost = 'base'
  s.events.push({ type: 'base', x: BASE_AT.x + 8, y: BASE_AT.y + 8 })
}

function killFoe(s: Tanks, f: TankUnit, scored: boolean) {
  f.hp = 0
  const kind = f.kind as FoeKind
  s.kills[kind] += 1
  const points = scored ? FOE_STATS[kind].points : 0
  s.score += points
  s.events.push({ type: 'kill', x: f.x + 8, y: f.y + 8, value: points, kind })
}

function dropPower(s: Tanks) {
  const kind = POWERS[Math.floor(rand(s) * POWERS.length)]
  // Somewhere open on the middle of the arena, on the half-cell grid.
  let x = 0
  let y = 0
  for (let tries = 0; tries < 30; tries += 1) {
    x = 8 + Math.floor(rand(s) * 22) * 8
    y = 16 + Math.floor(rand(s) * 18) * 8
    if (!terrainBlocks(s, x + 2, y + 2, 12, 12)) break
  }
  s.powerups = [{ kind, x, y, life: 900 }]
  s.events.push({ type: 'drop', x: x + 8, y: y + 8, kind })
}

function hitPlayer(s: Tanks) {
  const p = s.player
  if (s.respawn > 0 || p.spawn > 0 || p.hp <= 0) return
  if (p.shield > 0) {
    s.events.push({ type: 'hit', x: p.x + 8, y: p.y + 8, value: 0 })
    return
  }
  p.hp = 0
  s.level = 0
  s.lives -= 1
  s.events.push({ type: 'die', x: p.x + 8, y: p.y + 8 })
  if (s.lives <= 0) {
    s.lives = 0
    s.lost = 'tank'
  } else s.respawn = 70
}

function stepShells(s: Tanks) {
  for (const b of s.shells) {
    const [dx, dy] = STEP[b.dir]
    let left = b.speed
    while (left > 0 && b.speed > 0) {
      const d = Math.min(1, left)
      b.x += dx * d
      b.y += dy * d
      left -= d
      if (b.x < 0 || b.y < 0 || b.x > ARENA || b.y > ARENA) {
        b.speed = 0
        if (b.owner === 0)
          s.events.push({ type: 'steel', x: Math.max(0, Math.min(ARENA, b.x)), y: Math.max(0, Math.min(ARENA, b.y)) })
        break
      }
      const hit = impact(s, b)
      if (hit) {
        b.speed = 0
        s.events.push({
          type: hit === 'steel' && !b.power ? 'steel' : 'brick',
          x: b.x,
          y: b.y,
          value: b.owner === 0 ? 1 : 0,
        })
        break
      }
      if (s.base && b.x > BASE_AT.x && b.x < BASE_AT.x + 16 && b.y > BASE_AT.y && b.y < BASE_AT.y + 16) {
        b.speed = 0
        loseBase(s)
        break
      }
      if (b.foe) {
        const p = s.player
        if (p.hp > 0 && s.respawn === 0 && p.spawn <= 0 && b.x > p.x && b.x < p.x + 16 && b.y > p.y && b.y < p.y + 16) {
          b.speed = 0
          hitPlayer(s)
          break
        }
      } else {
        for (const f of s.foes) {
          if (!inPlay(f) || !(b.x > f.x && b.x < f.x + 16 && b.y > f.y && b.y < f.y + 16)) continue
          b.speed = 0
          if (f.bonus) {
            f.bonus = false
            dropPower(s)
          }
          f.hp -= 1
          f.flash = 8
          if (f.hp <= 0) killFoe(s, f, true)
          else s.events.push({ type: 'hit', x: b.x, y: b.y, value: f.hp })
          break
        }
        if (b.speed === 0) break
      }
    }
  }
  // Shells from opposite sides cancel each other.
  for (const a of s.shells) {
    if (a.speed === 0 || a.foe) continue
    for (const b of s.shells) {
      if (b.speed === 0 || !b.foe) continue
      if (Math.abs(a.x - b.x) < 5 && Math.abs(a.y - b.y) < 5) {
        a.speed = 0
        b.speed = 0
        s.events.push({ type: 'cancel', x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
      }
    }
  }
  s.shells = s.shells.filter((b) => b.speed > 0)
}

/* ---------- Player ---------- */

function stepPlayer(s: Tanks, input: TankInput) {
  const p = s.player
  if (s.respawn > 0) {
    s.respawn -= 1
    if (s.respawn === 0) {
      s.player = makeTank(0, 'player', PLAYER_START.x, PLAYER_START.y, 'up')
      s.events.push({ type: 'respawn', x: PLAYER_START.x + 8, y: PLAYER_START.y + 8 })
    }
    return
  }
  if (p.hp <= 0) return
  p.cool = Math.max(0, p.cool - 1)
  p.shield = Math.max(0, p.shield - 1)
  if (p.spawn > 0) {
    p.spawn -= 1
    return
  }
  const ice = onIce(s, p)
  if (input.dir) {
    face(p, input.dir)
    p.moving = drive(s, p, PLAYER_SPEED)
    p.slide = ice ? 22 : 0
  } else if (p.slide > 0) {
    p.slide -= 1
    p.moving = drive(s, p, PLAYER_SPEED * 0.9)
    if (!p.moving) p.slide = 0
  } else p.moving = false
  if (input.fire) fire(s, p)
  for (const item of s.powerups) {
    if (!overlaps(p.x, p.y, item.x, item.y, 15)) continue
    item.life = 0
    collect(s, item)
  }
  s.powerups = s.powerups.filter((item) => item.life > 0)
}

function collect(s: Tanks, item: PowerUp) {
  s.score += 500
  s.events.push({ type: 'power', x: item.x + 8, y: item.y + 8, value: 500, kind: item.kind })
  switch (item.kind) {
    case 'star':
      s.level = Math.min(3, s.level + 1)
      break
    case 'helmet':
      s.player.shield = 600
      break
    case 'shovel':
      fortify(s, true)
      s.fortify = 900
      break
    case 'clock':
      s.freeze = 600
      break
    case 'grenade':
      for (const f of s.foes) if (inPlay(f)) killFoe(s, f, false)
      break
    case 'tank':
      s.lives += 1
      break
  }
}

/** Steel round the beacon while the shovel lasts; fresh bricks after. */
function fortify(s: Tanks, steel: boolean) {
  for (const [hx, hy] of WALL) {
    s.ground[hy * HALF + hx] = steel ? 'S' : '.'
    setBrickHalf(s.bricks, hx, hy, steel ? 0 : 1)
  }
}

/* ---------- Enemies ---------- */

const DIRS: TankDir[] = ['up', 'down', 'left', 'right']

function towards(f: TankUnit, x: number, y: number, r: number): TankDir {
  const dx = x - f.x
  const dy = y - f.y
  const horizontal = Math.abs(dx) > Math.abs(dy) ? r < 0.75 : r < 0.25
  if (horizontal && Math.abs(dx) > 4) return dx > 0 ? 'right' : 'left'
  return dy > 0 ? 'down' : 'up'
}

function choose(s: Tanks, f: TankUnit): TankDir {
  const p = s.player
  const heavy = f.kind === 'armor' || f.kind === 'heavy'
  const smart = Math.min(0.7, 0.22 + s.stage * 0.08 + (heavy ? 0.1 : 0))
  if (rand(s) < smart) {
    const hunt = p.hp > 0 && (f.kind === 'fast' || rand(s) < 0.55)
    const target = hunt ? p : BASE_AT
    return towards(f, target.x, target.y, rand(s))
  }
  const q = rand(s)
  return q < 0.35 ? 'down' : DIRS[Math.floor(q * 10) % 4]
}

/** Lined up with a target close enough to shoot along the heading? */
function lined(f: TankUnit, x: number, y: number) {
  const cx = x + 8
  const cy = y + 8
  const fx = f.x + 8
  const fy = f.y + 8
  if (Math.abs(cx - fx) < 7) return cy < fy ? 'up' : 'down'
  if (Math.abs(cy - fy) < 7) return cx < fx ? 'left' : 'right'
  return null
}

function stepFoe(s: Tanks, f: TankUnit) {
  f.flash = Math.max(0, f.flash - 1)
  if (f.spawn > 0) {
    f.spawn -= 1
    return
  }
  f.cool = Math.max(0, f.cool - 1)
  if (s.freeze > 0) {
    f.moving = false
    return
  }
  const stats = FOE_STATS[f.kind as FoeKind]
  f.turn -= 1
  const aligned =
    Math.abs(f.x - Math.round(f.x / 8) * 8) < stats.speed && Math.abs(f.y - Math.round(f.y / 8) * 8) < stats.speed
  if (f.turn <= 0 && aligned) {
    face(f, choose(s, f))
    f.turn = 50 + Math.floor(rand(s) * 90)
  }
  const moved = drive(s, f, stats.speed)
  f.moving = moved
  if (!moved) {
    f.stuck += 1
    // Shoot through bricks in the way, or pick another heading.
    if (f.stuck > 6) {
      if (rand(s) < 0.5) fire(s, f)
      if (aligned || f.stuck > 30) {
        face(f, choose(s, f))
        f.stuck = 0
        f.turn = 40 + Math.floor(rand(s) * 60)
      }
    }
  } else f.stuck = 0

  // Fire on sight of the player or the beacon; otherwise now and then.
  const p = s.player
  const seen = p.hp > 0 && s.respawn === 0 ? lined(f, p.x, p.y) : null
  const toBase = lined(f, BASE_AT.x, BASE_AT.y)
  const sharp = s.stage >= 2 && (f.kind === 'armor' || f.kind === 'heavy')
  if (sharp && seen && seen !== f.dir && f.cool === 0 && rand(s) < 0.05) face(f, seen)
  const chance =
    seen === f.dir ? 0.12 + s.stage * 0.02 : toBase === f.dir ? 0.012 + s.stage * 0.012 : 0.01 + s.stage * 0.003
  if (f.cool === 0 && rand(s) < chance) fire(s, f)
}

function spawnFoes(s: Tanks) {
  if (!s.reserve.length) return
  s.spawnClock -= 1
  if (s.spawnClock > 0 || s.foes.length >= fieldLimit(s.stage)) return
  for (let k = 0; k < 3; k += 1) {
    const x = GATES[(s.gate + k) % 3]
    const busy = [s.player, ...s.foes].some((t) => t.hp > 0 && overlaps(x, 0, t.x, t.y))
    if (busy) continue
    const kind = s.reserve.shift()!
    const tank = makeTank(s.nextId++, kind, x, 0, 'down')
    s.spawned += 1
    tank.bonus = s.spawned % 7 === 4
    tank.turn = 20 + Math.floor(rand(s) * 40)
    tank.cool = 30
    s.foes.push(tank)
    s.gate = (s.gate + k + 1) % 3
    s.spawnClock = Math.max(80, 170 - s.stage * 15)
    s.events.push({ type: 'spawn', x: x + 8, y: 8, kind })
    return
  }
  s.spawnClock = 10
}

export function stepTanks(state: Tanks, input: TankInput): Tanks {
  if (state.dead || state.won) return state
  const s = clone(state)
  s.tick += 1

  if (s.clear) {
    s.clear += 1
    if (s.clear === 2) s.events.push({ type: 'clear', x: ARENA / 2, y: ARENA / 2, value: s.stage })
    if (s.clear > 200) {
      if (s.stage + 1 >= TANK_MAPS.length) {
        s.won = true
        s.events.push({ type: 'won', x: ARENA / 2, y: ARENA / 2 })
        return s
      }
      const next = loadStage(s.stage + 1, s.score, s.lives, s.seed, s.level)
      next.events = [{ type: 'stage', x: ARENA / 2, y: ARENA / 2, value: next.stage }]
      return next
    }
    return s
  }

  s.freeze = Math.max(0, s.freeze - 1)
  if (s.fortify > 0) {
    s.fortify -= 1
    if (s.fortify === 0) fortify(s, false)
  }
  for (const item of s.powerups) item.life -= 1
  s.powerups = s.powerups.filter((item) => item.life > 0)

  stepPlayer(s, input)
  for (const f of s.foes) stepFoe(s, f)
  stepShells(s)
  s.foes = s.foes.filter((f) => f.hp > 0)
  spawnFoes(s)

  if (s.lost) {
    s.dead = true
    return s
  }
  if (!s.reserve.length && !s.foes.length) {
    s.clear = 1
    s.shells = []
  }
  return s
}
