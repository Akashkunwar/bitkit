/**
 * Bomb Maze rules. A 15 x 13 arena of fixed pillars and breakable bricks;
 * bricks hide power-ups and the exit door. Bombs blow a cross of fire that
 * stops at the first brick, and fire that reaches another bomb sets it off.
 * Clear every enemy, then walk through the door to reach the next stage.
 *
 * Positions are in tiles with whole numbers at tile centres. `stepBlast`
 * mutates the state once per 60 Hz frame and lists what happened in `events`.
 */

import { mulberry32 } from './random'

export const BLAST_W = 15
export const BLAST_H = 13
export const BLAST_CELL = 32

export type PowerKind = 'bomb' | 'range' | 'speed'
export type EnemyKind = 'balloon' | 'onion' | 'ghost'
export type BlastInput = { dc: number; dr: number; bomb: boolean }
export type Fuse = { c: number; r: number; fuse: number; range: number; armed: boolean; chain?: number }
export type Flame = { c: number; r: number; life: number; axis: 'c' | 'h' | 'v'; end: boolean }
export type Crawler = {
  c: number
  r: number
  dir: number
  kind: EnemyKind
  alive: boolean
  /** Frames left in the death animation once hit. */
  dying: number
}
export type Item = { c: number; r: number; kind: PowerKind }
export type Burning = { c: number; r: number; life: number }

export type BlastEvent =
  | { type: 'place'; c: number; r: number }
  | { type: 'boom'; c: number; r: number; chain: number }
  | { type: 'brick'; c: number; r: number }
  | { type: 'kill'; c: number; r: number; points: number; kind: EnemyKind }
  | { type: 'item'; c: number; r: number; kind: PowerKind }
  | { type: 'reveal'; c: number; r: number; what: PowerKind | 'door' }
  | { type: 'burnItem'; c: number; r: number }
  | { type: 'open' }
  | { type: 'death' }
  | { type: 'clear' }
  | { type: 'stage' }
  | { type: 'over' }
  | { type: 'go' }

export type BlastMode = 'ready' | 'play' | 'dying' | 'clear' | 'over'

export type Blast = {
  rows: string[]
  /** What each brick hides, keyed "c,r". */
  hidden: Record<string, PowerKind | 'door'>
  items: Item[]
  door: { c: number; r: number; seen: boolean }
  /** Player position in tiles. */
  x: number
  y: number
  facing: number
  walk: number
  bombs: Fuse[]
  flames: Flame[]
  burning: Burning[]
  enemies: Crawler[]
  range: number
  maxBombs: number
  speed: number
  score: number
  lives: number
  stage: number
  mode: BlastMode
  timer: number
  seed: number
  tick: number
  dead: boolean
  won: boolean
  events: BlastEvent[]
}

/** Directions: up, right, down, left. */
export const BLAST_DX = [0, 1, 0, -1]
export const BLAST_DY = [-1, 0, 1, 0]

const FUSE = 150
const FLAME_LIFE = 28
const BURN = 30
const CHAIN_DELAY = 5
const ENEMY: Record<EnemyKind, { speed: number; chase: number; points: number }> = {
  balloon: { speed: 0.032, chase: 0, points: 100 },
  onion: { speed: 0.046, chase: 0.55, points: 200 },
  ghost: { speed: 0.06, chase: 0.85, points: 400 },
}

const key = (c: number, r: number) => `${c},${r}`

export function cellAt(rows: string[], c: number, r: number): string {
  return rows[r]?.[c] ?? '#'
}

function setCell(rows: string[], c: number, r: number, ch: string) {
  rows[r] = rows[r].slice(0, c) + ch + rows[r].slice(c + 1)
}

function enemyMix(stage: number): EnemyKind[] {
  const count = Math.min(8, 3 + Math.floor(stage / 2))
  const ghosts = Math.min(3, Math.max(0, stage - 3))
  const onions = Math.min(4, Math.max(0, stage - 1))
  const kinds: EnemyKind[] = []
  for (let i = 0; i < count; i += 1) kinds.push(i < ghosts ? 'ghost' : i < ghosts + onions ? 'onion' : 'balloon')
  return kinds
}

