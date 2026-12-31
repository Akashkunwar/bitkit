import { nextRandom } from './random'

/**
 * Blob Arena. Every player, you included, is a set of cells. A cell eats food
 * pellets and any cell at most 80% of its mass that it nearly covers. Big
 * cells are slow. Split (Space) throws half a cell forward to catch prey;
 * the halves merge again after a while. Spiky viruses burst any cell large
 * enough to swallow them. `stepBlob` advances the state in place.
 */

export const BLOB_WORLD = 2400
export const PELLETS = 1100
export const VIRUSES = 12
export const START_MASS = 14
export const SHIELD_FRAMES = 180
const VIRUS_MASS = 100
const MAX_CELLS = 16
const EAT_RATIO = 1.25

export type BlobCell = {
  id: number
  owner: number
  x: number
  y: number
  /** Extra velocity from a split or a virus burst, decaying each frame. */
  vx: number
  vy: number
  mass: number
  /** Frames until this cell may merge with its siblings. */
  merge: number
}

export type BlobOwner = {
  id: number
  name: string
  color: string
  bot: boolean
  alive: boolean
  respawn: number
  tx: number
  ty: number
  think: number
  aggression: number
  peak: number
  /** Who ate this owner's last cell. */
  eatenBy: number
}

export type BlobFood = { x: number; y: number; hue: number }
export type BlobShot = { x: number; y: number; vx: number; vy: number; mass: number; color: string }
export type BlobVirus = { x: number; y: number }

export type BlobEvent =
  | { type: 'eat'; eater: number; eaten: number; x: number; y: number; mass: number; color: string; kill: boolean }
  | { type: 'pop'; owner: number; x: number; y: number }
  | { type: 'split'; owner: number }
  | { type: 'pellet'; owner: number }
  | { type: 'death'; by: number }

export type BlobLevel = 'relaxed' | 'normal' | 'fierce'

export type BlobGame = {
  cells: BlobCell[]
  owners: BlobOwner[]
  food: BlobFood[]
  shots: BlobShot[]
  viruses: BlobVirus[]
  nextId: number
  seed: number
  frame: number
  dead: boolean
  peak: number
  kills: number
  level: BlobLevel
  /** Frames left in which nothing can eat the player, after spawning. */
  shield: number
  events: BlobEvent[]
}

export type BlobInput = {
  /** Where the player's cells head, in world units. */
  tx: number
  ty: number
  split?: boolean
  eject?: boolean
}

const BOT_COUNT: Record<BlobLevel, number> = { relaxed: 10, normal: 14, fierce: 18 }
const SMARTS: Record<BlobLevel, number> = { relaxed: 0.45, normal: 0.75, fierce: 1 }

export function radius(mass: number): number {
  return Math.sqrt(mass) * 4
}

export function speedOf(mass: number): number {
  return 4.4 * Math.pow(mass, -0.2)
}

function rand(state: BlobGame) {
  const next = nextRandom(state.seed)
  state.seed = next.seed
  return next.value
}

const NAMES = [
  'Mossy',
  'Pixel',
  'Nova',
  'Bramble',
  'Echo',
  'Juniper',
  'Quill',
  'Rook',
  'Sable',
  'Tango',
  'Umber',
  'Vex',
  'Wren',
  'Zephyr',
  'Ember',
  'Fable',
  'Gizmo',
  'Hazel',
  'Indigo',
  'Kestrel',
]
const COLORS = [
  '#ff6b5b',
  '#ff9f43',
  '#ffd54a',
  '#2dd4bf',
  '#67e8f9',
  '#60a5fa',
  '#b794f6',
  '#f472b6',
  '#f0a35e',
  '#7dd3fc',
]

function pellet(state: BlobGame): BlobFood {
  return {
    x: 20 + rand(state) * (BLOB_WORLD - 40),
    y: 20 + rand(state) * (BLOB_WORLD - 40),
    hue: Math.floor(rand(state) * 360),
  }
}

