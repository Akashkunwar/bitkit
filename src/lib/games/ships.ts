import { mulberry32 } from './random'

/**
 * Sea Battle on a 10x10 sea with the classic five-ship fleet. A fleet grid
 * holds 0 for water or the ship's number (1-based index into FLEET). A shot
 * grid holds 0 unshot, 1 miss, 2 hit, 3 hit on a ship that has sunk. Sunk
 * ships are announced, as in the board game, so the computer may use that.
 */
export const SEA = 10
export const FLEET = [
  { name: 'Carrier', len: 5 },
  { name: 'Battleship', len: 4 },
  { name: 'Cruiser', len: 3 },
  { name: 'Submarine', len: 3 },
  { name: 'Destroyer', len: 2 },
] as const

export const MISS = 1
export const HIT = 2
export const SUNK = 3

export type Placement = { at: number; horiz: boolean }

export type Ships = {
  you: number[]
  them: number[]
  yourShots: number[]
  theirShots: number[]
  turn: 'you' | 'them'
  /** 0 playing, 1 you sank their fleet, 2 they sank yours. */
  over: 0 | 1 | 2
}

/** The squares a ship would cover, or null when it runs off the sea. */
export function shipCells(len: number, at: number, horiz: boolean): number[] | null {
  const row = Math.floor(at / SEA)
  const col = at % SEA
  if (at < 0 || (horiz ? col + len > SEA : row + len > SEA)) return null
  return Array.from({ length: len }, (_, i) => (horiz ? at + i : at + i * SEA))
}

/** Builds a fleet grid from placements; unplaced ships (at < 0) are skipped. */
export function fleetGrid(placements: Placement[]): number[] {
  const grid = Array(SEA * SEA).fill(0)
  placements.forEach((place, ship) => {
    if (place.at < 0) return
    shipCells(FLEET[ship].len, place.at, place.horiz)?.forEach((cell) => {
      grid[cell] = ship + 1
    })
  })
  return grid
}

/** The placements behind a fleet grid, for a saved game that carries on. */
export function placementsOf(grid: number[]): Placement[] {
  return FLEET.map((_, ship) => {
    const cells = grid.flatMap((cell, at) => (cell === ship + 1 ? [at] : []))
    return cells.length ? { at: cells[0], horiz: cells[1] === cells[0] + 1 } : { at: -1, horiz: true }
  })
}

export function canPlace(grid: number[], ship: number, at: number, horiz: boolean): boolean {
  const cells = shipCells(FLEET[ship].len, at, horiz)
  return !!cells && cells.every((cell) => grid[cell] === 0 || grid[cell] === ship + 1)
}

/** A random legal fleet. Ships never touch, not even at corners, so the sea reads clearly. */
export function randomPlacements(rand: () => number): Placement[] {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const placements: Placement[] = FLEET.map(() => ({ at: -1, horiz: true }))
    let ok = true
    for (let ship = 0; ship < FLEET.length && ok; ship += 1) {
      ok = false
      for (let tries = 0; tries < 200; tries += 1) {
        const horiz = rand() < 0.5
        const at = Math.floor(rand() * SEA * SEA)
        const cells = shipCells(FLEET[ship].len, at, horiz)
        if (!cells) continue
        const grid = fleetGrid(placements)
        const clear = cells.every((cell) => {
          const r = Math.floor(cell / SEA)
          const c = cell % SEA
          for (let dr = -1; dr <= 1; dr += 1) {
            for (let dc = -1; dc <= 1; dc += 1) {
              const rr = r + dr
              const cc = c + dc
              if (rr >= 0 && cc >= 0 && rr < SEA && cc < SEA && grid[rr * SEA + cc]) return false
            }
          }
          return true
        })
        if (!clear) continue
        placements[ship] = { at, horiz }
        ok = true
        break
      }
    }
    if (ok) return placements
  }
  // Practically unreachable; fall back to rows.
  return FLEET.map((_, ship) => ({ at: ship * 2 * SEA, horiz: true }))
}

export function freshShips(seed = 1, you?: number[]): Ships {
  const rand = mulberry32(seed)
  const mine = you ?? fleetGrid(randomPlacements(rand))
  return {
    you: mine,
    them: fleetGrid(randomPlacements(rand)),
    yourShots: Array(SEA * SEA).fill(0),
    theirShots: Array(SEA * SEA).fill(0),
    turn: 'you',
    over: 0,
  }
}

export type ShotResult = { shots: number[]; result: 'miss' | 'hit' | 'sunk'; ship: number }

/** Fires at `index` on `fleet`. Sinking a ship marks all its squares as sunk. */
export function fire(fleet: number[], shots: number[], index: number): ShotResult {
  const next = shots.slice()
  const ship = fleet[index]
  if (!ship) {
    next[index] = MISS
    return { shots: next, result: 'miss', ship: 0 }
  }
  next[index] = HIT
  const cells = fleet.flatMap((cell, at) => (cell === ship ? [at] : []))
  if (cells.every((at) => next[at] >= HIT)) {
    cells.forEach((at) => {
      next[at] = SUNK
    })
    return { shots: next, result: 'sunk', ship }
  }
  return { shots: next, result: 'hit', ship }
}

export function fleetSunk(fleet: number[], shots: number[]) {
  return fleet.every((cell, index) => cell === 0 || shots[index] >= HIT)
}