/** Builds a stage: same seed and stage number give the same layout. */
export function buildStage(stage: number, seed: number) {
  const rand = mulberry32((seed ^ (stage * 2654435761)) >>> 0)
  const rows = Array.from({ length: BLAST_H }, (_, r) =>
    Array.from({ length: BLAST_W }, (_, c) => {
      if (r === 0 || c === 0 || r === BLAST_H - 1 || c === BLAST_W - 1) return '#'
      if (r % 2 === 0 && c % 2 === 0) return '#'
      return ' '
    }).join(''),
  )
  const safe = (c: number, r: number) => c + r <= 3
  const density = Math.min(0.5, 0.34 + stage * 0.015)
  const bricks: Array<[number, number]> = []
  for (let r = 1; r < BLAST_H - 1; r += 1) {
    for (let c = 1; c < BLAST_W - 1; c += 1) {
      if (cellAt(rows, c, r) !== ' ' || safe(c, r)) continue
      if (rand() < density) {
        setCell(rows, c, r, '+')
        bricks.push([c, r])
      }
    }
  }
  // Shuffle the bricks and hide the door far from the start, then power-ups.
  for (let i = bricks.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1))
    ;[bricks[i], bricks[j]] = [bricks[j], bricks[i]]
  }
  const hidden: Record<string, PowerKind | 'door'> = {}
  const far = bricks.filter(([c, r]) => c + r >= 10)
  const [dc, dr] = far[0] ?? bricks[0]
  hidden[key(dc, dr)] = 'door'
  const cycle: PowerKind[] = ['bomb', 'range', 'speed']
  const powers = [cycle[(stage - 1) % 3], cycle[stage % 3]]
  if (stage % 4 === 0) powers.push('range')
  let n = 0
  for (const [c, r] of bricks) {
    if (n >= powers.length) break
    if (hidden[key(c, r)]) continue
    hidden[key(c, r)] = powers[n]
    n += 1
  }
  const open: Array<[number, number]> = []
  for (let r = 1; r < BLAST_H - 1; r += 1)
    for (let c = 1; c < BLAST_W - 1; c += 1) if (cellAt(rows, c, r) === ' ' && c + r >= 7) open.push([c, r])
  const enemies: Crawler[] = enemyMix(stage).map((kind) => {
    const index = Math.floor(rand() * open.length)
    const [c, r] = open.splice(index, 1)[0] ?? [BLAST_W - 2, BLAST_H - 2]
    return { c, r, dir: Math.floor(rand() * 4), kind, alive: true, dying: 0 }
  })
  return { rows, hidden, door: { c: dc, r: dr, seen: false }, enemies }
}

function loadStage(state: Blast) {
  const built = buildStage(state.stage, state.seed)
  state.rows = built.rows
  state.hidden = built.hidden
  state.door = built.door
  state.enemies = built.enemies
  state.items = []
  state.bombs = []
  state.flames = []
  state.burning = []
  state.x = 1
  state.y = 1
  state.facing = 2
  state.walk = 0
  state.mode = 'ready'
  state.timer = 0
}

export function freshBlast(seed = 7): Blast {
  const state: Blast = {
    rows: [],
    hidden: {},
    items: [],
    door: { c: 0, r: 0, seen: false },
    x: 1,
    y: 1,
    facing: 2,
    walk: 0,
    bombs: [],
    flames: [],
    burning: [],
    enemies: [],
    range: 1,
    maxBombs: 1,
    speed: 0,
    score: 0,
    lives: 3,
    stage: 1,
    mode: 'ready',
    timer: 0,
    seed: seed >>> 0,
    tick: 0,
    dead: false,
    won: false,
    events: [],
  }
  loadStage(state)
  return state
}

/** The cross of tiles a bomb at (c, r) reaches. Fire stops at pillars and at the first brick. */
export function blastRays(rows: string[], c: number, r: number, range: number) {
  const hit: { c: number; r: number; stop: boolean; axis: 'c' | 'h' | 'v'; end: boolean }[] = [
    { c, r, stop: false, axis: 'c', end: false },
  ]
  for (let d = 0; d < 4; d += 1) {
    for (let i = 1; i <= range; i += 1) {
      const nc = c + BLAST_DX[d] * i
      const nr = r + BLAST_DY[d] * i
      const ch = cellAt(rows, nc, nr)
      if (ch === '#') break
      const brick = ch === '+'
      hit.push({ c: nc, r: nr, stop: brick, axis: d % 2 ? 'h' : 'v', end: brick || i === range })
      if (brick) break
    }
  }
  return hit
}