/** A spawn point away from anything big enough to eat a newcomer. */
function openSpot(state: BlobGame, margin = 150) {
  let best = { x: BLOB_WORLD / 2, y: BLOB_WORLD / 2 }
  let bestGap = -1
  for (let tries = 0; tries < 12; tries += 1) {
    const x = margin + rand(state) * (BLOB_WORLD - margin * 2)
    const y = margin + rand(state) * (BLOB_WORLD - margin * 2)
    let gap = Infinity
    for (const cell of state.cells) gap = Math.min(gap, Math.hypot(cell.x - x, cell.y - y) - radius(cell.mass))
    if (gap > bestGap) {
      bestGap = gap
      best = { x, y }
    }
    if (gap > 400) break
  }
  return best
}

function spawn(state: BlobGame, owner: BlobOwner, mass: number) {
  const spot = openSpot(state, owner.bot ? 150 : 500)
  state.cells.push({ id: state.nextId++, owner: owner.id, x: spot.x, y: spot.y, vx: 0, vy: 0, mass, merge: 0 })
  owner.alive = true
  owner.tx = spot.x
  owner.ty = spot.y
}

export function freshBlob(seed = 5, level: BlobLevel = 'normal'): BlobGame {
  const state: BlobGame = {
    cells: [],
    owners: [],
    food: [],
    shots: [],
    viruses: [],
    nextId: 1,
    seed,
    frame: 0,
    dead: false,
    peak: START_MASS,
    kills: 0,
    level,
    shield: SHIELD_FRAMES,
    events: [],
  }
  for (let i = 0; i < PELLETS; i += 1) state.food.push(pellet(state))
  for (let i = 0; i < VIRUSES; i += 1)
    state.viruses.push({ x: 200 + rand(state) * (BLOB_WORLD - 400), y: 200 + rand(state) * (BLOB_WORLD - 400) })
  const you: BlobOwner = {
    id: 0,
    name: 'You',
    color: '#c9f150',
    bot: false,
    alive: true,
    respawn: 0,
    tx: BLOB_WORLD / 2,
    ty: BLOB_WORLD / 2,
    think: 0,
    aggression: 0,
    peak: START_MASS,
    eatenBy: -1,
  }
  state.owners.push(you)
  const start = Math.floor(rand(state) * NAMES.length)
  for (let i = 1; i <= BOT_COUNT[level]; i += 1) {
    const owner: BlobOwner = {
      id: i,
      name: NAMES[(start + i) % NAMES.length],
      color: COLORS[i % COLORS.length],
      bot: true,
      alive: false,
      respawn: 0,
      tx: 0,
      ty: 0,
      think: Math.floor(rand(state) * 8),
      aggression: 0.3 + rand(state) * 0.7,
      peak: 0,
      eatenBy: -1,
    }
    state.owners.push(owner)
    // A spread of sizes so there is always something to chase and something to fear.
    spawn(state, owner, 10 + Math.pow(rand(state), 2) * 140)
  }
  // The player spawns last, in the clearest spot left.
  spawn(state, you, START_MASS)
  return state
}

export function massOf(state: BlobGame, owner: number): number {
  let total = 0
  for (const cell of state.cells) if (cell.owner === owner) total += cell.mass
  return total
}

