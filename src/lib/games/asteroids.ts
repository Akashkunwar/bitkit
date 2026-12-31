export const AST_W = 640
export const AST_H = 480

export type Rock = {
  x: number
  y: number
  vx: number
  vy: number
  r: number
  /** 3 large, 2 medium, 1 small. */
  size: number
  angle: number
  spin: number
  /** Radius multipliers for a jagged outline, evenly spaced around the rock. */
  shape: number[]
}
export type Bolt = { x: number; y: number; vx: number; vy: number; life: number; enemy?: boolean }
export type Ufo = { x: number; y: number; vx: number; vy: number; small: boolean; cool: number; turn: number }
export type AstInput = { left: boolean; right: boolean; thrust: boolean; fire: boolean; hyper?: boolean }
export type Ship = {
  x: number
  y: number
  a: number
  vx: number
  vy: number
  /** Invulnerable frames left after a respawn. */
  inv: number
  alive: boolean
  /** Frames until a lost ship can respawn. */
  respawn: number
  thrust: boolean
  /** Frames until hyperspace is ready again. */
  hyper: number
}
export type AstEvent =
  | { type: 'rock'; x: number; y: number; size: number; points: number; byPlayer: boolean }
  | { type: 'ship'; x: number; y: number }
  | { type: 'fire' }
  | { type: 'ufo'; small: boolean }
  | { type: 'ufo-fire' }
  | { type: 'ufo-down'; x: number; y: number; points: number }
  | { type: 'ufo-gone' }
  | { type: 'wave'; wave: number }
  | { type: 'life' }
  | { type: 'hyper'; fromX: number; fromY: number; x: number; y: number }
  | { type: 'respawn' }

export type Asteroids = {
  ship: Ship
  rocks: Rock[]
  bolts: Bolt[]
  ufo: Ufo | null
  ufoTimer: number
  score: number
  lives: number
  dead: boolean
  cool: number
  wave: number
  /** Frames until the next wave arrives once the field is clear. */
  waveDelay: number
  nextLife: number
  events: AstEvent[]
}

const RADIUS: Record<number, number> = { 3: 40, 2: 22, 1: 12 }
const POINTS: Record<number, number> = { 3: 20, 2: 50, 1: 100 }
const SHIP_R = 9
const MAX_BOLTS = 5

function wrap(n: number, max: number) {
  return ((n % max) + max) % max
}

/** Shortest distance on the wrapping field. */
function gap(a: number, b: number, max: number) {
  const d = Math.abs(a - b) % max
  return Math.min(d, max - d)
}

function near(ax: number, ay: number, bx: number, by: number, r: number) {
  const dx = gap(ax, bx, AST_W)
  const dy = gap(ay, by, AST_H)
  return dx * dx + dy * dy < r * r
}

export function makeRock(x: number, y: number, size: number, wave: number, rand: () => number): Rock {
  const base = size === 3 ? 0.55 : size === 2 ? 1.1 : 1.7
  const speed = (base + rand() * base * 0.8) * (1 + Math.min(10, wave) * 0.05)
  const dir = rand() * Math.PI * 2
  return {
    x,
    y,
    vx: Math.cos(dir) * speed,
    vy: Math.sin(dir) * speed,
    r: RADIUS[size],
    size,
    angle: rand() * Math.PI * 2,
    spin: (rand() - 0.5) * 0.04,
    shape: Array.from({ length: 12 }, (_, i) => (i % 3 === 0 ? 0.66 : 0.8) + rand() * 0.32),
  }
}

function waveRocks(wave: number, rand: () => number, ship: { x: number; y: number }): Rock[] {
  return Array.from({ length: Math.min(11, 3 + wave) }, () => {
    // Rocks enter from the edges, never on top of the ship.
    let x = 0
    let y = 0
    for (let tries = 0; tries < 12; tries += 1) {
      if (rand() < 0.5) {
        x = rand() * AST_W
        y = rand() < 0.5 ? 0 : AST_H - 1
      } else {
        x = rand() < 0.5 ? 0 : AST_W - 1
        y = rand() * AST_H
      }
      if (!near(x, y, ship.x, ship.y, 150)) break
    }
    return makeRock(x, y, 3, wave, rand)
  })
}

function freshShip(): Ship {
  return {
    x: AST_W / 2,
    y: AST_H / 2,
    a: -Math.PI / 2,
    vx: 0,
    vy: 0,
    inv: 120,
    alive: true,
    respawn: 0,
    thrust: false,
    hyper: 0,
  }
}

export function freshAsteroids(rand: () => number): Asteroids {
  const ship = freshShip()
  return {
    ship,
    rocks: waveRocks(1, rand, ship),
    bolts: [],
    ufo: null,
    ufoTimer: 900 + Math.floor(rand() * 600),
    score: 0,
    lives: 3,
    dead: false,
    cool: 0,
    wave: 1,
    waveDelay: 0,
    nextLife: 10000,
    events: [],
  }
}

