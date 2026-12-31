/**
 * Side-scrolling platformer. Run, jump, stomp, bump blocks from below, and
 * slide down the flagpole at the end of each of four stages.
 *
 * Physics run per 60 Hz frame. The jump is variable (holding it keeps the
 * low "rising" gravity), with coyote time after leaving a ledge and a short
 * input buffer before landing, so jumps feel generous rather than exact.
 */

export const TILE = 16
export const LEDGE_W = 384
export const LEDGE_H = 240
export const LEDGE_ROWS = 15
const PW = 12
const PH = 15
const FW = 14
const FH = 14

const RISE_GRAV = 0.3
const FALL_GRAV = 0.75
const MAX_FALL = 6
const WALK = 1.7
const RUN = 2.8
const JUMP = 5.4
const COYOTE = 6
const BUFFER = 8
const TIME = 300
const CLOCK = 24

export type LedgeInput = { left: boolean; right: boolean; jump: boolean; run?: boolean }
export type FoeKind = 'walker' | 'shell' | 'spiny'
export type Walker = {
  id: number
  kind: FoeKind
  x: number
  y: number
  vx: number
  vy: number
  alive: boolean
  awake: boolean
  /** 0 walking, 1 still shell, 2 sliding shell. */
  shell: 0 | 1 | 2
  /** Frames left on a squashed or knocked-out body before it is removed. */
  gone: number
  /** True when knocked out (flipped, falling off screen). */
  flipped: boolean
  combo: number
  grace: number
}
export type ItemKind = 'pop' | 'power' | 'life'
export type Item = { kind: ItemKind; x: number; y: number; vx: number; vy: number; life: number; rise: number }
export type FireBar = { x: number; y: number; angle: number; speed: number; length: number }
export type Bump = { tx: number; ty: number; t: number }
export type LedgeEventType =
  | 'jump'
  | 'coin'
  | 'stomp'
  | 'kick'
  | 'bump'
  | 'break'
  | 'sprout'
  | 'power'
  | 'shrink'
  | 'oneup'
  | 'die'
  | 'flag'
  | 'tally'
  | 'stage'
  | 'won'
  | 'hurry'
  | 'checkpoint'
export type LedgeEvent = { type: LedgeEventType; x: number; y: number; value?: number }

export type Ledge = {
  level: number
  rows: string[]
  x: number
  y: number
  vx: number
  vy: number
  face: 1 | -1
  grounded: boolean
  coyote: number
  buffer: number
  holding: boolean
  skid: boolean
  stride: number
  power: boolean
  invuln: number
  enemies: Walker[]
  items: Item[]
  bars: FireBar[]
  bumps: Bump[]
  coins: number
  score: number
  lives: number
  time: number
  clock: number
  combo: number
  checkpoint: boolean
  /** Frames into the death animation, 0 while alive. */
  dying: number
  /** Frames into the end-of-stage sequence, 0 while playing. */
  goal: number
  flagY: number
  hidden: boolean
  dead: boolean
  won: boolean
  tick: number
  events: LedgeEvent[]
}

const SOLID = new Set(['#', '=', 'B', '?', 'U', 'L', 'X', 'T', 't', 'I', 'i', 'R', 'F'])

export function isSolid(ch: string | undefined): boolean {
  return ch !== undefined && SOLID.has(ch)
}

type Painter = {
  set: (x: number, y: number, ch: string) => void
  gap: (x0: number, x1: number, fill?: string) => void
  row: (x: number, y: number, chars: string) => void
  pipe: (x: number, h: number) => void
  stairs: (x: number, n: number, dir: 1 | -1, ch?: string) => void
  fill: (x0: number, x1: number, y0: number, y1: number, ch: string) => void
  coins: (x0: number, x1: number, y: number) => void
}

function build(width: number, ground: string, paint: (p: Painter) => void): string[] {
  const rows = Array.from({ length: LEDGE_ROWS }, () => ' '.repeat(width).split(''))
  const set = (x: number, y: number, ch: string) => {
    if (x < 0 || y < 0 || y >= LEDGE_ROWS || x >= width) return
    rows[y][x] = ch
  }
  const fill = (x0: number, x1: number, y0: number, y1: number, ch: string) => {
    for (let y = y0; y <= y1; y += 1) for (let x = x0; x <= x1; x += 1) set(x, y, ch)
  }
  fill(0, width - 1, 13, 14, ground)
  const painter: Painter = {
    set,
    fill,
    gap: (x0, x1, with_ = ' ') => fill(x0, x1, 13, 14, with_),
    row: (x, y, chars) => [...chars].forEach((ch, i) => ch !== '.' && set(x + i, y, ch)),
    pipe: (x, h) => {
      for (let i = 0; i < h; i += 1) {
        const y = 12 - i
        const top = i === h - 1
        set(x, y, top ? 'T' : 'I')
        set(x + 1, y, top ? 't' : 'i')
      }
    },
    stairs: (x, n, dir, ch = '=') => {
      for (let i = 0; i < n; i += 1) {
        const col = dir > 0 ? x + i : x + i
        const height = dir > 0 ? i + 1 : n - i
        for (let k = 0; k < height; k += 1) set(col, 12 - k, ch)
      }
    },
    coins: (x0, x1, y) => {
      for (let x = x0; x <= x1; x += 1) set(x, y, 'o')
    },
  }
  set(3, 12, 'P')
  paint(painter)
  return rows.map((row) => row.join(''))
}

