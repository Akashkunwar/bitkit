export const MISS_W = 640
export const MISS_H = 480
export const GROUND = MISS_H - 40
/** Lowest point a counter-missile may be aimed at. */
export const AIM_FLOOR = GROUND - 34
export const BASE_X = [44, 320, 596]
export const CITY_X = [114, 172, 230, 410, 468, 526]
export const AMMO = 10
const BOOM_MAX = 34
const CHAIN_MAX = 28
const GROW = 16
const HOLD = 14
const SHRINK = 18

export type Warhead = {
  x0: number
  y0: number
  x: number
  y: number
  tx: number
  ty: number
  speed: number
  mirv: boolean
}
export type Counter = { x0: number; y0: number; x: number; y: number; tx: number; ty: number; speed: number }
export type Boom = { x: number; y: number; t: number; max: number; enemy: boolean; chain: number }
export type Base = { ammo: number; alive: boolean }
export type MissEvent =
  | { type: 'launch'; base: number }
  | { type: 'empty' }
  | { type: 'boom'; x: number; y: number; chain: number }
  | { type: 'kill'; x: number; y: number; points: number; chain: number }
  | { type: 'impact'; x: number; y: number }
  | { type: 'city'; index: number }
  | { type: 'base'; index: number }
  | { type: 'split'; x: number; y: number }
  | { type: 'bonus'; ammo: number; cities: number; points: number }
  | { type: 'wave'; wave: number }
  | { type: 'spare' }

export type Missile = {
  wave: number
  score: number
  cities: boolean[]
  bases: Base[]
  incoming: Warhead[]
  counters: Counter[]
  booms: Boom[]
  /** Warheads still to launch this wave. */
  toSpawn: number
  spawnTimer: number
  /** 'play' during a wave, 'bonus' while the tally shows between waves. */
  stage: 'play' | 'bonus'
  stageTimer: number
  lastBonus: { ammo: number; cities: number; points: number } | null
  spare: number
  nextSpare: number
  dead: boolean
  tick: number
  events: MissEvent[]
}

/** Score multiplier: x1 for waves 1–2, rising by one every two waves to x6. */
export function multiplier(wave: number): number {
  return Math.min(6, Math.ceil(wave / 2))
}

export function waveSize(wave: number): number {
  return Math.min(30, 8 + wave * 2)
}

export function freshMissile(): Missile {
  return {
    wave: 1,
    score: 0,
    cities: [true, true, true, true, true, true],
    bases: BASE_X.map(() => ({ ammo: AMMO, alive: true })),
    incoming: [],
    counters: [],
    booms: [],
    toSpawn: waveSize(1),
    spawnTimer: 90,
    stage: 'play',
    stageTimer: 0,
    lastBonus: null,
    spare: 0,
    nextSpare: 10000,
    dead: false,
    tick: 0,
    events: [],
  }
}

/** Current radius of an explosion: it swells, holds, then fades. */
export function boomRadius(boom: Boom): number {
  if (boom.t < GROW) return (boom.t / GROW) * boom.max
  if (boom.t < GROW + HOLD) return boom.max
  return Math.max(0, (1 - (boom.t - GROW - HOLD) / SHRINK) * boom.max)
}

function boomDone(boom: Boom) {
  return boom.t >= GROW + HOLD + SHRINK
}

/** The base that should answer a shot at `x`: the nearest one still standing with missiles. */
export function pickBase(state: Missile, x: number): number {
  let best = -1
  let bestDist = Infinity
  state.bases.forEach((base, index) => {
    if (!base.alive || base.ammo <= 0) return
    const dist = Math.abs(BASE_X[index] - x) - (index === 1 ? 40 : 0)
    if (dist < bestDist) {
      bestDist = dist
      best = index
    }
  })
  return best
}

/** Fires a counter-missile at a point, from `base` or the nearest base with ammo. */
export function launchMissile(state: Missile, x: number, y: number, base?: number): Missile {
  if (state.dead || state.stage !== 'play') return state
  const index = base ?? pickBase(state, x)
  const chosen = state.bases[index]
  if (index < 0 || !chosen || !chosen.alive || chosen.ammo <= 0) {
    return { ...state, events: [{ type: 'empty' }] }
  }
  const tx = Math.max(6, Math.min(MISS_W - 6, x))
  const ty = Math.max(14, Math.min(AIM_FLOOR, y))
  const bases = state.bases.map((b, i) => (i === index ? { ...b, ammo: b.ammo - 1 } : b))
  const sx = BASE_X[index]
  const sy = GROUND - 18
  return {
    ...state,
    bases,
    counters: state.counters.concat({ x0: sx, y0: sy, x: sx, y: sy, tx, ty, speed: index === 1 ? 10 : 7 }),
    events: [{ type: 'launch', base: index }],
  }
}

function targets(state: Missile): { x: number; y: number }[] {
  const list: { x: number; y: number }[] = []
  state.cities.forEach((alive, i) => {
    if (alive) list.push({ x: CITY_X[i], y: GROUND - 4 }, { x: CITY_X[i], y: GROUND - 4 })
  })
  state.bases.forEach((base, i) => {
    if (base.alive) list.push({ x: BASE_X[i], y: GROUND - 10 })
  })
  return list.length ? list : [{ x: MISS_W / 2, y: GROUND }]
}

function warhead(state: Missile, x0: number, y0: number, rand: () => number, mirv: boolean): Warhead {
  const pool = targets(state)
  const target = pool[Math.floor(rand() * pool.length)]
  const speed = Math.min(2, 0.55 + state.wave * 0.1) * (0.85 + rand() * 0.3)
  return { x0, y0, x: x0, y: y0, tx: target.x + (rand() - 0.5) * 10, ty: target.y, speed, mirv }
}

