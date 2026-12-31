export type MinesLevel = 'beginner' | 'intermediate' | 'expert'

export const MINES_LEVELS: Record<MinesLevel, { cols: number; rows: number; mines: number }> = {
  beginner: { cols: 9, rows: 9, mines: 10 },
  intermediate: { cols: 16, rows: 16, mines: 40 },
  expert: { cols: 30, rows: 16, mines: 99 },
}

export function emptyMask(cols: number, rows: number, value: boolean): boolean[][] {
  return Array.from({ length: rows }, () => Array(cols).fill(value))
}

/**
 * Lay mines anywhere except the first click and, when there is room, its
 * eight neighbours, so the first click always opens an area.
 */
export function placeMines(
  cols: number,
  rows: number,
  count: number,
  safeX: number,
  safeY: number,
  seed: number,
): boolean[][] {
  const near: { x: number; y: number }[] = []
  const far: { x: number; y: number }[] = []
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < cols; x += 1) {
      if (x === safeX && y === safeY) continue
      if (Math.abs(x - safeX) <= 1 && Math.abs(y - safeY) <= 1) near.push({ x, y })
      else far.push({ x, y })
    }
  }
  let state = seed >>> 0
  const rand = () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const shuffle = (spots: { x: number; y: number }[]) => {
    for (let i = spots.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rand() * (i + 1))
      ;[spots[i], spots[j]] = [spots[j], spots[i]]
    }
    return spots
  }
  // Neighbours of the first click only take mines when the far cells run out.
  const spots = [...shuffle(far), ...shuffle(near)]
  const mines = emptyMask(cols, rows, false)
  for (const spot of spots.slice(0, Math.min(count, spots.length))) mines[spot.y][spot.x] = true
  return mines
}

export function adjacent(mines: boolean[][], x: number, y: number): number {
  let count = 0
  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      if (!dx && !dy) continue
      const ny = y + dy
      const nx = x + dx
      if (mines[ny]?.[nx]) count += 1
    }
  }
  return count
}

/** Every cell's neighbouring-mine count, computed once per board. */
export function countAll(mines: boolean[][]): number[][] {
  return mines.map((row, y) => row.map((_, x) => adjacent(mines, x, y)))
}

/** Open a cell. A zero opens its neighbours. A mine opens every mine. */
export function reveal(
  mines: boolean[][],
  opened: boolean[][],
  x: number,
  y: number,
  flags?: boolean[][],
): { opened: boolean[][]; hit: boolean } {
  if (opened[y][x]) return { opened, hit: false }
  if (mines[y][x]) {
    return { opened: mines.map((row, yy) => row.map((mine, xx) => opened[yy][xx] || mine)), hit: true }
  }
  const next = opened.map((row) => row.slice())
  const stack = [[x, y]]
  while (stack.length) {
    const [cx, cy] = stack.pop() as [number, number]
    if (cy < 0 || cx < 0 || cy >= next.length || cx >= next[0].length) continue
    if (next[cy][cx] || mines[cy][cx]) continue
    // A flood fill stops at flags the player placed, as in the classic game.
    if (flags?.[cy][cx] && (cx !== x || cy !== y)) continue
    next[cy][cx] = true
    if (adjacent(mines, cx, cy) !== 0) continue
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        const ny = cy + dy
        const nx = cx + dx
        if (next[ny]?.[nx] === false) stack.push([nx, ny])
      }
    }
  }
  return { opened: next, hit: false }
}

export function flagsAround(flags: boolean[][], x: number, y: number): number {
  let count = 0
  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      if ((dx || dy) && flags[y + dy]?.[x + dx]) count += 1
    }
  }
  return count
}

/**
 * Chord: on an open number with that many flags around it, open every other
 * covered neighbour at once. A wrong flag means a mine goes off; `boom` is the
 * first mine hit.
 */
export function chord(
  mines: boolean[][],
  opened: boolean[][],
  flags: boolean[][],
  x: number,
  y: number,
): { opened: boolean[][]; hit: boolean; boom: { x: number; y: number } | null; changed: boolean } {
  const none = { opened, hit: false, boom: null, changed: false }
  if (!opened[y]?.[x]) return none
  const count = adjacent(mines, x, y)
  if (!count || flagsAround(flags, x, y) !== count) return none
  let next = opened
  let boom: { x: number; y: number } | null = null
  let changed = false
  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      const nx = x + dx
      const ny = y + dy
      if ((!dx && !dy) || next[ny]?.[nx] !== false || flags[ny][nx]) continue
      changed = true
      if (mines[ny][nx]) {
        boom ??= { x: nx, y: ny }
        continue
      }
      next = reveal(mines, next, nx, ny, flags).opened
    }
  }
  if (boom) return { ...reveal(mines, next, boom.x, boom.y), boom, changed: true }
  return { opened: next, hit: false, boom: null, changed }
}

/** Won when every safe cell is open. */
export function minesCleared(mines: boolean[][], opened: boolean[][]): boolean {
  return mines.every((row, y) => row.every((mine, x) => mine || opened[y][x]))
}