function finish(p: Painter, x: number) {
  p.stairs(x, 8, 1)
  p.fill(x + 8, x + 8, 5, 12, '=')
  p.set(x + 12, 12, 'F')
  p.set(x + 16, 12, 'C')
}

export const LEDGE_NAMES = ['Meadow', 'Undercroft', 'Treetops', 'The keep']

export const LEDGE_LEVELS: string[][] = [
  build(208, '#', (p) => {
    p.row(10, 9, '??')
    p.set(15, 12, 'E')
    p.coins(19, 21, 10)
    p.pipe(24, 2)
    p.row(29, 9, 'BBUBB')
    p.coins(30, 32, 7)
    p.set(32, 12, 'E')
    p.set(34, 12, 'E')
    p.gap(39, 40)
    p.coins(38, 41, 9)
    p.pipe(44, 3)
    p.set(48, 12, 'K')
    p.row(52, 9, 'B?B')
    p.set(53, 5, 'L')
    p.set(58, 12, 'M')
    p.stairs(60, 3, 1)
    p.fill(63, 70, 10, 12, '=')
    p.coins(64, 69, 8)
    p.set(67, 9, 'E')
    p.gap(71, 73)
    p.row(78, 9, '?B?B?')
    p.set(81, 12, 'E')
    p.set(84, 12, 'E')
    p.pipe(88, 2)
    p.coins(90, 92, 9)
    p.set(91, 12, 'E')
    p.pipe(94, 3)
    p.gap(99, 101)
    p.row(104, 8, 'BBBBBB')
    p.coins(104, 109, 6)
    p.set(106, 12, 'K')
    p.stairs(114, 3, 1)
    p.gap(117, 119)
    p.stairs(120, 3, -1)
    p.row(127, 9, 'B?BUB')
    p.set(129, 12, 'E')
    p.set(131, 12, 'E')
    p.pipe(136, 2)
    p.set(140, 12, 'Z')
    p.row(144, 9, '??')
    p.coins(150, 154, 10)
    p.gap(158, 160)
    p.pipe(165, 2)
    p.row(168, 9, 'B?B')
    p.set(172, 12, 'E')
    p.set(174, 12, 'E')
    finish(p, 180)
  }),
  build(190, '=', (p) => {
    p.fill(8, 160, 1, 2, 'B')
    p.fill(0, 0, 0, 12, '=')
    p.row(12, 9, 'B?BUB')
    p.set(18, 12, 'E')
    p.set(20, 12, 'E')
    p.fill(26, 27, 11, 12, '=')
    p.fill(30, 31, 10, 12, '=')
    p.coins(29, 31, 8)
    p.set(34, 12, 'K')
    p.fill(36, 37, 10, 12, '=')
    p.fill(40, 41, 12, 12, '=')
    p.fill(46, 52, 7, 7, 'B')
    p.coins(46, 52, 6)
    p.row(46, 9, 'BBLBB')
    p.set(48, 12, 'E')
    p.set(50, 12, 'E')
    p.gap(55, 57)
    p.fill(60, 61, 3, 9, 'B')
    p.coins(62, 66, 10)
    p.fill(62, 67, 7, 7, 'B')
    p.set(64, 12, 'Z')
    p.set(70, 6, 'M')
    p.gap(72, 74)
    p.fill(76, 79, 9, 9, 'B')
    p.set(77, 9, 'U')
    p.set(80, 12, 'E')
    p.set(83, 12, 'E')
    p.set(86, 12, 'E')
    p.pipe(90, 3)
    p.pipe(98, 3)
    p.fill(96, 97, 12, 12, '=')
    p.set(104, 12, 'K')
    p.pipe(108, 2)
    p.gap(112, 114)
    p.fill(117, 124, 5, 6, 'B')
    p.coins(117, 124, 4)
    p.row(117, 9, 'B?B?B')
    p.set(122, 12, 'Z')
    p.set(126, 12, 'E')
    p.gap(130, 132)
    p.stairs(134, 4, 1)
    p.set(140, 12, 'K')
    p.set(144, 12, 'Z')
    p.gap(147, 149)
    p.row(150, 9, '?B?')
    p.pipe(156, 3)
    finish(p, 165)
  }),
  build(210, '#', (p) => {
    const tree = (x0: number, x1: number, y: number) => p.fill(x0, x1, y, y, '-')
    p.gap(14, 180)
    tree(14, 18, 11)
    tree(21, 26, 9)
    p.coins(22, 25, 7)
    tree(29, 33, 11)
    p.set(31, 10, 'K')
    tree(36, 40, 8)
    p.row(37, 4, '?U?')
    tree(44, 49, 10)
    p.set(47, 9, 'E')
    tree(52, 55, 12)
    tree(57, 61, 9)
    p.coins(57, 61, 7)
    tree(65, 70, 11)
    p.set(68, 10, 'K')
    p.set(68, 9, 'M')
    tree(73, 77, 8)
    tree(80, 84, 10)
    tree(86, 92, 11)
    p.set(89, 10, 'E')
    p.set(91, 10, 'E')
    tree(95, 99, 8)
    p.set(97, 4, 'L')
    tree(103, 106, 10)
    p.coins(108, 110, 8)
    tree(112, 117, 11)
    p.set(115, 10, 'K')
    tree(120, 123, 9)
    tree(126, 131, 7)
    p.set(129, 6, 'E')
    tree(134, 137, 10)
    tree(140, 146, 12)
    p.set(144, 11, 'K')
    tree(149, 153, 10)
    p.coins(150, 152, 8)
    tree(156, 160, 8)
    tree(164, 168, 11)
    tree(171, 175, 9)
    tree(178, 181, 11)
    finish(p, 184)
  }),
  build(184, '=', (p) => {
    p.fill(0, 183, 0, 1, '=')
    p.fill(6, 40, 2, 2, '=')
    p.gap(14, 16, '~')
    p.fill(20, 21, 11, 12, '=')
    p.set(26, 10, 'R')
    p.gap(30, 33, '~')
    p.fill(34, 37, 12, 12, '=')
    p.set(40, 12, 'Z')
    p.set(46, 10, 'R')
    p.row(52, 9, '?U?')
    p.gap(56, 59, '~')
    p.fill(62, 63, 11, 12, '=')
    p.set(68, 12, 'E')
    p.set(70, 12, 'Z')
    p.set(74, 6, 'M')
    p.set(78, 10, 'R')
    p.gap(82, 85, '~')
    p.fill(86, 89, 9, 9, '=')
    p.gap(90, 93, '~')
    p.set(98, 12, 'K')
    p.fill(102, 140, 2, 4, '=')
    p.set(106, 10, 'R')
    p.coins(110, 114, 10)
    p.set(116, 12, 'Z')
    p.set(120, 12, 'E')
    p.gap(124, 127, '~')
    p.set(132, 10, 'R')
    p.set(138, 12, 'Z')
    p.row(142, 8, 'L')
    p.gap(146, 149, '~')
    p.fill(150, 151, 10, 12, '=')
    finish(p, 156)
  }),
]