export function stepAsteroids(state: Asteroids, input: AstInput, rand: () => number): Asteroids {
  if (state.dead) return state
  const events: AstEvent[] = []
  const ship: Ship = { ...state.ship, thrust: false }
  let score = state.score
  let lives = state.lives
  let dead = false

  if (ship.alive) {
    if (input.left) ship.a -= 0.075
    if (input.right) ship.a += 0.075
    if (input.thrust) {
      ship.vx += Math.cos(ship.a) * 0.13
      ship.vy += Math.sin(ship.a) * 0.13
      ship.thrust = true
    }
    const speed = Math.hypot(ship.vx, ship.vy)
    if (speed > 7) {
      ship.vx *= 7 / speed
      ship.vy *= 7 / speed
    }
    ship.vx *= 0.991
    ship.vy *= 0.991
    ship.x = wrap(ship.x + ship.vx, AST_W)
    ship.y = wrap(ship.y + ship.vy, AST_H)
    if (ship.inv > 0) ship.inv -= 1
    if (ship.hyper > 0) ship.hyper -= 1
    if (input.hyper && ship.hyper === 0) {
      const fromX = ship.x
      const fromY = ship.y
      ship.x = 40 + rand() * (AST_W - 80)
      ship.y = 40 + rand() * (AST_H - 80)
      ship.vx = 0
      ship.vy = 0
      ship.hyper = 90
      events.push({ type: 'hyper', fromX, fromY, x: ship.x, y: ship.y })
    }
  }

  let cool = Math.max(0, state.cool - 1)
  let bolts = state.bolts
    .map((bolt) => ({
      ...bolt,
      x: wrap(bolt.x + bolt.vx, AST_W),
      y: wrap(bolt.y + bolt.vy, AST_H),
      life: bolt.life - 1,
    }))
    .filter((bolt) => bolt.life > 0)
  const mine = bolts.filter((bolt) => !bolt.enemy).length
  if (ship.alive && input.fire && cool === 0 && mine < MAX_BOLTS) {
    bolts.push({
      x: ship.x + Math.cos(ship.a) * 14,
      y: ship.y + Math.sin(ship.a) * 14,
      vx: Math.cos(ship.a) * 8 + ship.vx * 0.5,
      vy: Math.sin(ship.a) * 8 + ship.vy * 0.5,
      life: 52,
    })
    cool = 9
    events.push({ type: 'fire' })
  }

  let rocks = state.rocks.map((rock) => ({
    ...rock,
    x: wrap(rock.x + rock.vx, AST_W),
    y: wrap(rock.y + rock.vy, AST_H),
    angle: rock.angle + rock.spin,
  }))

  // The saucer drifts across, changes course now and then, and shoots.
  let ufo = state.ufo ? { ...state.ufo } : null
  let ufoTimer = state.ufoTimer
  if (!ufo && state.waveDelay === 0) {
    ufoTimer -= 1
    if (ufoTimer <= 0) {
      const small = rand() < Math.min(0.75, 0.15 + state.wave * 0.1 + score / 40000)
      const fromLeft = rand() < 0.5
      ufo = {
        x: fromLeft ? 0 : AST_W - 1,
        y: 60 + rand() * (AST_H - 120),
        vx: (fromLeft ? 1 : -1) * (small ? 2.2 : 1.5),
        vy: 0,
        small,
        cool: 60,
        turn: 80,
      }
      events.push({ type: 'ufo', small })
    }
  }
  if (ufo) {
    ufo.x += ufo.vx
    ufo.y = wrap(ufo.y + ufo.vy, AST_H)
    ufo.turn -= 1
    if (ufo.turn <= 0) {
      ufo.vy = [-1.2, 0, 1.2][Math.floor(rand() * 3)]
      ufo.turn = 60 + Math.floor(rand() * 60)
    }
    ufo.cool -= 1
    if (ufo.cool <= 0 && ship.alive) {
      let dir = rand() * Math.PI * 2
      if (ufo.small) {
        const miss = Math.max(0.05, 0.5 - state.wave * 0.06) * (rand() - 0.5)
        dir = Math.atan2(ship.y - ufo.y, ship.x - ufo.x) + miss
      }
      bolts.push({ x: ufo.x, y: ufo.y, vx: Math.cos(dir) * 4.6, vy: Math.sin(dir) * 4.6, life: 70, enemy: true })
      ufo.cool = ufo.small ? 55 : 75
      events.push({ type: 'ufo-fire' })
    }
    if (ufo.x < -20 || ufo.x > AST_W + 20) {
      ufo = null
      ufoTimer = 900 + Math.floor(rand() * 700)
      events.push({ type: 'ufo-gone' })
    }
  }

  const spent = new Set<number>()
  const broken = new Set<number>()
  const babies: Rock[] = []
  const breakRock = (index: number, byPlayer: boolean) => {
    const rock = rocks[index]
    broken.add(index)
    const points = byPlayer ? POINTS[rock.size] : 0
    score += points
    events.push({ type: 'rock', x: rock.x, y: rock.y, size: rock.size, points, byPlayer })
    if (rock.size > 1) {
      for (let k = 0; k < 2; k += 1) babies.push(makeRock(rock.x, rock.y, rock.size - 1, state.wave, rand))
    }
  }
  bolts.forEach((bolt, bi) => {
    if (spent.has(bi)) return
    for (let ri = 0; ri < rocks.length; ri += 1) {
      if (broken.has(ri)) continue
      if (!near(bolt.x, bolt.y, rocks[ri].x, rocks[ri].y, rocks[ri].r * 0.92)) continue
      spent.add(bi)
      breakRock(ri, !bolt.enemy)
      return
    }
    if (ufo && !bolt.enemy && near(bolt.x, bolt.y, ufo.x, ufo.y, ufo.small ? 10 : 16)) {
      spent.add(bi)
      const points = ufo.small ? 1000 : 200
      score += points
      events.push({ type: 'ufo-down', x: ufo.x, y: ufo.y, points })
      ufo = null
      ufoTimer = 900 + Math.floor(rand() * 700)
    }
  })
  if (ufo) {
    for (let ri = 0; ri < rocks.length; ri += 1) {
      if (broken.has(ri) || !near(ufo.x, ufo.y, rocks[ri].x, rocks[ri].y, rocks[ri].r * 0.85 + 10)) continue
      breakRock(ri, false)
      events.push({ type: 'ufo-down', x: ufo.x, y: ufo.y, points: 0 })
      ufo = null
      ufoTimer = 900 + Math.floor(rand() * 700)
      break
    }
  }

  // The ship: rocks, saucer fire, and the saucer itself.
  if (ship.alive && ship.inv === 0) {
    let hit = false
    for (let ri = 0; ri < rocks.length && !hit; ri += 1) {
      if (broken.has(ri)) continue
      if (near(ship.x, ship.y, rocks[ri].x, rocks[ri].y, rocks[ri].r * 0.82 + SHIP_R)) {
        hit = true
        breakRock(ri, true)
      }
    }
    bolts.forEach((bolt, bi) => {
      if (hit || !bolt.enemy || spent.has(bi)) return
      if (near(bolt.x, bolt.y, ship.x, ship.y, SHIP_R + 2)) {
        hit = true
        spent.add(bi)
      }
    })
    if (!hit && ufo && near(ufo.x, ufo.y, ship.x, ship.y, SHIP_R + (ufo.small ? 10 : 16))) {
      hit = true
      events.push({ type: 'ufo-down', x: ufo.x, y: ufo.y, points: 0 })
      ufo = null
      ufoTimer = 900 + Math.floor(rand() * 700)
    }
    if (hit) {
      events.push({ type: 'ship', x: ship.x, y: ship.y })
      lives -= 1
      ship.alive = false
      ship.respawn = 120
      ship.vx = 0
      ship.vy = 0
      dead = lives <= 0
    }
  }
  rocks = rocks.filter((_, index) => !broken.has(index)).concat(babies)
  bolts = bolts.filter((_, index) => !spent.has(index))

  // A lost ship comes back in the middle once that area is clear.
  if (!ship.alive && !dead) {
    if (ship.respawn > 0) ship.respawn -= 1
    const clear = rocks.every((rock) => !near(rock.x, rock.y, AST_W / 2, AST_H / 2, rock.r + 70))
    if (ship.respawn === 0 && clear && !ufo) {
      Object.assign(ship, freshShip())
      events.push({ type: 'respawn' })
    }
  }

  let nextLife = state.nextLife
  if (score >= nextLife) {
    lives += 1
    nextLife += 10000
    events.push({ type: 'life' })
  }

  let wave = state.wave
  let waveDelay = state.waveDelay
  if (!dead && rocks.length === 0) {
    if (waveDelay === 0) waveDelay = 150
    else {
      waveDelay -= 1
      if (waveDelay === 0) {
        wave += 1
        rocks = waveRocks(wave, rand, ship)
        if (ship.alive) ship.inv = Math.max(ship.inv, 60)
        events.push({ type: 'wave', wave })
      }
    }
  }
  return { ship, rocks, bolts, ufo, ufoTimer, score, lives, dead, cool, wave, waveDelay, nextLife, events }
}