function bombAt(state: Blast, c: number, r: number) {
  return state.bombs.find((bomb) => bomb.c === c && bomb.r === r)
}

const HALF = 0.4

/** Solid for the player: pillars, bricks (also while burning), and bombs once stepped off. */
function playerBlocked(state: Blast, c: number, r: number): boolean {
  const ch = cellAt(state.rows, c, r)
  if (ch !== ' ') return true
  const bomb = bombAt(state, c, r)
  return !!bomb && bomb.armed
}

function boxFree(state: Blast, x: number, y: number): boolean {
  const c0 = Math.round(x - HALF)
  const c1 = Math.round(x + HALF)
  const r0 = Math.round(y - HALF)
  const r1 = Math.round(y + HALF)
  for (let r = r0; r <= r1; r += 1) for (let c = c0; c <= c1; c += 1) if (playerBlocked(state, c, r)) return false
  return true
}

const approach = (value: number, target: number, step: number) =>
  value < target ? Math.min(target, value + step) : Math.max(target, value - step)

function playerSpeed(state: Blast) {
  return 0.058 + state.speed * 0.012
}

/** Moves along one axis, sliding round pillar corners when the player is a little off the lane. */
function walk(state: Blast, dc: number, dr: number) {
  const speed = playerSpeed(state)
  const horizontal = dc !== 0
  const dir = horizontal ? dc : dr
  const along = horizontal ? state.x : state.y
  const across = horizontal ? state.y : state.x
  const tryAt = (a: number, b: number) => (horizontal ? boxFree(state, a, b) : boxFree(state, b, a))
  const next = along + dir * speed
  if (tryAt(next, across)) {
    // Ease onto the lane centre while walking so the sprite sits in the corridor.
    const lane = Math.round(across)
    const eased = tryAt(next, lane) ? approach(across, lane, speed * 0.5) : across
    if (horizontal) {
      state.x = next
      state.y = eased
    } else {
      state.y = next
      state.x = eased
    }
    return true
  }
  // Blocked: find the lane whose tile ahead is open and drift onto it.
  const lane = Math.round(across)
  const ahead = Math.round(along) + dir
  const open = (l: number) => (horizontal ? !playerBlocked(state, ahead, l) : !playerBlocked(state, l, ahead))
  let target: number | null = null
  if (open(lane) && Math.abs(across - lane) > 0.001) target = lane
  else {
    const other = lane + Math.sign(across - lane)
    if (other !== lane && Math.abs(across - lane) > 0.12 && open(other)) target = other
  }
  if (target !== null) {
    const moved = approach(across, target, speed)
    if (horizontal) state.y = moved
    else state.x = moved
    return true
  }
  // Settle flush against the obstacle, never backwards.
  const centre = Math.round(along)
  if ((centre - along) * dir <= 0) return false
  const settled = approach(along, centre, speed)
  if (!tryAt(settled, across)) return false
  if (horizontal) state.x = settled
  else state.y = settled
  return true
}

function enemyBlocked(state: Blast, c: number, r: number) {
  return cellAt(state.rows, c, r) !== ' ' || !!bombAt(state, c, r)
}