function tileAt(rows: string[], tx: number, ty: number): string {
  if (ty < 0) return ' '
  if (ty >= rows.length) return ' '
  if (tx < 0 || tx >= rows[0].length) return '#'
  return rows[ty][tx]
}

function blocks(rows: string[], x: number, y: number, w: number, h: number): boolean {
  const x0 = Math.floor(x / TILE)
  const x1 = Math.floor((x + w - 0.01) / TILE)
  const y0 = Math.floor(y / TILE)
  const y1 = Math.floor((y + h - 0.01) / TILE)
  for (let ty = y0; ty <= y1; ty += 1)
    for (let tx = x0; tx <= x1; tx += 1) if (isSolid(tileAt(rows, tx, ty))) return true
  return false
}

function overlap(ax: number, ay: number, aw: number, ah: number, bx: number, by: number, bw: number, bh: number) {
  return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by
}

function setTile(rows: string[], tx: number, ty: number, ch: string): string[] {
  const next = rows.slice()
  next[ty] = next[ty].slice(0, tx) + ch + next[ty].slice(tx + 1)
  return next
}

/** The flagpole column, in tiles, or -1. */
export function poleOf(rows: string[]): { tx: number; ty: number } {
  for (let ty = 0; ty < rows.length; ty += 1) {
    const tx = rows[ty].indexOf('F')
    if (tx >= 0) return { tx, ty }
  }
  return { tx: -1, ty: -1 }
}

export const POLE_TILES = 9

