export type Dir = 'left' | 'right' | 'up' | 'down'

function slideLeft(row: number[]): { row: number[]; score: number } {
  const tiles = row.filter((value) => value > 0)
  const out: number[] = []
  let score = 0
  for (let i = 0; i < tiles.length; i += 1) {
    if (tiles[i] === tiles[i + 1]) {
      const merged = tiles[i] * 2
      out.push(merged)
      score += merged
      i += 1
    } else {
      out.push(tiles[i])
    }
  }
  while (out.length < row.length) out.push(0)
  return { row: out, score }
}

function rotate(grid: number[][]): number[][] {
  const size = grid.length
  return Array.from({ length: size }, (_, x) => Array.from({ length: size }, (_, y) => grid[size - 1 - y][x]))
}

/** Slide every row toward `dir`. Equal tiles that meet merge once. */
export function moveGrid(grid: number[][], dir: Dir): { grid: number[][]; score: number; moved: boolean } {
  const turns = { left: 0, down: 1, right: 2, up: 3 }[dir]
  let turned = grid.map((row) => row.slice())
  for (let i = 0; i < turns; i += 1) turned = rotate(turned)
  let score = 0
  const slid = turned.map((row) => {
    const next = slideLeft(row)
    score += next.score
    return next.row
  })
  let back = slid
  for (let i = 0; i < (4 - turns) % 4; i += 1) back = rotate(back)
  const moved = back.some((row, y) => row.some((value, x) => value !== grid[y][x]))
  return { grid: back, score, moved }
}

export function emptySlide(): number[][] {
  return Array.from({ length: 4 }, () => Array(4).fill(0))
}

export function movesLeft(grid: number[][]): boolean {
  return (['left', 'right', 'up', 'down'] as const).some((dir) => moveGrid(grid, dir).moved)
}

export function reached2048(grid: number[][]): boolean {
  return grid.some((row) => row.some((value) => value >= 2048))
}

export function spawnRandom(grid: number[][], rand: () => number): number[][] {
  const open: { x: number; y: number }[] = []
  grid.forEach((row, y) => row.forEach((cell, x) => cell === 0 && open.push({ x, y })))
  if (!open.length) return grid
  const spot = open[Math.floor(rand() * open.length)]
  const value = rand() < 0.9 ? 2 : 4
  return grid.map((row, y) => row.map((cell, x) => (x === spot.x && y === spot.y ? value : cell)))
}

export function spawnTile(grid: number[][], value: number, index: number): number[][] {
  const open: { x: number; y: number }[] = []
  grid.forEach((row, y) => row.forEach((cell, x) => cell === 0 && open.push({ x, y })))
  if (!open.length) return grid
  const spot = open[index % open.length]
  return grid.map((row, y) => row.map((cell, x) => (x === spot.x && y === spot.y ? value : cell)))
}

/**
 * Tiles with identities, so a view can animate each one sliding and merging.
 * `kind` marks what happened on the last move: 'new' spawned, 'merged' the
 * sum of two tiles, 'gone' a tile that slid into a merge and should fade out.
 */
export type Tile = { id: number; value: number; row: number; col: number; kind?: 'new' | 'merged' | 'gone' }

export function tilesToGrid(tiles: Tile[], size = 4): number[][] {
  const grid = Array.from({ length: size }, () => Array<number>(size).fill(0))
  for (const tile of tiles) if (tile.kind !== 'gone') grid[tile.row][tile.col] = tile.value
  return grid
}

export function gridToTiles(grid: number[][], startId = 1): Tile[] {
  const tiles: Tile[] = []
  let id = startId
  grid.forEach((row, r) => row.forEach((value, c) => value && tiles.push({ id: id++, value, row: r, col: c })))
  return tiles
}

/** Slide tiles toward `dir`. Equal tiles that meet merge once per move, as in `moveGrid`. */
export function slideTiles(
  tiles: Tile[],
  dir: Dir,
  startId: number,
  size = 4,
): { tiles: Tile[]; score: number; moved: boolean; nextId: number; best: number } {
  const live = tiles.filter((tile) => tile.kind !== 'gone')
  const horizontal = dir === 'left' || dir === 'right'
  const forward = dir === 'left' || dir === 'up'
  const out: Tile[] = []
  let id = startId
  let score = 0
  let moved = false
  let best = 0
  for (let line = 0; line < size; line += 1) {
    const row = live
      .filter((tile) => (horizontal ? tile.row === line : tile.col === line))
      .sort((a, b) => (horizontal ? a.col - b.col : a.row - b.row) * (forward ? 1 : -1))
    let pos = -1
    let last: { tile: Tile; mergeable: boolean } | null = null
    for (const tile of row) {
      const at = (p: number) => {
        const slot = forward ? p : size - 1 - p
        return horizontal ? { row: line, col: slot } : { row: slot, col: line }
      }
      if (last && last.mergeable && last.tile.value === tile.value) {
        const spot = at(pos)
        last.tile.kind = 'gone'
        out.push({ ...tile, ...spot, kind: 'gone' })
        const value = tile.value * 2
        out.push({ id: id++, value, ...spot, kind: 'merged' })
        score += value
        best = Math.max(best, value)
        last.mergeable = false
        moved = true
        continue
      }
      pos += 1
      const spot = at(pos)
      if (spot.row !== tile.row || spot.col !== tile.col) moved = true
      const placed: Tile = { id: tile.id, value: tile.value, ...spot }
      out.push(placed)
      last = { tile: placed, mergeable: true }
    }
  }
  return { tiles: out, score, moved, nextId: id, best }
}

/** Drop a 2 (or, one time in ten, a 4) on a random empty cell. */
export function spawnTileAt(
  tiles: Tile[],
  rand: () => number,
  id: number,
  size = 4,
): { tiles: Tile[]; spawned: boolean } {
  const grid = tilesToGrid(tiles, size)
  const open: { row: number; col: number }[] = []
  grid.forEach((row, r) => row.forEach((cell, c) => cell === 0 && open.push({ row: r, col: c })))
  if (!open.length) return { tiles, spawned: false }
  const spot = open[Math.floor(rand() * open.length)]
  const value = rand() < 0.9 ? 2 : 4
  return { tiles: [...tiles, { id, value, ...spot, kind: 'new' }], spawned: true }
}
