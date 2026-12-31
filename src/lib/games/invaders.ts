export const INV_W = 480
export const INV_H = 540
export const ALIEN_W = 24
export const ALIEN_H = 16
export const PLAYER_Y = INV_H - 52
export const PLAYER_W = 26
export const SHIELD_CELL = 4
export const SHIELD_COLS = 12
export const SHIELD_ROWS = 9
const COLS = 11
const ROWS = 5
const STEP_X = 6
const DROP = 14
const MARGIN = 10

/** 0 squid (30 points), 1 crab (20), 2 octopus (10). */
export type AlienKind = 0 | 1 | 2
export type Alien = { x: number; y: number; alive: boolean; kind: AlienKind; col: number }
export type Bomb = { x: number; y: number; vy: number; kind: number }
export type Shot = { x: number; y: number }
export type Shield = { x: number; y: number; cells: number[] }
export type InvEvent =
  | { type: 'march'; note: number }
  | { type: 'fire' }
  | { type: 'alien'; x: number; y: number; kind: AlienKind; points: number }
  | { type: 'ufo' }
  | { type: 'ufo-down'; x: number; y: number; points: number }
  | { type: 'shield'; x: number; y: number }
  | { type: 'hit'; x: number; y: number }
  | { type: 'wave'; wave: number }
  | { type: 'life' }
  | { type: 'landed' }

export type Invaders = {
  aliens: Alien[]
  dir: 1 | -1
  /** Frames until the formation takes its next step. */
  march: number
  /** Animation pose, flips each step. */
  pose: number
  note: number
  player: number
  /** Frames left in the player's explosion; nothing moves meanwhile. */
  dying: number
  shot: Shot | null
  bombs: Bomb[]
  shields: Shield[]
  ufo: { x: number; dir: 1 | -1; points: number } | null
  ufoTimer: number
  score: number
  lives: number
  wave: number
  /** Frames before the next wave once a formation is cleared. */
  between: number
  fired: number
  bonusGiven: boolean
  dead: boolean
  tick: number
  events: InvEvent[]
}

const POINTS: Record<AlienKind, number> = { 0: 30, 1: 20, 2: 10 }

// A castle wall: battlements on top and a rounded foot.
const SHIELD_SHAPE = [
  '11..1111..11',
  '11..1111..11',
  '111111111111',
  '111111111111',
  '111111111111',
  '111111111111',
  '111111111111',
  '.1111111111.',
  '..11111111..',
]

export function freshShields(): Shield[] {
  const width = SHIELD_COLS * SHIELD_CELL
  const gap = (INV_W - width * 4) / 5
  return Array.from({ length: 4 }, (_, index) => ({
    x: Math.round(gap + index * (width + gap)),
    y: PLAYER_Y - 74,
    cells: SHIELD_SHAPE.join('')
      .split('')
      .map((ch) => (ch === '1' ? 1 : 0)),
  }))
}

export function formation(wave: number): Alien[] {
  const aliens: Alien[] = []
  const top = 84 + Math.min(6, wave - 1) * 12
  for (let row = 0; row < ROWS; row += 1) {
    const kind: AlienKind = row === 0 ? 0 : row < 3 ? 1 : 2
    for (let col = 0; col < COLS; col += 1) {
      aliens.push({ x: 50 + col * 34, y: top + row * 30, alive: true, kind, col })
    }
  }
  return aliens
}

export function freshInvaders(): Invaders {
  return {
    aliens: formation(1),
    dir: 1,
    march: 30,
    pose: 0,
    note: 0,
    player: INV_W / 2,
    dying: 0,
    shot: null,
    bombs: [],
    shields: freshShields(),
    ufo: null,
    ufoTimer: 1200,
    score: 0,
    lives: 3,
    wave: 1,
    between: 0,
    fired: 0,
    bonusGiven: false,
    dead: false,
    tick: 0,
    events: [],
  }
}

/** Frames between steps: the fewer aliens left, the faster they march. */
export function marchInterval(alive: number, wave: number): number {
  return Math.max(1, Math.round(1 + alive * 0.52) - Math.min(4, wave - 1))
}

function shieldCell(shield: Shield, x: number, y: number): number {
  const col = Math.floor((x - shield.x) / SHIELD_CELL)
  const row = Math.floor((y - shield.y) / SHIELD_CELL)
  if (col < 0 || row < 0 || col >= SHIELD_COLS || row >= SHIELD_ROWS) return -1
  return row * SHIELD_COLS + col
}

