/**
 * Pollen Run rules: a hedge maze, a bee, and four beetles that each hunt in
 * their own way. Beetles take turns prowling their own corners and hunting,
 * sunflowers leave them dizzy, and two gaps in the hedge wrap around.
 *
 * Positions are in tiles, with whole numbers at tile centres. The state is
 * mutated in place by `stepMuncher` (one call per 60 Hz frame) and the step
 * reports what happened as events so the screen can add sound and sparks.
 *
 * Legend: `#` hedge, `.` pollen, `o` sunflower, ` ` path, `-` burrow gate.
 */
export const MUNCHER_MAP = [
  '#######################',
  '#...###....o....###...#',
  '#.#.###.#.###.#.###.#.#',
  '#.#.......###.......#.#',
  '#.#.#.#.#.###.#.#.#.#.#',
  ' ...#.....###.....#... ',
  '###.#.###########.#.###',
  '###.....#     #.....###',
  '###.###.#     #.###.###',
  '#o..###.#     #.###..o#',
  '#.#####.###-###.#####.#',
  '#.#####.#     #.#####.#',
  '#.#####.#.###.#.#####.#',
  '#.........###.........#',
  '#.###.###.###.###.###.#',
  '#.###.....###.....###.#',
  '#.###.#.#######.#.###.#',
  ' .......#######....... ',
  '###.###############.###',
  '###.#####.....#####.###',
  '###.#####.#.#.#####.###',
  '#.......#.....#.......#',
  '#.#.###.#.###.#.###.#.#',
  '#o..###...###...###..o#',
  '#######################',
]

export const MUNCHER_COLS = 23
export const MUNCHER_ROWS = 25
/** Rows where a gap in the hedge leads out one side and in at the other. */
export const TUNNEL_ROWS = [5, 17]
/** The beetles' burrow, walls included. */
export const BURROW = { x0: 8, y0: 6, x1: 14, y1: 10 }

/** Directions; when two ways are equally good, the first one here wins. */
export type Dir = 0 | 1 | 2 | 3
export const DX = [0, -1, 0, 1]
export const DY = [-1, 0, 1, 0]
const reverse = (dir: Dir) => ((dir + 2) % 4) as Dir

export type BeetleName = 'stag' | 'rhino' | 'dor' | 'scarab'
export type BeetleMode = 'house' | 'leaving' | 'active' | 'home' | 'entering'

export type Beetle = {
  name: BeetleName
  x: number
  y: number
  dir: Dir
  mode: BeetleMode
  dizzy: boolean
}

export type Bee = { x: number; y: number; dir: Dir; next: Dir; moving: boolean; anim: number }

export type BonusKind = 'clover' | 'daisy' | 'poppy' | 'tulip' | 'comb' | 'jar'

export type MuncherEvent =
  | { type: 'pollen' }
  | { type: 'sunflower' }
  | { type: 'beetle'; x: number; y: number; points: number; combo: number }
  | { type: 'bonus'; x: number; y: number; points: number }
  | { type: 'bonusShow' }
  | { type: 'death' }
  | { type: 'clear' }
  | { type: 'level' }
  | { type: 'extra' }
  | { type: 'over' }
  | { type: 'go' }

export type Stage = 'ready' | 'play' | 'dying' | 'clear' | 'over'

export type Muncher = {
  /** 0 empty, 1 pollen, 2 sunflower, per tile. */
  dots: number[]
  dotsLeft: number
  dotsEaten: number
  bee: Bee
  beetles: Beetle[]
  score: number
  lives: number
  level: number
  stage: Stage
  /** Frames spent in the current stage. */
  timer: number
  /** Prowl/hunt wave index and frames spent in it. */
  wave: number
  waveTimer: number
  dizzyFor: number
  combo: number
  /** Frames the action stays frozen after a beetle is eaten. */
  freeze: number
  bonus: { kind: BonusKind; timer: number } | null
  bonusShown: number
  /** Frames since this life began, for releasing beetles. */
  lifeFrames: number
  lifeDots: number
  extraGiven: boolean
  seed: number
  frame: number
  events: MuncherEvent[]
}

export const BEE_START = { x: 11, y: 19 }
export const BONUS_SPOT = { x: 11, y: 19 }
/** The path just below the burrow gate. */
const DOOR = { x: 11, y: 11 }
const HOUSE_Y = 8

const BEETLE_HOME: Record<BeetleName, { x: number; y: number; mode: BeetleMode; dir: Dir }> = {
  stag: { x: 11, y: 11, mode: 'active', dir: 1 },
  rhino: { x: 11, y: HOUSE_Y, mode: 'house', dir: 2 },
  dor: { x: 9.6, y: HOUSE_Y, mode: 'house', dir: 0 },
  scarab: { x: 12.4, y: HOUSE_Y, mode: 'house', dir: 0 },
}