function think(state: BlobGame, owner: BlobOwner) {
  const mine = state.cells.filter((cell) => cell.owner === owner.id)
  if (!mine.length) return
  const main = mine.reduce((a, b) => (b.mass > a.mass ? b : a))
  const r = radius(main.mass)
  const smart = SMARTS[state.level]
  const vision = 260 + r * 4
  let fx = 0
  let fy = 0
  let prey: BlobCell | null = null
  let preyScore = 0
  for (const other of state.cells) {
    if (other.owner === owner.id) continue
    const dx = other.x - main.x
    const dy = other.y - main.y
    const dist = Math.hypot(dx, dy) || 1
    if (dist > vision + radius(other.mass)) continue
    if (other.mass > main.mass * EAT_RATIO) {
      // Flee harder the closer and bigger the threat.
      const gap = Math.max(1, dist - radius(other.mass))
      const weight = (smart * 260) / gap
      fx -= (dx / dist) * weight
      fy -= (dy / dist) * weight
    } else if (main.mass > other.mass * EAT_RATIO && !(other.owner === 0 && state.shield > 0)) {
      const score = (other.mass / (dist + 60)) * (0.6 + owner.aggression)
      if (score > preyScore) {
        preyScore = score
        prey = other
      }
    }
  }
  if (main.mass > VIRUS_MASS * EAT_RATIO) {
    for (const virus of state.viruses) {
      const dx = virus.x - main.x
      const dy = virus.y - main.y
      const dist = Math.hypot(dx, dy) || 1
      if (dist < r + 120) {
        fx -= (dx / dist) * 1.5
        fy -= (dy / dist) * 1.5
      }
    }
  }
  const fleeing = Math.hypot(fx, fy) > 0.6
  if (fleeing) {
    owner.tx = main.x + fx * 200
    owner.ty = main.y + fy * 200
  } else if (prey) {
    owner.tx = prey.x
    owner.ty = prey.y
    const dist = Math.hypot(prey.x - main.x, prey.y - main.y)
    if (
      smart > 0.6 &&
      mine.length < 4 &&
      main.mass > prey.mass * 2.6 &&
      dist < r + 260 &&
      rand(state) < owner.aggression * 0.35 * smart
    ) {
      split(state, owner.id)
    }
  } else {
    // Graze: head for the nearest pellet, with a little wander.
    let best: BlobFood | null = null
    let bestDist = Infinity
    for (const food of state.food) {
      const d = Math.abs(food.x - main.x) + Math.abs(food.y - main.y)
      if (d < bestDist) {
        bestDist = d
        best = food
      }
    }
    if (best) {
      owner.tx = best.x + (rand(state) - 0.5) * 40
      owner.ty = best.y + (rand(state) - 0.5) * 40
    }
  }
  // Stay off the walls.
  const pad = r + 40
  owner.tx = Math.max(pad, Math.min(BLOB_WORLD - pad, owner.tx))
  owner.ty = Math.max(pad, Math.min(BLOB_WORLD - pad, owner.ty))
}

export function split(state: BlobGame, ownerId: number) {
  const owner = state.owners[ownerId]
  const mine = state.cells.filter((cell) => cell.owner === ownerId)
  let count = mine.length
  let did = false
  for (const cell of mine) {
    if (count >= MAX_CELLS || cell.mass < 36) continue
    const dx = owner.tx - cell.x
    const dy = owner.ty - cell.y
    const d = Math.hypot(dx, dy) || 1
    cell.mass /= 2
    const merge = mergeTime(cell.mass)
    cell.merge = merge
    state.cells.push({
      id: state.nextId++,
      owner: ownerId,
      x: cell.x + (dx / d) * radius(cell.mass),
      y: cell.y + (dy / d) * radius(cell.mass),
      vx: (dx / d) * 15,
      vy: (dy / d) * 15,
      mass: cell.mass,
      merge,
    })
    count += 1
    did = true
  }
  if (did) state.events.push({ type: 'split', owner: ownerId })
}

function mergeTime(mass: number) {
  return Math.round(60 * (9 + mass * 0.012))
}

function eject(state: BlobGame, ownerId: number) {
  const owner = state.owners[ownerId]
  for (const cell of state.cells) {
    if (cell.owner !== ownerId || cell.mass < 36) continue
    const dx = owner.tx - cell.x
    const dy = owner.ty - cell.y
    const d = Math.hypot(dx, dy) || 1
    cell.mass -= 14
    const r = radius(cell.mass) + 8
    state.shots.push({
      x: cell.x + (dx / d) * r,
      y: cell.y + (dy / d) * r,
      vx: (dx / d) * 13,
      vy: (dy / d) * 13,
      mass: 12,
      color: owner.color,
    })
  }
}