function startOf(rows: string[], checkpoint: boolean) {
  let x = TILE * 3
  let y = TILE * 12
  rows.forEach((row, ty) => {
    const p = row.indexOf('P')
    if (p >= 0) {
      x = p * TILE + 2
      y = ty * TILE + TILE - PH
    }
  })
  if (checkpoint) {
    rows.forEach((row) => {
      const m = row.indexOf('M')
      if (m >= 0) {
        x = m * TILE + 2
        // Drop onto the highest solid ground below the marker column.
        for (let ty = 0; ty < rows.length; ty += 1) {
          const ch = tileAt(rows, m, ty)
          if (isSolid(ch) || ch === '-') {
            const above = tileAt(rows, m, ty - 1)
            if (!isSolid(above) && ty * TILE > 40) {
              y = ty * TILE - PH
              break
            }
          }
        }
      }
    })
  }
  return { x, y }
}

export function makeLedge(
  source: string[],
  level: number,
  score: number,
  lives: number,
  extra: { coins?: number; power?: boolean; checkpoint?: boolean } = {},
): Ledge {
  const enemies: Walker[] = []
  const bars: FireBar[] = []
  let rows = source.slice()
  rows.forEach((row, ty) => {
    ;[...row].forEach((ch, tx) => {
      if (ch === 'E' || ch === 'K' || ch === 'Z') {
        enemies.push({
          id: enemies.length,
          kind: ch === 'E' ? 'walker' : ch === 'K' ? 'shell' : 'spiny',
          x: tx * TILE + 1,
          y: ty * TILE + TILE - FH,
          vx: -0.5,
          vy: 0,
          alive: true,
          awake: false,
          shell: 0,
          gone: 0,
          flipped: false,
          combo: 0,
          grace: 0,
        })
      }
      if (ch === 'R') {
        bars.push({
          x: tx * TILE + TILE / 2,
          y: ty * TILE + TILE / 2,
          angle: (tx * 0.7) % (Math.PI * 2),
          speed: tx % 2 ? 0.028 : -0.028,
          length: 5,
        })
      }
    })
  })
  rows = rows.map((row) => row.replace(/[EKZPM]/g, ' '))
  const checkpoint = !!extra.checkpoint
  const start = startOf(source, checkpoint)
  return {
    level,
    rows,
    x: start.x,
    y: start.y,
    vx: 0,
    vy: 0,
    face: 1,
    grounded: true,
    coyote: COYOTE,
    buffer: 0,
    holding: false,
    skid: false,
    stride: 0,
    power: !!extra.power,
    invuln: 0,
    enemies,
    items: [],
    bars,
    bumps: [],
    coins: extra.coins ?? 0,
    score,
    lives,
    time: TIME,
    clock: 0,
    combo: 0,
    checkpoint,
    dying: 0,
    goal: 0,
    flagY: 0,
    hidden: false,
    dead: false,
    won: false,
    tick: 0,
    events: [],
  }
}

export function freshLedge(level = 0): Ledge {
  return makeLedge(LEDGE_LEVELS[level], level, 0, 3)
}

const STOMP_POINTS = [100, 200, 400, 800, 1000, 2000, 4000, 8000]

function award(s: Ledge, combo: number, x: number, y: number): number {
  if (combo >= STOMP_POINTS.length) {
    s.lives += 1
    s.events.push({ type: 'oneup', x, y })
    return combo + 1
  }
  const value = STOMP_POINTS[combo]
  s.score += value
  s.events.push({ type: 'stomp', x, y, value })
  return combo + 1
}

function addCoin(s: Ledge, x: number, y: number) {
  s.coins += 1
  s.score += 200
  s.events.push({ type: 'coin', x, y, value: 200 })
  if (s.coins >= 100) {
    s.coins -= 100
    s.lives += 1
    s.events.push({ type: 'oneup', x, y })
  }
}

function hurt(s: Ledge) {
  if (s.invuln > 0 || s.dying || s.goal) return
  if (s.power) {
    s.power = false
    s.invuln = 110
    s.events.push({ type: 'shrink', x: s.x + PW / 2, y: s.y })
    return
  }
  die(s)
}

function die(s: Ledge) {
  if (s.dying) return
  s.dying = 1
  s.vx = 0
  s.vy = -5.2
  s.power = false
  s.events.push({ type: 'die', x: s.x + PW / 2, y: s.y })
}