const CORNER: Record<BeetleName, { x: number; y: number }> = {
  stag: { x: 21, y: -2 },
  rhino: { x: 1, y: -2 },
  dor: { x: 22, y: 26 },
  scarab: { x: 0, y: 26 },
}

export const BEETLE_ORDER: BeetleName[] = ['stag', 'rhino', 'dor', 'scarab']

/** Full speed in tiles per frame; each level runs at a fraction of it. */
const FULL = 0.135

function speeds(level: number) {
  if (level <= 1) return { bee: 0.8, beeDizzy: 0.9, beetle: 0.75, beetleDizzy: 0.5, tunnel: 0.4 }
  if (level <= 4) return { bee: 0.9, beeDizzy: 0.95, beetle: 0.85, beetleDizzy: 0.55, tunnel: 0.45 }
  return { bee: 1, beeDizzy: 1, beetle: 0.95, beetleDizzy: 0.6, tunnel: 0.5 }
}

const DIZZY_SECONDS = [6, 5, 4, 3, 2, 5, 2, 2, 1, 5, 2, 1, 1, 3, 1, 1, 0]
export function dizzyFrames(level: number) {
  return Math.round((DIZZY_SECONDS[Math.min(level - 1, DIZZY_SECONDS.length - 1)] ?? 0) * 60)
}

/** Alternating prowl and hunt lengths in seconds; the last hunt never ends. */
function waves(level: number): number[] {
  if (level <= 1) return [7, 20, 7, 20, 5, 20, 5]
  if (level <= 4) return [7, 20, 7, 20, 5]
  return [5, 20, 5, 20, 5]
}

export function isProwling(state: Muncher) {
  const list = waves(state.level)
  return state.wave < list.length && state.wave % 2 === 0
}

const BONUSES: Array<[BonusKind, number]> = [
  ['clover', 100],
  ['daisy', 250],
  ['poppy', 500],
  ['poppy', 500],
  ['tulip', 800],
  ['tulip', 800],
  ['comb', 1200],
  ['comb', 1200],
  ['jar', 2000],
]
export function bonusFor(level: number): { kind: BonusKind; points: number } {
  const [kind, points] = BONUSES[Math.min(level - 1, BONUSES.length - 1)]
  return { kind, points }
}

/** When each beetle leaves the burrow: after this many dots or frames this life. */
function release(level: number, name: BeetleName) {
  if (name === 'stag' || name === 'rhino') return { dots: 0, frames: name === 'rhino' ? 30 : 0 }
  if (level <= 1) return name === 'dor' ? { dots: 30, frames: 5 * 60 } : { dots: 60, frames: 9 * 60 }
  if (level <= 2) return name === 'dor' ? { dots: 0, frames: 2 * 60 } : { dots: 50, frames: 6 * 60 }
  return name === 'dor' ? { dots: 0, frames: 60 } : { dots: 0, frames: 3 * 60 }
}

function tileAt(x: number, y: number): string {
  const col = ((Math.round(x) % MUNCHER_COLS) + MUNCHER_COLS) % MUNCHER_COLS
  return MUNCHER_MAP[Math.round(y)]?.[col] ?? '#'
}

function walkable(x: number, y: number): boolean {
  const ch = tileAt(x, y)
  return ch !== '#' && ch !== '-'
}

function freshDots(): number[] {
  return MUNCHER_MAP.join('')
    .split('')
    .map((ch) => (ch === '.' ? 1 : ch === 'o' ? 2 : 0))
}

function placeActors(state: Muncher) {
  state.bee = { x: BEE_START.x, y: BEE_START.y, dir: 1, next: 1, moving: false, anim: 0 }
  state.beetles = BEETLE_ORDER.map((name) => {
    const home = BEETLE_HOME[name]
    return { name, x: home.x, y: home.y, dir: home.dir, mode: home.mode, dizzy: false }
  })
  state.dizzyFor = 0
  state.combo = 0
  state.freeze = 0
  state.bonus = null
  state.lifeFrames = 0
  state.lifeDots = 0
  state.wave = 0
  state.waveTimer = 0
}