export function stepMissile(state: Missile, rand: () => number = Math.random): Missile {
  if (state.dead) return state
  const events: MissEvent[] = []
  const next: Missile = {
    ...state,
    cities: state.cities.slice(),
    bases: state.bases.map((base) => ({ ...base })),
    incoming: state.incoming.map((w) => ({ ...w })),
    counters: state.counters.map((c) => ({ ...c })),
    booms: state.booms.map((b) => ({ ...b, t: b.t + 1 })),
    tick: state.tick + 1,
    events,
  }

  if (next.stage === 'bonus') {
    next.stageTimer -= 1
    next.booms = next.booms.filter((b) => !boomDone(b))
    if (next.stageTimer <= 0) {
      next.wave += 1
      next.stage = 'play'
      next.bases = BASE_X.map(() => ({ ammo: AMMO, alive: true }))
      next.toSpawn = waveSize(next.wave)
      next.spawnTimer = 80
      if (next.spare > 0) {
        const lost = next.cities.findIndex((city) => !city)
        if (lost >= 0) {
          next.cities[lost] = true
          next.spare -= 1
          events.push({ type: 'spare' })
        }
      }
      events.push({ type: 'wave', wave: next.wave })
    }
    return next
  }

  // Launch warheads in small volleys from the top of the sky.
  next.spawnTimer -= 1
  if (next.toSpawn > 0 && next.spawnTimer <= 0) {
    const volley = Math.min(next.toSpawn, 1 + Math.floor(rand() * Math.min(4, 2 + next.wave / 3)))
    for (let i = 0; i < volley; i += 1) {
      const mirv = next.wave >= 2 && rand() < Math.min(0.35, 0.1 + next.wave * 0.03)
      next.incoming.push(warhead(next, 20 + rand() * (MISS_W - 40), 0, rand, mirv))
    }
    next.toSpawn -= volley
    next.spawnTimer = Math.max(50, 150 - next.wave * 8) + Math.floor(rand() * 60)
  }

  // Counter-missiles fly straight to their mark and burst there.
  const flying: Counter[] = []
  for (const c of next.counters) {
    const dx = c.tx - c.x
    const dy = c.ty - c.y
    const dist = Math.hypot(dx, dy)
    if (dist <= c.speed) {
      next.booms.push({ x: c.tx, y: c.ty, t: 0, max: BOOM_MAX, enemy: false, chain: 0 })
      events.push({ type: 'boom', x: c.tx, y: c.ty, chain: 0 })
    } else {
      c.x += (dx / dist) * c.speed
      c.y += (dy / dist) * c.speed
      flying.push(c)
    }
  }
  next.counters = flying

  // Warheads: move, maybe split, then check explosions and the ground.
  const mult = multiplier(next.wave)
  const alive: Warhead[] = []
  const born: Warhead[] = []
  for (const w of next.incoming) {
    const dx = w.tx - w.x0
    const dy = w.ty - w.y0
    const len = Math.hypot(dx, dy) || 1
    w.x += (dx / len) * w.speed
    w.y += (dy / len) * w.speed
    if (w.mirv && w.y > 110 + (w.x0 % 90) && w.y < 260) {
      w.mirv = false
      const parts = 1 + Math.floor(rand() * 2)
      for (let i = 0; i < parts; i += 1) {
        const child = warhead(next, w.x, w.y, rand, false)
        child.speed = w.speed
        born.push(child)
      }
      events.push({ type: 'split', x: w.x, y: w.y })
    }
    const hit = next.booms.find((b) => {
      const r = boomRadius(b)
      return r > 0 && (w.x - b.x) ** 2 + (w.y - b.y) ** 2 <= r * r
    })
    if (hit) {
      // A destroyed warhead bursts too, so well-placed shots chain.
      const points = hit.enemy ? 0 : 25 * mult
      next.score += points
      next.booms.push({ x: w.x, y: w.y, t: 0, max: CHAIN_MAX, enemy: hit.enemy, chain: hit.chain + 1 })
      events.push({ type: 'kill', x: w.x, y: w.y, points, chain: hit.chain + 1 })
      continue
    }
    if (w.y >= w.ty) {
      next.booms.push({ x: w.x, y: w.ty, t: 0, max: 24, enemy: true, chain: 0 })
      events.push({ type: 'impact', x: w.x, y: w.ty })
      next.cities.forEach((city, index) => {
        if (city && Math.abs(CITY_X[index] - w.x) < 24) {
          next.cities[index] = false
          events.push({ type: 'city', index })
        }
      })
      next.bases.forEach((base, index) => {
        if (base.alive && Math.abs(BASE_X[index] - w.x) < 26) {
          base.alive = false
          base.ammo = 0
          events.push({ type: 'base', index })
        }
      })
      continue
    }
    alive.push(w)
  }
  next.incoming = alive.concat(born)
  next.booms = next.booms.filter((b) => !boomDone(b))

  if (next.score >= next.nextSpare) {
    next.spare += 1
    next.nextSpare += 10000
  }

  if (next.cities.every((city) => !city) && next.spare === 0) {
    next.dead = true
    return next
  }

  if (next.toSpawn === 0 && next.incoming.length === 0 && next.counters.length === 0 && next.booms.length === 0) {
    const ammo = next.bases.reduce((sum, base) => sum + (base.alive ? base.ammo : 0), 0)
    const cities = next.cities.filter(Boolean).length
    const points = (ammo * 5 + cities * 100) * mult
    next.score += points
    next.lastBonus = { ammo, cities, points }
    next.stage = 'bonus'
    next.stageTimer = 200
    events.push({ type: 'bonus', ammo, cities, points })
  }
  return next
}