/** Ship numbers (1-based) that are still afloat. */
export function afloat(fleet: number[], shots: number[]): number[] {
  return FLEET.flatMap((_, ship) =>
    fleet.some((cell, index) => cell === ship + 1 && shots[index] < HIT) ? [ship + 1] : [],
  )
}

/** Your shot. The turn passes to the computer unless the game is over. */
export function shootThem(state: Ships, index: number): Ships {
  if (state.over || state.turn !== 'you' || state.yourShots[index]) return state
  const { shots } = fire(state.them, state.yourShots, index)
  if (fleetSunk(state.them, shots)) return { ...state, yourShots: shots, over: 1 }
  return { ...state, yourShots: shots, turn: 'them' }
}

export type Level = 'easy' | 'medium' | 'hard'

function neighbours(index: number): number[] {
  const row = Math.floor(index / SEA)
  const col = index % SEA
  const out: number[] = []
  if (row > 0) out.push(index - SEA)
  if (row < SEA - 1) out.push(index + SEA)
  if (col > 0) out.push(index - 1)
  if (col < SEA - 1) out.push(index + 1)
  return out
}

function pick<T>(list: T[], rand: () => number): T {
  return list[Math.floor(rand() * list.length)]
}

/** Squares hit but not yet known to belong to a sunk ship: the target-mode leads. */
function openHits(shots: number[]): number[] {
  return shots.flatMap((shot, index) => (shot === HIT ? [index] : []))
}

/** Where the computer fires next, given only what a player could know. */
export function aimShot(shots: number[], remaining: number[], level: Level, rand: () => number = Math.random): number {
  const open = shots.flatMap((shot, index) => (shot ? [] : [index]))
  if (!open.length) return -1
  const hits = openHits(shots)
  if (level === 'easy') {
    if (hits.length && rand() < 0.8) {
      const around = hits.flatMap((hit) => neighbours(hit).filter((cell) => !shots[cell]))
      if (around.length) return pick(around, rand)
    }
    return pick(open, rand)
  }
  if (level === 'medium') {
    if (hits.length) {
      // Extend a line of two or more hits first, then try around single hits.
      const line: number[] = []
      const isHit = (r: number, c: number) => r >= 0 && c >= 0 && r < SEA && c < SEA && shots[r * SEA + c] === HIT
      const isOpen = (r: number, c: number) => r >= 0 && c >= 0 && r < SEA && c < SEA && !shots[r * SEA + c]
      for (const hit of hits) {
        const row = Math.floor(hit / SEA)
        const col = hit % SEA
        for (const [dr, dc] of [
          [0, 1],
          [1, 0],
        ]) {
          if (!isHit(row + dr, col + dc) && !isHit(row - dr, col - dc)) continue
          let k = 1
          while (isHit(row + dr * k, col + dc * k)) k += 1
          if (isOpen(row + dr * k, col + dc * k)) line.push((row + dr * k) * SEA + col + dc * k)
          k = 1
          while (isHit(row - dr * k, col - dc * k)) k += 1
          if (isOpen(row - dr * k, col - dc * k)) line.push((row - dr * k) * SEA + col - dc * k)
        }
      }
      if (line.length) return pick(line, rand)
      const around = hits.flatMap((hit) => neighbours(hit).filter((cell) => !shots[cell]))
      if (around.length) return pick(around, rand)
    }
    const shortest = Math.min(...remaining)
    const parity = open.filter((index) => (Math.floor(index / SEA) + (index % SEA)) % shortest === 0)
    return pick(parity.length ? parity : open, rand)
  }
  // Hard: count every way the remaining ships could lie and fire at the busiest square.
  const heat = Array(SEA * SEA).fill(0)
  for (const len of remaining) {
    for (let at = 0; at < SEA * SEA; at += 1) {
      for (const horiz of [true, false]) {
        const cells = shipCells(len, at, horiz)
        if (!cells || cells.some((cell) => shots[cell] === MISS || shots[cell] === SUNK)) continue
        const covered = cells.filter((cell) => shots[cell] === HIT).length
        if (hits.length && !covered) continue
        const weight = covered ? 20 ** covered : 1
        for (const cell of cells) if (!shots[cell]) heat[cell] += weight
      }
    }
  }
  let best = -1
  const top: number[] = []
  for (const index of open) {
    // A light checkerboard preference while hunting, since every ship covers both colours.
    const value = heat[index] * (hits.length || (Math.floor(index / SEA) + (index % SEA)) % 2 === 0 ? 1 : 0.85)
    if (value > best) {
      best = value
      top.length = 0
      top.push(index)
    } else if (value === best) top.push(index)
  }
  return best > 0 ? pick(top, rand) : pick(open, rand)
}

/** The computer's shot at your fleet. */
export function cpuShoot(state: Ships, level: Level = 'hard', rand: () => number = Math.random): Ships {
  if (state.over || state.turn !== 'them') return state
  const remaining = afloat(state.you, state.theirShots).map((ship) => FLEET[ship - 1].len)
  const index = aimShot(state.theirShots, remaining, level, rand)
  if (index < 0) return { ...state, turn: 'you' }
  const { shots } = fire(state.you, state.theirShots, index)
  return { ...state, theirShots: shots, turn: 'you', over: fleetSunk(state.you, shots) ? 2 : 0 }
}