export function freshMuncher(seed = 1): Muncher {
  const dots = freshDots()
  const state: Muncher = {
    dots,
    dotsLeft: dots.filter(Boolean).length,
    dotsEaten: 0,
    bee: { x: BEE_START.x, y: BEE_START.y, dir: 1, next: 1, moving: false, anim: 0 },
    beetles: [],
    score: 0,
    lives: 3,
    level: 1,
    stage: 'ready',
    timer: 0,
    wave: 0,
    waveTimer: 0,
    dizzyFor: 0,
    combo: 0,
    freeze: 0,
    bonus: null,
    bonusShown: 0,
    lifeFrames: 0,
    lifeDots: 0,
    extraGiven: false,
    seed: seed >>> 0 || 1,
    frame: 0,
    events: [],
  }
  placeActors(state)
  return state
}

function random(state: Muncher): number {
  state.seed = (Math.imul(state.seed, 1664525) + 1013904223) >>> 0
  return state.seed / 4294967296
}

const approach = (value: number, target: number, step: number) =>
  value < target ? Math.min(target, value + step) : Math.max(target, value - step)

function wrap(actor: { x: number }) {
  if (actor.x < -0.5) actor.x += MUNCHER_COLS
  else if (actor.x >= MUNCHER_COLS - 0.5) actor.x -= MUNCHER_COLS
}

const inTunnel = (x: number, y: number) => TUNNEL_ROWS.includes(Math.round(y)) && (x <= 2 || x >= MUNCHER_COLS - 3)

/** How far from the tile centre the player may already turn (pre-turn and post-turn). */
const TURN_WINDOW = 0.42

function moveBee(state: Muncher, speed: number) {
  const bee = state.bee
  const tx = Math.round(bee.x)
  const ty = Math.round(bee.y)
  if (bee.next !== bee.dir) {
    if (bee.next === reverse(bee.dir)) bee.dir = bee.next
    else if (walkable(tx + DX[bee.next], ty + DY[bee.next])) {
      const off = DX[bee.dir] !== 0 ? Math.abs(bee.x - tx) : Math.abs(bee.y - ty)
      if (off <= TURN_WINDOW || !bee.moving) bee.dir = bee.next
    }
  }
  const dx = DX[bee.dir]
  const dy = DY[bee.dir]
  const blocked = !walkable(tx + dx, ty + dy)
  const beforeX = bee.x
  const beforeY = bee.y
  if (dx !== 0) {
    bee.x = blocked && (tx - bee.x) * dx >= 0 ? approach(bee.x, tx, speed) : bee.x + dx * speed
    // Cornering: drift onto the row centre while moving along it.
    bee.y = approach(bee.y, ty, speed)
  } else {
    bee.y = blocked && (ty - bee.y) * dy >= 0 ? approach(bee.y, ty, speed) : bee.y + dy * speed
    bee.x = approach(bee.x, tx, speed)
  }
  wrap(bee)
  const moved = Math.abs(bee.x - beforeX) + Math.abs(bee.y - beforeY)
  bee.moving = moved > 0.001
  if (bee.moving) bee.anim += moved
}

function targetFor(state: Muncher, beetle: Beetle): { x: number; y: number } {
  const bee = state.bee
  const px = Math.round(bee.x)
  const py = Math.round(bee.y)
  const keen = beetle.name === 'stag' && state.dotsLeft <= 20
  if (isProwling(state) && !keen) return CORNER[beetle.name]
  switch (beetle.name) {
    case 'stag':
      return { x: px, y: py }
    case 'rhino':
      return { x: px + DX[bee.dir] * 4, y: py + DY[bee.dir] * 4 }
    case 'dor': {
      const stag = state.beetles.find((g) => g.name === 'stag')!
      const ax = px + DX[bee.dir] * 2
      const ay = py + DY[bee.dir] * 2
      return { x: ax * 2 - Math.round(stag.x), y: ay * 2 - Math.round(stag.y) }
    }
    case 'scarab': {
      const far = (Math.round(beetle.x) - px) ** 2 + (Math.round(beetle.y) - py) ** 2 > 64
      return far ? { x: px, y: py } : CORNER.scarab
    }
  }
}

/** At a tile centre a beetle picks its next direction; it never reverses on its own. */
function chooseDir(state: Muncher, beetle: Beetle) {
  const tx = Math.round(beetle.x)
  const ty = Math.round(beetle.y)
  if (beetle.mode === 'home' && ty === DOOR.y && tx === DOOR.x) {
    beetle.x = DOOR.x
    beetle.mode = 'entering'
    return
  }
  const options = ([0, 1, 2, 3] as Dir[]).filter(
    (dir) => dir !== reverse(beetle.dir) && walkable(tx + DX[dir], ty + DY[dir]),
  )
  if (!options.length) {
    beetle.dir = reverse(beetle.dir)
    return
  }
  if (beetle.dizzy && beetle.mode === 'active') {
    beetle.dir = options[Math.floor(random(state) * options.length)]
    return
  }
  const target = beetle.mode === 'home' ? DOOR : targetFor(state, beetle)
  let best = options[0]
  let bestDist = Infinity
  for (const dir of options) {
    const nx = tx + DX[dir]
    const ny = ty + DY[dir]
    const dist = (nx - target.x) ** 2 + (ny - target.y) ** 2
    if (dist < bestDist) {
      bestDist = dist
      best = dir
    }
  }
  beetle.dir = best
}