/** Bumps a block from below: coins, power-ups, broken bricks, and knocked foes. */
function bump(s: Ledge, tx: number, ty: number) {
  const ch = tileAt(s.rows, tx, ty)
  const cx = tx * TILE + TILE / 2
  const cy = ty * TILE
  s.events.push({ type: 'bump', x: cx, y: cy })
  if (ch === '?' || ch === 'U' || ch === 'L') {
    s.rows = setTile(s.rows, tx, ty, 'X')
    s.bumps.push({ tx, ty, t: 10 })
    if (ch === '?') {
      addCoin(s, cx, cy - 8)
      s.items.push({ kind: 'pop', x: cx - 4, y: cy - 12, vx: 0, vy: -4.5, life: 34, rise: 0 })
    } else {
      s.items.push({ kind: ch === 'U' ? 'power' : 'life', x: tx * TILE + 1, y: cy, vx: 0, vy: 0, life: 900, rise: 16 })
      s.events.push({ type: 'sprout', x: cx, y: cy })
    }
  } else if (ch === 'B') {
    if (s.power) {
      s.rows = setTile(s.rows, tx, ty, ' ')
      s.score += 50
      s.events.push({ type: 'break', x: cx, y: cy + TILE / 2 })
    } else s.bumps.push({ tx, ty, t: 10 })
  }
  // Knock out anything standing on the bumped block.
  for (const foe of s.enemies) {
    if (!foe.alive || foe.flipped) continue
    if (overlap(foe.x, foe.y, FW, FH + 2, tx * TILE, cy - 2, TILE, 4)) knockOut(s, foe, foe.x < cx ? -1 : 1)
  }
  for (const item of s.items) {
    if (item.kind !== 'pop' && item.rise <= 0 && overlap(item.x, item.y, 14, 14, tx * TILE, cy - 4, TILE, 6)) {
      item.vy = -4
      item.vx = item.x + 7 < cx ? -Math.abs(item.vx || 1) : Math.abs(item.vx || 1)
    }
  }
}

function knockOut(s: Ledge, foe: Walker, dir: number, points = 100) {
  foe.flipped = true
  foe.vy = -3.5
  foe.vx = dir * 1.2
  foe.gone = 70
  if (!points) return
  s.score += points
  s.events.push({ type: 'kick', x: foe.x + FW / 2, y: foe.y, value: points })
}

function moveBody(rows: string[], x: number, y: number, w: number, h: number, vx: number, vy: number) {
  let hitX = false
  let hitY = false
  let grounded = false
  let nx = x + vx
  if (blocks(rows, nx, y, w, h)) {
    nx = vx > 0 ? Math.floor((nx + w) / TILE) * TILE - w : (Math.floor(nx / TILE) + 1) * TILE
    hitX = true
  }
  let ny = y + vy
  if (vy >= 0) {
    const landed = landing(rows, nx, w, y + h, ny + h)
    if (landed !== null) {
      ny = landed - h
      grounded = true
      hitY = true
    }
  } else if (blocks(rows, nx, ny, w, h)) {
    ny = (Math.floor(ny / TILE) + 1) * TILE
    hitY = true
  }
  return { x: nx, y: ny, hitX, hitY, grounded }
}

/** The top of the first floor crossed while falling from `prevBottom` to `bottom`, or null. */
function landing(rows: string[], x: number, w: number, prevBottom: number, bottom: number): number | null {
  const ty = Math.floor((bottom - 0.01) / TILE)
  const top = ty * TILE
  for (let tx = Math.floor(x / TILE); tx <= Math.floor((x + w - 0.01) / TILE); tx += 1) {
    const ch = tileAt(rows, tx, ty)
    if (isSolid(ch) || (ch === '-' && prevBottom <= top + 0.5)) return top
  }
  return null
}

function stepFoes(s: Ledge) {
  const rows = s.rows
  for (const foe of s.enemies) {
    if (!foe.alive) continue
    if (!foe.awake && foe.x - s.x < LEDGE_W * 0.75) foe.awake = true
    if (!foe.awake) continue
    foe.grace = Math.max(0, foe.grace - 1)
    if (foe.flipped) {
      foe.vy = Math.min(MAX_FALL, foe.vy + 0.25)
      foe.x += foe.vx
      foe.y += foe.vy
      foe.gone -= 1
      if (foe.gone <= 0 || foe.y > rows.length * TILE + 32) foe.alive = false
      continue
    }
    if (foe.gone > 0) {
      foe.gone -= 1
      if (foe.gone <= 0) foe.alive = false
      continue
    }
    const speed = foe.shell === 2 ? Math.sign(foe.vx) * 3.4 : foe.shell === 1 ? 0 : foe.vx
    foe.vy = Math.min(MAX_FALL, foe.vy + 0.3)
    const moved = moveBody(rows, foe.x, foe.y, FW, FH, speed, foe.vy)
    foe.x = moved.x
    foe.y = moved.y
    if (moved.hitY) foe.vy = 0
    if (moved.hitX) {
      foe.vx = -foe.vx
      if (foe.shell === 2) s.events.push({ type: 'bump', x: foe.x, y: foe.y })
    }
    // Shellbacks walking on a ledge turn around instead of falling off.
    if (foe.kind === 'shell' && foe.shell === 0 && moved.grounded) {
      const ahead = foe.vx > 0 ? foe.x + FW + 1 : foe.x - 1
      const below = tileAt(rows, Math.floor(ahead / TILE), Math.floor((foe.y + FH + 2) / TILE))
      if (!isSolid(below) && below !== '-') foe.vx = -foe.vx
    }
    if (foe.y > rows.length * TILE + 16) foe.alive = false
  }
  // A sliding shell knocks out whatever it meets; walkers turn at each other.
  for (const a of s.enemies) {
    if (!a.alive || a.flipped || a.gone || !a.awake) continue
    for (const b of s.enemies) {
      if (a === b || !b.alive || b.flipped || b.gone || !b.awake) continue
      if (!overlap(a.x, a.y, FW, FH, b.x, b.y, FW, FH)) continue
      if (a.shell === 2) {
        a.combo = award(s, a.combo, b.x + FW / 2, b.y)
        knockOut(s, b, Math.sign(a.vx) || 1, 0)
      } else if (a.shell === 0 && b.shell === 0 && a.x < b.x) {
        a.vx = -Math.abs(a.vx)
        b.vx = Math.abs(b.vx)
      }
    }
  }
}