function moveEnemy(state: Blast, enemy: Crawler, rand: () => number) {
  const { speed, chase } = ENEMY[enemy.kind]
  const tc = Math.round(enemy.c)
  const tr = Math.round(enemy.r)
  const atCentre = Math.abs(enemy.c - tc) < 1e-6 && Math.abs(enemy.r - tr) < 1e-6
  if (atCentre) {
    enemy.c = tc
    enemy.r = tr
    const options = [0, 1, 2, 3].filter((d) => !enemyBlocked(state, tc + BLAST_DX[d], tr + BLAST_DY[d]))
    if (!options.length) return
    const ahead = options.includes(enemy.dir)
    const forward = options.filter((d) => d !== (enemy.dir + 2) % 4)
    const pc = Math.round(state.x)
    const pr = Math.round(state.y)
    const near = Math.abs(pc - tc) + Math.abs(pr - tr) <= 7
    if (chase && near && rand() < chase) {
      options.sort(
        (a, b) =>
          Math.abs(tc + BLAST_DX[a] - pc) +
          Math.abs(tr + BLAST_DY[a] - pr) -
          (Math.abs(tc + BLAST_DX[b] - pc) + Math.abs(tr + BLAST_DY[b] - pr)),
      )
      enemy.dir = options[0]
    } else if (!ahead || (forward.length > 1 && rand() < 0.3)) {
      const pool = forward.length ? forward : options
      enemy.dir = pool[Math.floor(rand() * pool.length)]
    }
  } else {
    // A bomb dropped in its path turns it round.
    const nc = BLAST_DX[enemy.dir] > 0 ? Math.ceil(enemy.c) : BLAST_DX[enemy.dir] < 0 ? Math.floor(enemy.c) : tc
    const nr = BLAST_DY[enemy.dir] > 0 ? Math.ceil(enemy.r) : BLAST_DY[enemy.dir] < 0 ? Math.floor(enemy.r) : tr
    if (bombAt(state, nc, nr)) enemy.dir = (enemy.dir + 2) % 4
  }
  const dx = BLAST_DX[enemy.dir]
  const dy = BLAST_DY[enemy.dir]
  if (dx) {
    const goal = dx > 0 ? Math.floor(enemy.c + 1e-6) + 1 : Math.ceil(enemy.c - 1e-6) - 1
    if (atCentre && enemyBlocked(state, Math.round(enemy.c) + dx, Math.round(enemy.r))) return
    enemy.c = approach(enemy.c, goal, speed)
  } else {
    const goal = dy > 0 ? Math.floor(enemy.r + 1e-6) + 1 : Math.ceil(enemy.r - 1e-6) - 1
    if (atCentre && enemyBlocked(state, Math.round(enemy.c), Math.round(enemy.r) + dy)) return
    enemy.r = approach(enemy.r, goal, speed)
  }
}

function explode(state: Blast, bomb: Fuse) {
  const chain = bomb.chain ?? 0
  state.events.push({ type: 'boom', c: bomb.c, r: bomb.r, chain })
  for (const spot of blastRays(state.rows, bomb.c, bomb.r, bomb.range)) {
    if (spot.stop) {
      if (!state.burning.some((b) => b.c === spot.c && b.r === spot.r)) {
        state.burning.push({ c: spot.c, r: spot.r, life: BURN })
        state.events.push({ type: 'brick', c: spot.c, r: spot.r })
      }
      continue
    }
    const existing = state.flames.find((f) => f.c === spot.c && f.r === spot.r)
    if (existing) {
      existing.life = FLAME_LIFE
      if (existing.axis !== spot.axis) existing.axis = 'c'
      existing.end = existing.end && spot.end
    } else state.flames.push({ c: spot.c, r: spot.r, life: FLAME_LIFE, axis: spot.axis, end: spot.end })
    const other = bombAt(state, spot.c, spot.r)
    if (other && other !== bomb && other.fuse > CHAIN_DELAY) {
      other.fuse = CHAIN_DELAY
      other.chain = chain + 1
    }
    const item = state.items.findIndex((it) => it.c === spot.c && it.r === spot.r)
    if (item >= 0) {
      state.items.splice(item, 1)
      state.events.push({ type: 'burnItem', c: spot.c, r: spot.r })
    }
  }
}

const hot = (state: Blast, c: number, r: number) => state.flames.some((f) => f.c === c && f.r === r)