function beetleSpeed(state: Muncher, beetle: Beetle): number {
  const s = speeds(state.level)
  if (beetle.mode === 'home') return FULL * 1.9
  if (beetle.mode === 'entering') return FULL * 1.2
  if (beetle.mode === 'house' || beetle.mode === 'leaving') return FULL * 0.45
  if (inTunnel(beetle.x, beetle.y)) return FULL * s.tunnel
  if (beetle.dizzy) return FULL * s.beetleDizzy
  let speed = FULL * s.beetle
  if (beetle.name === 'stag' && state.dotsLeft <= 20) speed += FULL * (state.dotsLeft <= 10 ? 0.1 : 0.05)
  return speed
}

function moveBeetle(state: Muncher, beetle: Beetle) {
  const speed = beetleSpeed(state, beetle)
  if (beetle.mode === 'house') {
    // Bob up and down until released.
    const goal = beetle.dir === 0 ? HOUSE_Y - 0.6 : HOUSE_Y + 0.6
    beetle.y = approach(beetle.y, goal, speed)
    if (beetle.y === goal) beetle.dir = beetle.dir === 0 ? 2 : 0
    return
  }
  if (beetle.mode === 'leaving') {
    if (Math.abs(beetle.x - DOOR.x) > 0.001) {
      beetle.y = approach(beetle.y, HOUSE_Y, speed)
      beetle.x = approach(beetle.x, DOOR.x, speed)
      beetle.dir = beetle.x < DOOR.x ? 3 : 1
    } else {
      beetle.y = approach(beetle.y, DOOR.y, speed)
      beetle.dir = 2
      if (beetle.y === DOOR.y) {
        beetle.mode = 'active'
        beetle.dir = 1
      }
    }
    return
  }
  if (beetle.mode === 'entering') {
    beetle.y = approach(beetle.y, HOUSE_Y, speed)
    beetle.dir = 0
    if (beetle.y === HOUSE_Y) {
      beetle.mode = 'leaving'
      beetle.dizzy = false
    }
    return
  }
  let left = speed
  for (let guard = 0; left > 1e-6 && guard < 6; guard += 1) {
    const horizontal = DX[beetle.dir] !== 0
    const pos = horizontal ? beetle.x : beetle.y
    const sign = horizontal ? DX[beetle.dir] : DY[beetle.dir]
    const nextCentre = sign > 0 ? Math.floor(pos + 1e-6) + 1 : Math.ceil(pos - 1e-6) - 1
    const gap = Math.abs(nextCentre - pos)
    if (left < gap) {
      if (horizontal) beetle.x += sign * left
      else beetle.y += sign * left
      left = 0
    } else {
      if (horizontal) beetle.x = nextCentre
      else beetle.y = nextCentre
      left -= gap
      wrap(beetle)
      chooseDir(state, beetle)
      if (beetle.mode !== 'home' && beetle.mode !== 'active') break
    }
  }
  wrap(beetle)
}

function reverseAll(state: Muncher) {
  for (const beetle of state.beetles) if (beetle.mode === 'active') beetle.dir = reverse(beetle.dir)
}

function addScore(state: Muncher, points: number) {
  state.score += points
  if (!state.extraGiven && state.score >= 10000) {
    state.extraGiven = true
    state.lives += 1
    state.events.push({ type: 'extra' })
  }
}