function burst(state: BlobGame, cell: BlobCell) {
  const count = state.cells.filter((other) => other.owner === cell.owner).length
  const pieces = Math.min(MAX_CELLS - count, 7)
  if (pieces <= 0) return
  const share = cell.mass / (pieces + 1)
  cell.mass = share
  cell.merge = mergeTime(share)
  for (let i = 0; i < pieces; i += 1) {
    const a = (i / pieces) * Math.PI * 2 + rand(state)
    state.cells.push({
      id: state.nextId++,
      owner: cell.owner,
      x: cell.x,
      y: cell.y,
      vx: Math.cos(a) * 11,
      vy: Math.sin(a) * 11,
      mass: share,
      merge: mergeTime(share),
    })
  }
  state.events.push({ type: 'pop', owner: cell.owner, x: cell.x, y: cell.y })
}

export function stepBlob(state: BlobGame, input: BlobInput): BlobGame {
  state.events = []
  state.frame += 1
  if (state.shield > 0) state.shield -= 1
  const you = state.owners[0]
  if (!state.dead) {
    you.tx = input.tx
    you.ty = input.ty
    if (input.split) split(state, 0)
    if (input.eject) eject(state, 0)
  }
  for (const owner of state.owners) {
    if (!owner.bot) continue
    if (!owner.alive) {
      owner.respawn -= 1
      if (owner.respawn <= 0) spawn(state, owner, 10 + rand(state) * 20)
      continue
    }
    owner.think -= 1
    if (owner.think <= 0) {
      owner.think = 8
      think(state, owner)
    }
  }

  // Move.
  for (const cell of state.cells) {
    const owner = state.owners[cell.owner]
    const dx = owner.tx - cell.x
    const dy = owner.ty - cell.y
    const d = Math.hypot(dx, dy)
    const r = radius(cell.mass)
    if (d > 1) {
      const pace = speedOf(cell.mass) * Math.min(1, d / Math.max(30, r))
      cell.x += (dx / d) * pace
      cell.y += (dy / d) * pace
    }
    cell.x += cell.vx
    cell.y += cell.vy
    cell.vx *= 0.88
    cell.vy *= 0.88
    if (cell.merge > 0) cell.merge -= 1
    if (cell.mass > 120) cell.mass *= 0.99996
    const edge = r * 0.4
    cell.x = Math.max(edge, Math.min(BLOB_WORLD - edge, cell.x))
    cell.y = Math.max(edge, Math.min(BLOB_WORLD - edge, cell.y))
  }

  for (const shot of state.shots) {
    shot.x = Math.max(10, Math.min(BLOB_WORLD - 10, shot.x + shot.vx))
    shot.y = Math.max(10, Math.min(BLOB_WORLD - 10, shot.y + shot.vy))
    shot.vx *= 0.9
    shot.vy *= 0.9
  }

  // Siblings push apart until they may merge.
  const cells = state.cells
  for (let i = 0; i < cells.length; i += 1) {
    const a = cells[i]
    for (let j = i + 1; j < cells.length; j += 1) {
      const b = cells[j]
      if (a.owner !== b.owner || (a.merge <= 0 && b.merge <= 0)) continue
      const dx = b.x - a.x
      const dy = b.y - a.y
      const d = Math.hypot(dx, dy) || 0.01
      const overlap = radius(a.mass) + radius(b.mass) - d
      if (overlap <= 0 || Math.hypot(a.vx, a.vy) + Math.hypot(b.vx, b.vy) > 6) continue
      const push = overlap * 0.25
      const total = a.mass + b.mass
      a.x -= (dx / d) * push * (b.mass / total)
      a.y -= (dy / d) * push * (b.mass / total)
      b.x += (dx / d) * push * (a.mass / total)
      b.y += (dy / d) * push * (a.mass / total)
    }
  }

  // Food.
  for (const cell of cells) {
    const r = radius(cell.mass)
    for (let i = 0; i < state.food.length; i += 1) {
      const food = state.food[i]
      const dx = food.x - cell.x
      if (dx > r || dx < -r) continue
      const dy = food.y - cell.y
      if (dy > r || dy < -r || dx * dx + dy * dy > r * r) continue
      cell.mass += 1
      state.food[i] = pellet(state)
      if (cell.owner === 0) state.events.push({ type: 'pellet', owner: 0 })
    }
    for (let i = state.shots.length - 1; i >= 0; i -= 1) {
      const shot = state.shots[i]
      if (Math.hypot(shot.vx, shot.vy) > 6 || cell.mass < shot.mass * 1.2) continue
      if (Math.hypot(shot.x - cell.x, shot.y - cell.y) < r) {
        cell.mass += shot.mass
        state.shots.splice(i, 1)
      }
    }
  }

  // Viruses burst big cells.
  for (let v = state.viruses.length - 1; v >= 0; v -= 1) {
    const virus = state.viruses[v]
    const vr = radius(VIRUS_MASS)
    for (const cell of cells) {
      if (cell.mass < VIRUS_MASS * EAT_RATIO) continue
      if (Math.hypot(virus.x - cell.x, virus.y - cell.y) < radius(cell.mass) - vr * 0.4) {
        cell.mass += VIRUS_MASS * 0.5
        burst(state, cell)
        state.viruses[v] = { x: 200 + rand(state) * (BLOB_WORLD - 400), y: 200 + rand(state) * (BLOB_WORLD - 400) }
        break
      }
    }
  }

  // Cells eat cells, and siblings merge.
  const gone = new Set<number>()
  const sorted = [...cells].sort((a, b) => b.mass - a.mass)
  for (const big of sorted) {
    if (gone.has(big.id)) continue
    const rb = radius(big.mass)
    for (const small of sorted) {
      if (small === big || gone.has(small.id) || small.mass > big.mass) continue
      const sibling = small.owner === big.owner
      if (sibling ? big.merge > 0 || small.merge > 0 : big.mass < small.mass * EAT_RATIO) continue
      if (!sibling && state.shield > 0 && (small.owner === 0 || big.owner === 0)) continue
      const d = Math.hypot(small.x - big.x, small.y - big.y)
      if (d > rb - radius(small.mass) * (sibling ? 0.1 : 0.35)) continue
      big.mass += small.mass
      gone.add(small.id)
      if (!sibling) {
        const victim = state.owners[small.owner]
        const kill = !cells.some((c) => c.owner === small.owner && c !== small && !gone.has(c.id))
        if (kill) victim.eatenBy = big.owner
        if (big.owner === 0 && kill) state.kills += 1
        state.events.push({
          type: 'eat',
          eater: big.owner,
          eaten: small.owner,
          x: small.x,
          y: small.y,
          mass: Math.round(small.mass),
          color: victim.color,
          kill,
        })
      }
    }
  }
  if (gone.size) state.cells = cells.filter((cell) => !gone.has(cell.id))

  for (const owner of state.owners) {
    const total = massOf(state, owner.id)
    owner.peak = Math.max(owner.peak, total)
    if (owner.alive && total === 0) {
      owner.alive = false
      owner.respawn = 180
      if (!owner.bot && !state.dead) {
        state.dead = true
        state.events.push({ type: 'death', by: owner.eatenBy })
      }
    }
  }
  state.peak = Math.max(state.peak, Math.floor(massOf(state, 0)))
  return state
}

/** Owners ranked by total mass, largest first. */
export function blobRanking(state: BlobGame) {
  return state.owners
    .map((owner) => ({ owner, mass: massOf(state, owner.id) }))
    .filter((row) => row.mass > 0)
    .sort((a, b) => b.mass - a.mass)
}