function stepItems(s: Ledge) {
  for (const item of s.items) {
    item.life -= 1
    if (item.kind === 'pop') {
      item.y += item.vy
      item.vy += 0.3
      continue
    }
    if (item.rise > 0) {
      item.rise -= 0.5
      item.y -= 0.5
      if (item.rise <= 0) item.vx = 1
      continue
    }
    item.vy = Math.min(MAX_FALL, item.vy + 0.3)
    const moved = moveBody(s.rows, item.x, item.y, 14, 14, item.vx, item.vy)
    item.x = moved.x
    item.y = moved.y
    if (moved.hitY) item.vy = 0
    if (moved.hitX) item.vx = -item.vx
    if (item.y > s.rows.length * TILE) item.life = 0
  }
  s.items = s.items.filter((item) => item.life > 0)
}

function barPoints(bar: FireBar) {
  const points: { x: number; y: number }[] = []
  for (let i = 0; i < bar.length; i += 1) {
    points.push({ x: bar.x + Math.cos(bar.angle) * i * 8, y: bar.y + Math.sin(bar.angle) * i * 8 })
  }
  return points
}

export { barPoints as ledgeBarPoints }

function clone(state: Ledge): Ledge {
  return {
    ...state,
    enemies: state.enemies.map((foe) => ({ ...foe })),
    items: state.items.map((item) => ({ ...item })),
    bars: state.bars.map((bar) => ({ ...bar })),
    bumps: state.bumps.map((b) => ({ ...b, t: b.t - 1 })).filter((b) => b.t > 0),
    events: [],
  }
}

function nextStage(s: Ledge): Ledge {
  const next = s.level + 1
  if (next >= LEDGE_LEVELS.length) {
    s.won = true
    s.events.push({ type: 'won', x: s.x, y: s.y })
    return s
  }
  const fresh = makeLedge(LEDGE_LEVELS[next], next, s.score, s.lives, { coins: s.coins, power: s.power })
  fresh.events = [{ type: 'stage', x: fresh.x, y: fresh.y, value: next }]
  fresh.tick = s.tick + 1
  return fresh
}

function stepGoal(s: Ledge): Ledge {
  const pole = poleOf(s.rows)
  const base = pole.ty * TILE
  s.goal += 1
  if (s.flagY < (POLE_TILES - 1) * TILE) s.flagY = Math.min((POLE_TILES - 1) * TILE, s.flagY + 2.5)
  if (s.y + PH < base) {
    s.y = Math.min(base - PH, s.y + 2.5)
    s.face = 1
    s.stride = 0
    return s
  }
  if (!s.hidden) {
    // Hop off the pole and walk into the castle.
    s.face = 1
    s.vy = Math.min(MAX_FALL, s.vy + FALL_GRAV)
    const moved = moveBody(s.rows, s.x, s.y, PW, PH, 1.3, s.vy)
    s.x = moved.x
    s.y = moved.y
    if (moved.hitY) s.vy = 0
    s.stride += 0.25
    const castle = s.rows[12].indexOf('C')
    if (castle >= 0 && s.x + PW / 2 >= castle * TILE + TILE / 2) s.hidden = true
    if (s.goal > 400) s.hidden = true
    return s
  }
  if (s.time > 0) {
    const chunk = Math.min(s.time, 2)
    s.time -= chunk
    s.score += chunk * 50
    if (s.tick % 3 === 0) s.events.push({ type: 'tally', x: s.x, y: s.y })
    return s
  }
  s.clock += 1
  if (s.clock > 50) return nextStage(s)
  return s
}