function eat(state: Muncher) {
  const bee = state.bee
  const col = ((Math.round(bee.x) % MUNCHER_COLS) + MUNCHER_COLS) % MUNCHER_COLS
  const index = Math.round(bee.y) * MUNCHER_COLS + col
  const dot = state.dots[index]
  if (dot) {
    state.dots[index] = 0
    state.dotsLeft -= 1
    state.dotsEaten += 1
    state.lifeDots += 1
    if (dot === 2) {
      addScore(state, 50)
      state.dizzyFor = dizzyFrames(state.level)
      state.combo = 0
      reverseAll(state)
      if (state.dizzyFor > 0) for (const beetle of state.beetles) if (beetle.mode !== 'home') beetle.dizzy = true
      state.events.push({ type: 'sunflower' })
    } else {
      addScore(state, 10)
      state.events.push({ type: 'pollen' })
    }
    if ((state.dotsEaten === 60 || state.dotsEaten === 140) && !state.bonus) {
      state.bonus = { kind: bonusFor(state.level).kind, timer: 9.5 * 60 }
      state.bonusShown += 1
      state.events.push({ type: 'bonusShow' })
    }
  }
  if (state.bonus && Math.abs(bee.x - BONUS_SPOT.x) < 0.7 && Math.abs(bee.y - BONUS_SPOT.y) < 0.5) {
    const { points } = bonusFor(state.level)
    addScore(state, points)
    state.events.push({ type: 'bonus', x: BONUS_SPOT.x, y: BONUS_SPOT.y, points })
    state.bonus = null
  }
}

function collide(state: Muncher): boolean {
  const bee = state.bee
  for (const beetle of state.beetles) {
    if (beetle.mode !== 'active') continue
    let dx = Math.abs(beetle.x - bee.x)
    if (dx > MUNCHER_COLS / 2) dx = MUNCHER_COLS - dx
    if (dx + Math.abs(beetle.y - bee.y) > 0.6) continue
    if (beetle.dizzy) {
      const points = 200 * 2 ** state.combo
      state.combo += 1
      addScore(state, points)
      beetle.dizzy = false
      beetle.mode = 'home'
      state.freeze = 36
      state.events.push({ type: 'beetle', x: beetle.x, y: beetle.y, points, combo: state.combo })
      continue
    }
    state.stage = 'dying'
    state.timer = 0
    state.events.push({ type: 'death' })
    return true
  }
  return false
}

/** One 60 Hz frame. `dir` is the direction the player wants, or null to keep going. */
export function stepMuncher(state: Muncher, dir: Dir | null = null): Muncher {
  state.events = []
  state.frame += 1
  state.timer += 1
  if (dir !== null) state.bee.next = dir
  switch (state.stage) {
    case 'over':
      return state
    case 'ready':
      if (state.timer >= 120) {
        state.stage = 'play'
        state.timer = 0
        state.events.push({ type: 'go' })
      }
      return state
    case 'dying':
      if (state.timer >= 150) {
        state.lives -= 1
        if (state.lives <= 0) {
          state.stage = 'over'
          state.events.push({ type: 'over' })
        } else {
          placeActors(state)
          state.stage = 'ready'
        }
        state.timer = 0
      }
      return state
    case 'clear':
      if (state.timer >= 150) {
        state.level += 1
        state.dots = freshDots()
        state.dotsLeft = state.dots.filter(Boolean).length
        state.dotsEaten = 0
        state.bonusShown = 0
        placeActors(state)
        state.stage = 'ready'
        state.timer = 0
        state.events.push({ type: 'level' })
      }
      return state
  }

  if (state.freeze > 0) {
    state.freeze -= 1
    // Beaten beetles keep flying home while the score shows.
    for (const beetle of state.beetles)
      if (beetle.mode === 'home' || beetle.mode === 'entering') moveBeetle(state, beetle)
    return state
  }

  state.lifeFrames += 1
  if (state.bonus) {
    state.bonus.timer -= 1
    if (state.bonus.timer <= 0) state.bonus = null
  }
  if (state.dizzyFor > 0) {
    state.dizzyFor -= 1
    if (state.dizzyFor === 0) for (const beetle of state.beetles) beetle.dizzy = false
  } else {
    const list = waves(state.level)
    if (state.wave < list.length) {
      state.waveTimer += 1
      if (state.waveTimer >= list[state.wave] * 60) {
        state.wave += 1
        state.waveTimer = 0
        reverseAll(state)
      }
    }
  }
  for (const beetle of state.beetles) {
    if (beetle.mode !== 'house') continue
    const rule = release(state.level, beetle.name)
    if (state.lifeDots >= rule.dots || state.lifeFrames >= rule.frames) {
      // Only one beetle squeezes out of the gate at a time.
      if (!state.beetles.some((other) => other.mode === 'leaving')) beetle.mode = 'leaving'
    }
  }

  const s = speeds(state.level)
  moveBee(state, FULL * (state.dizzyFor > 0 ? s.beeDizzy : s.bee))
  eat(state)
  if (state.dotsLeft === 0) {
    state.stage = 'clear'
    state.timer = 0
    state.events.push({ type: 'clear' })
    return state
  }
  if (collide(state)) return state
  for (const beetle of state.beetles) moveBeetle(state, beetle)
  collide(state)
  return state
}
