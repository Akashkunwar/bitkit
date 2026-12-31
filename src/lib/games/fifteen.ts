/** Sliding puzzles of any square size. Tiles are 1..n²-1 in reading order with 0 for the gap. */

function sizeOf(tiles: number[]): number {
  return Math.round(Math.sqrt(tiles.length))
}

export function solvedFifteen(size = 4): number[] {
  return Array.from({ length: size * size }, (_, index) => (index === size * size - 1 ? 0 : index + 1))
}

/**
 * Whether a position can be slid back to order. Odd widths need an even
 * number of inversions; even widths also count the gap's row from the bottom.
 */
export function fifteenSolvable(tiles: number[]): boolean {
  const size = sizeOf(tiles)
  const values = tiles.filter(Boolean)
  let inversions = 0
  for (let i = 0; i < values.length; i += 1) {
    for (let j = i + 1; j < values.length; j += 1) if (values[i] > values[j]) inversions += 1
  }
  if (size % 2 === 1) return inversions % 2 === 0
  const rowFromBottom = size - Math.floor(tiles.indexOf(0) / size)
  return (inversions + rowFromBottom) % 2 === 1
}

/**
 * A uniformly random solvable, unsolved position. A random walk from the
 * solved board (the old approach) leaves most tiles near home; a shuffled
 * permutation with its parity fixed is a real puzzle.
 */
export function freshFifteen(rand: () => number, size = 4): number[] {
  const tiles = solvedFifteen(size)
  for (let i = tiles.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1))
    ;[tiles[i], tiles[j]] = [tiles[j], tiles[i]]
  }
  // Swapping two numbered tiles flips the parity without moving the gap.
  const swap = () => {
    const [a, b] = tiles.flatMap((tile, index) => (tile ? [index] : [])).slice(0, 2)
    ;[tiles[a], tiles[b]] = [tiles[b], tiles[a]]
  }
  if (!fifteenSolvable(tiles)) swap()
  if (fifteenSolved(tiles)) {
    // Two swaps keep it solvable and break the order.
    const [a, b, c] = tiles.flatMap((tile, index) => (tile ? [index] : [])).slice(0, 3)
    ;[tiles[a], tiles[b], tiles[c]] = [tiles[b], tiles[c], tiles[a]]
  }
  return tiles
}

/**
 * Slide toward the gap. A tile next to the gap moves into it; a tile further
 * along the gap's row or column pushes every tile between them, so one click
 * can move several. Returns the same array when nothing can move.
 */
export function slideFifteen(tiles: number[], index: number): number[] {
  const size = sizeOf(tiles)
  const blank = tiles.indexOf(0)
  if (index === blank || index < 0 || index >= tiles.length) return tiles
  const row = Math.floor(index / size)
  const col = index % size
  const br = Math.floor(blank / size)
  const bc = blank % size
  if (row !== br && col !== bc) return tiles
  const stride = row === br ? (col > bc ? 1 : -1) : row > br ? size : -size
  const next = tiles.slice()
  let gap = blank
  while (gap !== index) {
    next[gap] = next[gap + stride]
    gap += stride
  }
  next[index] = 0
  return next
}

/** How many tiles a slide at `index` would move (0 when it cannot). */
export function slideCount(tiles: number[], index: number): number {
  const size = sizeOf(tiles)
  const blank = tiles.indexOf(0)
  if (index === blank) return 0
  const row = Math.floor(index / size)
  const col = index % size
  const br = Math.floor(blank / size)
  const bc = blank % size
  if (row === br) return Math.abs(col - bc)
  if (col === bc) return Math.abs(row - br)
  return 0
}

/** The tile that an arrow key pushes into the gap: ArrowLeft moves the tile right of the gap. */
export function arrowTarget(tiles: number[], dir: 'left' | 'right' | 'up' | 'down'): number {
  const size = sizeOf(tiles)
  const blank = tiles.indexOf(0)
  const row = Math.floor(blank / size)
  const col = blank % size
  if (dir === 'left') return col < size - 1 ? blank + 1 : -1
  if (dir === 'right') return col > 0 ? blank - 1 : -1
  if (dir === 'up') return row < size - 1 ? blank + size : -1
  return row > 0 ? blank - size : -1
}

export function fifteenSolved(tiles: number[]) {
  return tiles.every((tile, index) => tile === (index === tiles.length - 1 ? 0 : index + 1))
}