export function stepLedge(state: Ledge, input: LedgeInput): Ledge {
  if (state.dead || state.won) return state
  const s = clone(state)
  s.tick += 1

  if (s.dying) {
    s.dying += 1
    if (s.dying > 22) {
      s.vy = Math.min(MAX_FALL, s.vy + 0.25)
      s.y += s.vy
    }
    if (s.dying > 110) {
      const lives = s.lives - 1
      if (lives <= 0) return { ...s, lives: 0, dead: true }
      const again = makeLedge(LEDGE_LEVELS[s.level], s.level, s.score, lives, {
        coins: s.coins,
        checkpoint: s.checkpoint,
      })
      again.events = [{ type: 'stage', x: again.x, y: again.y, value: s.level }]
      return again
    }
    return s
  }

  if (s.goal) return stepGoal(s)

  s.invuln = Math.max(0, s.invuln - 1)
  const rows = s.rows

  // Horizontal: accelerate, skid when reversing, keep momentum in the air.
  const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0)
  const max = input.run ? RUN : WALK
  const accel = s.grounded ? (input.run ? 0.13 : 0.1) : 0.085
  s.skid = false
  if (dir !== 0) {
    if (s.grounded) s.face = dir > 0 ? 1 : -1
    if (Math.sign(s.vx) === -dir && Math.abs(s.vx) > 0.3) {
      s.vx += dir * (s.grounded ? 0.26 : 0.12)
      s.skid = s.grounded && Math.abs(s.vx) > 0.8
    } else if (Math.abs(s.vx) < max) s.vx = Math.min(max, Math.abs(s.vx + dir * accel)) * dir
    else if (s.grounded) s.vx -= Math.sign(s.vx) * 0.06
  } else if (s.grounded) {
    const slow = Math.min(Math.abs(s.vx), 0.1)
    s.vx -= Math.sign(s.vx) * slow
  } else s.vx *= 0.995

  // Jump: buffered presses and coyote time.
  const pressed = input.jump && !s.holding
  if (!input.jump && s.holding && s.vy < -1.5) s.vy *= 0.45
  s.holding = input.jump
  if (pressed) s.buffer = BUFFER
  else s.buffer = Math.max(0, s.buffer - 1)
  if (s.buffer > 0 && s.coyote > 0) {
    s.vy = -(JUMP + Math.abs(s.vx) * 0.32)
    s.buffer = 0
    s.coyote = 0
    s.grounded = false
    s.events.push({ type: 'jump', x: s.x + PW / 2, y: s.y + PH })
  }
  const rising = s.vy < 0 && input.jump
  s.vy = Math.min(MAX_FALL, s.vy + (rising ? RISE_GRAV : FALL_GRAV))

  // Move with collisions, nudging around block corners when jumping.
  const prevBottom = s.y + PH
  let nx = s.x + s.vx
  if (blocks(rows, nx, s.y, PW, PH)) {
    nx = s.vx > 0 ? Math.floor((nx + PW) / TILE) * TILE - PW : (Math.floor(nx / TILE) + 1) * TILE
    s.vx = 0
  }
  s.x = nx
  let ny = s.y + s.vy
  s.grounded = false
  if (s.vy < 0 && blocks(rows, s.x, ny, PW, PH)) {
    let nudged = false
    for (const shift of [1, -1, 2, -2, 3, -3, 4, -4]) {
      if (!blocks(rows, s.x + shift, ny, PW, PH) && !blocks(rows, s.x + shift, s.y, PW, PH)) {
        s.x += shift
        nudged = true
        break
      }
    }
    if (!nudged) {
      const ty = Math.floor(ny / TILE)
      const center = s.x + PW / 2
      let best = -1
      let bestDist = Infinity
      for (let tx = Math.floor(s.x / TILE); tx <= Math.floor((s.x + PW - 0.01) / TILE); tx += 1) {
        if (!isSolid(tileAt(rows, tx, ty))) continue
        const dist = Math.abs(tx * TILE + TILE / 2 - center)
        if (dist < bestDist) {
          bestDist = dist
          best = tx
        }
      }
      ny = (ty + 1) * TILE
      s.vy = 0.5
      if (best >= 0) bump(s, best, ty)
    }
  } else if (s.vy >= 0) {
    const landed = landing(s.rows, s.x, PW, prevBottom, ny + PH)
    if (landed !== null) {
      ny = landed - PH
      s.vy = 0
      s.grounded = true
    }
  }
  s.y = ny
  if (s.grounded) {
    s.coyote = COYOTE
    s.combo = 0
  } else s.coyote = Math.max(0, s.coyote - 1)
  s.stride = s.grounded ? s.stride + Math.abs(s.vx) * 0.16 : s.stride

  if (s.y > s.rows.length * TILE + 8) {
    die(s)
    s.vy = 0
    s.dying = 23
    return s
  }

  // Coins and hazards.
  for (let ty = Math.floor(s.y / TILE); ty <= Math.floor((s.y + PH - 0.01) / TILE); ty += 1) {
    for (let tx = Math.floor(s.x / TILE); tx <= Math.floor((s.x + PW - 0.01) / TILE); tx += 1) {
      const ch = tileAt(s.rows, tx, ty)
      if (ch === 'o') {
        s.rows = setTile(s.rows, tx, ty, ' ')
        addCoin(s, tx * TILE + TILE / 2, ty * TILE + TILE / 2)
      } else if (ch === '~' && s.y + PH > ty * TILE + 6) {
        die(s)
        return s
      }
    }
  }

  // Checkpoint.
  if (!s.checkpoint) {
    const source = LEDGE_LEVELS[s.level]
    const mark = source ? source.findIndex((row) => row.includes('M')) : -1
    if (mark >= 0 && s.x >= source[mark].indexOf('M') * TILE) {
      s.checkpoint = true
      s.events.push({ type: 'checkpoint', x: s.x, y: s.y })
    }
  }

  stepFoes(s)
  stepItems(s)

  // Fire bars.
  for (const bar of s.bars) {
    bar.angle += bar.speed
    if (s.invuln > 0) continue
    for (const point of barPoints(bar)) {
      if (overlap(s.x + 1, s.y + 2, PW - 2, PH - 3, point.x - 3, point.y - 3, 6, 6)) {
        hurt(s)
        break
      }
    }
    if (s.dying) return s
  }

  // Foes: stomp from above, kick a still shell, otherwise get hurt.
  for (const foe of s.enemies) {
    if (!foe.alive || foe.flipped || foe.gone || !foe.awake) continue
    if (!overlap(s.x, s.y, PW, PH, foe.x, foe.y, FW, FH)) continue
    const fromAbove = s.vy > 0 && prevBottom <= foe.y + 6
    if (fromAbove && foe.kind !== 'spiny') {
      s.combo = award(s, s.combo, foe.x + FW / 2, foe.y)
      s.vy = input.jump ? -6.4 : -4.2
      s.y = foe.y - PH
      if (foe.kind === 'walker') foe.gone = 32
      else if (foe.shell === 1) {
        foe.shell = 2
        foe.vx = s.x + PW / 2 < foe.x + FW / 2 ? 1 : -1
        foe.grace = 12
        foe.combo = 0
        s.events.push({ type: 'kick', x: foe.x + FW / 2, y: foe.y })
      } else {
        foe.shell = 1
        foe.vx = 0
      }
      continue
    }
    if (foe.shell === 1) {
      foe.shell = 2
      foe.vx = s.x + PW / 2 < foe.x + FW / 2 ? 1 : -1
      foe.grace = 14
      foe.combo = 0
      s.score += 400
      s.events.push({ type: 'kick', x: foe.x + FW / 2, y: foe.y, value: 400 })
      continue
    }
    if (foe.grace > 0) continue
    hurt(s)
    if (s.dying) return s
  }
  s.enemies = s.enemies.filter((foe) => foe.alive)

  // Power-ups.
  for (const item of s.items) {
    if (item.kind === 'pop' || item.rise > 8) continue
    if (!overlap(s.x, s.y, PW, PH, item.x, item.y, 14, 14)) continue
    item.life = 0
    if (item.kind === 'life') {
      s.lives += 1
      s.events.push({ type: 'oneup', x: item.x + 7, y: item.y })
    } else {
      s.score += 1000
      s.events.push({ type: 'power', x: item.x + 7, y: item.y, value: 1000 })
      s.power = true
    }
  }
  s.items = s.items.filter((item) => item.life > 0)

  // The clock.
  s.clock += 1
  if (s.clock >= CLOCK) {
    s.clock = 0
    s.time -= 1
    if (s.time === 100) s.events.push({ type: 'hurry', x: s.x, y: s.y })
    if (s.time <= 0) {
      s.time = 0
      die(s)
      return s
    }
  }

  // The flagpole.
  const pole = poleOf(s.rows)
  if (pole.tx >= 0 && s.x + PW >= pole.tx * TILE + TILE / 2 - 1) {
    const top = (pole.ty - POLE_TILES) * TILE
    const height = Math.max(0, Math.min(1, 1 - (s.y - top) / (POLE_TILES * TILE)))
    const value = height > 0.92 ? 5000 : height > 0.65 ? 2000 : height > 0.4 ? 800 : height > 0.2 ? 400 : 100
    s.score += value
    s.x = pole.tx * TILE + TILE / 2 - PW - 1
    s.y = Math.max(s.y, top + 4)
    s.vx = 0
    s.vy = 0
    s.goal = 1
    s.clock = 0
    s.events.push({ type: 'flag', x: s.x + PW, y: s.y, value })
  }
  return s
}

export const LEDGE_BODY = { w: PW, h: PH, foeW: FW, foeH: FH }
export const LEDGE_TIME = TIME