export function stepBlast(state: Blast, input: BlastInput): Blast {
  state.events = []
  state.tick += 1
  state.timer += 1
  if (state.mode === 'over') return state
  if (state.mode === 'ready') {
    if (state.timer >= 90) {
      state.mode = 'play'
      state.timer = 0
      state.events.push({ type: 'go' })
    }
    return state
  }
  if (state.mode === 'clear') {
    if (state.timer >= 150) {
      state.stage += 1
      loadStage(state)
      state.won = false
      state.events.push({ type: 'stage' })
    }
    return state
  }

  const rand = mulberry32((state.seed + state.tick * 7919) >>> 0)

  // Fire, bricks, and fuses tick even while the player is dying.
  state.flames = state.flames.filter((flame) => (flame.life -= 1) > 0)
  state.burning = state.burning.filter((brick) => {
    brick.life -= 1
    if (brick.life > 0) return true
    setCell(state.rows, brick.c, brick.r, ' ')
    const hiddenHere = state.hidden[key(brick.c, brick.r)]
    if (hiddenHere === 'door') {
      state.door.seen = true
      state.events.push({ type: 'reveal', c: brick.c, r: brick.r, what: 'door' })
    } else if (hiddenHere) {
      state.items.push({ c: brick.c, r: brick.r, kind: hiddenHere })
      state.events.push({ type: 'reveal', c: brick.c, r: brick.r, what: hiddenHere })
    }
    delete state.hidden[key(brick.c, brick.r)]
    return false
  })
  for (const bomb of state.bombs) bomb.fuse -= 1
  const due = state.bombs.filter((bomb) => bomb.fuse <= 0)
  if (due.length) {
    state.bombs = state.bombs.filter((bomb) => bomb.fuse > 0)
    for (const bomb of due) explode(state, bomb)
  }

  for (const enemy of state.enemies) {
    if (!enemy.alive) continue
    if (hot(state, Math.round(enemy.c), Math.round(enemy.r))) {
      enemy.alive = false
      enemy.dying = 40
    }
  }
  const killed = state.enemies.filter((enemy) => !enemy.alive && enemy.dying === 40)
  killed.forEach((enemy, i) => {
    const points = ENEMY[enemy.kind].points * 2 ** i
    state.score += points
    state.events.push({ type: 'kill', c: enemy.c, r: enemy.r, points, kind: enemy.kind })
  })
  for (const enemy of state.enemies) if (!enemy.alive) enemy.dying -= 1
  state.enemies = state.enemies.filter((enemy) => enemy.alive || enemy.dying > 0)
  if (killed.length && !state.enemies.some((enemy) => enemy.alive)) state.events.push({ type: 'open' })

  for (const enemy of state.enemies) if (enemy.alive) moveEnemy(state, enemy, rand)

  if (state.mode === 'dying') {
    if (state.timer >= 100) {
      state.lives -= 1
      if (state.lives <= 0) {
        state.mode = 'over'
        state.dead = true
        state.events.push({ type: 'over' })
      } else loadStage(state)
    }
    return state
  }

  // Player.
  const before = { x: state.x, y: state.y }
  if (input.dc || input.dr) {
    const dc = Math.sign(input.dc)
    const dr = dc ? 0 : Math.sign(input.dr)
    state.facing = dr < 0 ? 0 : dc > 0 ? 1 : dr > 0 ? 2 : 3
    walk(state, dc, dr)
  }
  const moved = Math.abs(state.x - before.x) + Math.abs(state.y - before.y)
  if (moved > 0) state.walk += moved
  const pc = Math.round(state.x)
  const pr = Math.round(state.y)
  // A bomb turns solid once the player has stepped fully off it.
  for (const bomb of state.bombs) {
    if (!bomb.armed && (Math.abs(state.x - bomb.c) >= HALF + 0.5 || Math.abs(state.y - bomb.r) >= HALF + 0.5))
      bomb.armed = true
  }
  if (
    input.bomb &&
    state.bombs.length < state.maxBombs &&
    !bombAt(state, pc, pr) &&
    cellAt(state.rows, pc, pr) === ' '
  ) {
    state.bombs.push({ c: pc, r: pr, fuse: FUSE, range: state.range, armed: false })
    state.events.push({ type: 'place', c: pc, r: pr })
  }
  const item = state.items.findIndex((it) => it.c === pc && it.r === pr)
  if (item >= 0) {
    const { kind } = state.items[item]
    state.items.splice(item, 1)
    if (kind === 'bomb') state.maxBombs = Math.min(8, state.maxBombs + 1)
    if (kind === 'range') state.range = Math.min(8, state.range + 1)
    if (kind === 'speed') state.speed = Math.min(4, state.speed + 1)
    state.score += 50
    state.events.push({ type: 'item', c: pc, r: pr, kind })
  }

  const touching = state.enemies.some(
    (enemy) => enemy.alive && Math.abs(enemy.c - state.x) < 0.62 && Math.abs(enemy.r - state.y) < 0.62,
  )
  if (hot(state, pc, pr) || touching) {
    state.mode = 'dying'
    state.timer = 0
    state.events.push({ type: 'death' })
    return state
  }

  const cleared = !state.enemies.some((enemy) => enemy.alive)
  if (cleared && state.door.seen && Math.abs(state.x - state.door.c) < 0.3 && Math.abs(state.y - state.door.r) < 0.3) {
    state.mode = 'clear'
    state.timer = 0
    state.won = true
    state.score += 1000
    state.events.push({ type: 'clear' })
  }
  return state
}