/** Chips a ragged hole into a shield around a point. */
function chip(shield: Shield, x: number, y: number, radius: number, rand: () => number) {
  const cx = (x - shield.x) / SHIELD_CELL
  const cy = (y - shield.y) / SHIELD_CELL
  for (let row = 0; row < SHIELD_ROWS; row += 1) {
    for (let col = 0; col < SHIELD_COLS; col += 1) {
      const d = Math.hypot(col + 0.5 - cx, row + 0.5 - cy)
      if (d < radius || (d < radius + 1 && rand() < 0.5)) shield.cells[row * SHIELD_COLS + col] = 0
    }
  }
}

/** Hits a solid shield cell along a short vertical path, returning true when blocked. */
function hitShield(shields: Shield[], x: number, y0: number, y1: number, rand: () => number, events: InvEvent[]) {
  const step = y1 > y0 ? 2 : -2
  for (let y = y0; step > 0 ? y <= y1 : y >= y1; y += step) {
    for (const shield of shields) {
      const index = shieldCell(shield, x, y)
      if (index >= 0 && shield.cells[index]) {
        chip(shield, x, y + step, 1.6, rand)
        events.push({ type: 'shield', x, y })
        return true
      }
    }
  }
  return false
}

export function stepInvaders(state: Invaders, move: -1 | 0 | 1, fire: boolean, rand = Math.random): Invaders {
  if (state.dead) return state
  const events: InvEvent[] = []
  const next: Invaders = {
    ...state,
    aliens: state.aliens.map((alien) => ({ ...alien })),
    bombs: state.bombs.map((bomb) => ({ ...bomb })),
    shields: state.shields.map((shield) => ({ ...shield, cells: shield.cells.slice() })),
    shot: state.shot ? { ...state.shot } : null,
    ufo: state.ufo ? { ...state.ufo } : null,
    tick: state.tick + 1,
    events,
  }

  // Between waves: a short breather, then a fresh formation a little lower.
  if (next.between > 0) {
    next.between -= 1
    next.player = Math.max(MARGIN + PLAYER_W / 2, Math.min(INV_W - MARGIN - PLAYER_W / 2, next.player + move * 3.2))
    if (next.between === 0) {
      next.wave += 1
      next.aliens = formation(next.wave)
      next.shields = freshShields()
      next.dir = 1
      next.march = 30
      events.push({ type: 'wave', wave: next.wave })
    }
    return next
  }

  // The player's explosion freezes the action.
  if (next.dying > 0) {
    next.dying -= 1
    if (next.dying === 0) {
      if (next.lives <= 0) next.dead = true
      else next.player = INV_W / 2
    }
    return next
  }

  next.player = Math.max(MARGIN + PLAYER_W / 2, Math.min(INV_W - MARGIN - PLAYER_W / 2, next.player + move * 3.2))
  const alive = next.aliens.filter((alien) => alien.alive)

  // March.
  next.march -= 1
  if (next.march <= 0 && alive.length) {
    const minX = Math.min(...alive.map((alien) => alien.x))
    const maxX = Math.max(...alive.map((alien) => alien.x + ALIEN_W))
    const edge = (next.dir === 1 && maxX + STEP_X > INV_W - MARGIN) || (next.dir === -1 && minX - STEP_X < MARGIN)
    for (const alien of next.aliens) {
      if (!alien.alive) continue
      if (edge) alien.y += DROP
      else alien.x += next.dir * STEP_X
    }
    if (edge) next.dir = next.dir === 1 ? -1 : 1
    next.pose = 1 - next.pose
    next.note = (next.note + 1) % 4
    next.march = marchInterval(alive.length, next.wave)
    events.push({ type: 'march', note: next.note })
    // Aliens grind through any shield they overlap.
    for (const alien of alive) {
      for (const shield of next.shields) {
        if (alien.y + ALIEN_H < shield.y || alien.y > shield.y + SHIELD_ROWS * SHIELD_CELL) continue
        for (let i = 0; i < shield.cells.length; i += 1) {
          const cx = shield.x + (i % SHIELD_COLS) * SHIELD_CELL
          const cy = shield.y + Math.floor(i / SHIELD_COLS) * SHIELD_CELL
          if (
            cx + SHIELD_CELL > alien.x &&
            cx < alien.x + ALIEN_W &&
            cy + SHIELD_CELL > alien.y &&
            cy < alien.y + ALIEN_H
          )
            shield.cells[i] = 0
        }
      }
    }
  }

  // Player shot: one on screen at a time.
  if (fire && !next.shot) {
    next.shot = { x: next.player, y: PLAYER_Y - 10 }
    next.fired += 1
    events.push({ type: 'fire' })
  }
  if (next.shot) {
    const shot = next.shot
    const from = shot.y
    shot.y -= 9
    let spent = false
    for (const alien of next.aliens) {
      if (!alien.alive) continue
      if (shot.x >= alien.x - 1 && shot.x <= alien.x + ALIEN_W + 1 && shot.y <= alien.y + ALIEN_H && from >= alien.y) {
        alien.alive = false
        const points = POINTS[alien.kind]
        next.score += points
        events.push({ type: 'alien', x: alien.x + ALIEN_W / 2, y: alien.y + ALIEN_H / 2, kind: alien.kind, points })
        spent = true
        break
      }
    }
    if (!spent && next.ufo && shot.y <= 52 && shot.y >= 30 && Math.abs(shot.x - next.ufo.x) < 20) {
      next.score += next.ufo.points
      events.push({ type: 'ufo-down', x: next.ufo.x, y: 42, points: next.ufo.points })
      next.ufo = null
      next.ufoTimer = 1300 + Math.floor(rand() * 700)
      spent = true
    }
    if (!spent) {
      for (const bomb of next.bombs) {
        if (Math.abs(bomb.x - shot.x) < 4 && Math.abs(bomb.y - shot.y) < 10) {
          bomb.y = INV_H + 100
          spent = true
          events.push({ type: 'shield', x: shot.x, y: shot.y })
          break
        }
      }
    }
    if (!spent && hitShield(next.shields, shot.x, from, shot.y, rand, events)) spent = true
    if (spent || shot.y < 20) next.shot = null
  }

  // Alien bombs: from the lowest alien in a column, often the one above the player.
  const maxBombs = Math.min(5, 2 + Math.floor(next.wave / 2))
  const fireChance = Math.min(0.06, 0.018 + next.wave * 0.005)
  if (alive.length && next.bombs.length < maxBombs && rand() < fireChance) {
    const bottoms = new Map<number, Alien>()
    for (const alien of alive) {
      const prev = bottoms.get(alien.col)
      if (!prev || alien.y > prev.y) bottoms.set(alien.col, alien)
    }
    const list = [...bottoms.values()]
    let shooter = list[Math.floor(rand() * list.length)]
    if (rand() < 0.45) {
      shooter = list.reduce((best, alien) =>
        Math.abs(alien.x + ALIEN_W / 2 - next.player) < Math.abs(best.x + ALIEN_W / 2 - next.player) ? alien : best,
      )
    }
    next.bombs.push({
      x: shooter.x + ALIEN_W / 2,
      y: shooter.y + ALIEN_H,
      vy: Math.min(4.6, 2.6 + next.wave * 0.25),
      kind: Math.floor(rand() * 3),
    })
  }
  const bombs: Bomb[] = []
  for (const bomb of next.bombs) {
    const from = bomb.y
    bomb.y += bomb.vy
    if (bomb.y > INV_H - 20) continue
    if (hitShield(next.shields, bomb.x, from, bomb.y, rand, events)) continue
    if (Math.abs(bomb.x - next.player) < PLAYER_W / 2 + 1 && bomb.y >= PLAYER_Y - 6 && bomb.y <= PLAYER_Y + 12) {
      next.lives -= 1
      next.dying = 100
      events.push({ type: 'hit', x: next.player, y: PLAYER_Y })
      next.bombs = []
      next.shot = null
      return next
    }
    bombs.push(bomb)
  }
  next.bombs = bombs

  // Mystery ship.
  if (next.ufo) {
    next.ufo.x += next.ufo.dir * 1.5
    if (next.ufo.x < -30 || next.ufo.x > INV_W + 30) {
      next.ufo = null
      next.ufoTimer = 1300 + Math.floor(rand() * 700)
    }
  } else if (alive.length >= 8) {
    next.ufoTimer -= 1
    if (next.ufoTimer <= 0) {
      const dir = rand() < 0.5 ? 1 : -1
      const points = next.fired % 15 === 14 ? 300 : [50, 100, 150][Math.floor(rand() * 3)]
      next.ufo = { x: dir === 1 ? -24 : INV_W + 24, dir, points }
      events.push({ type: 'ufo' })
    }
  }

  if (!next.bonusGiven && next.score >= 1500) {
    next.bonusGiven = true
    next.lives += 1
    events.push({ type: 'life' })
  }

  const still = next.aliens.filter((alien) => alien.alive)
  if (still.some((alien) => alien.y + ALIEN_H >= PLAYER_Y - 6)) {
    next.lives = 0
    next.dying = 100
    events.push({ type: 'landed' })
    events.push({ type: 'hit', x: next.player, y: PLAYER_Y })
    return next
  }
  if (still.length === 0) {
    next.between = 120
    next.bombs = []
    next.shot = null
    next.ufo = null
  }
  return next
}
