export const BLOCK_COLS = 10
export const BLOCK_ROWS = 20

export type Grid = number[][]
/** `rot` is the rotation state, 0 (spawn), 1 (right), 2, 3 (left), used for wall kicks. */
export type Piece = { shape: number[][]; x: number; y: number; id: number; rot?: number }

/** Piece ids follow the guideline order: I, O, T, S, Z, J, L. */
export const PIECE_NAMES = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'] as const

const BASE: number[][][] = [
  [
    [0, 0, 0, 0],
    [1, 1, 1, 1],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ],
  [
    [1, 1],
    [1, 1],
  ],
  [
    [0, 1, 0],
    [1, 1, 1],
    [0, 0, 0],
  ],
  [
    [0, 1, 1],
    [1, 1, 0],
    [0, 0, 0],
  ],
  [
    [1, 1, 0],
    [0, 1, 1],
    [0, 0, 0],
  ],
  [
    [1, 0, 0],
    [1, 1, 1],
    [0, 0, 0],
  ],
  [
    [0, 0, 1],
    [1, 1, 1],
    [0, 0, 0],
  ],
]

export function emptyBoard(): Grid {
  return Array.from({ length: BLOCK_ROWS }, () => Array(BLOCK_COLS).fill(0))
}

/** Turns a shape a quarter clockwise. */
export function rotate(shape: number[][]): number[][] {
  const height = shape.length
  const width = shape[0].length
  const next = Array.from({ length: width }, () => Array(height).fill(0))
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) next[x][height - 1 - y] = shape[y][x]
  }
  return next
}

export function rotateBack(shape: number[][]): number[][] {
  return rotate(rotate(rotate(shape)))
}

/** A new piece in its spawn position, its top row at the top of the well. */
export function spawn(id: number): Piece {
  const kind = ((id % BASE.length) + BASE.length) % BASE.length
  const shape = BASE[kind].map((row) => row.slice())
  return { shape, x: shape.length === 2 ? 4 : 3, y: kind === 0 ? -1 : 0, id: kind, rot: 0 }
}

export function collides(board: Grid, piece: Piece): boolean {
  for (let y = 0; y < piece.shape.length; y += 1) {
    for (let x = 0; x < piece.shape[y].length; x += 1) {
      if (!piece.shape[y][x]) continue
      const bx = piece.x + x
      const by = piece.y + y
      if (bx < 0 || bx >= BLOCK_COLS || by >= BLOCK_ROWS) return true
      if (by >= 0 && board[by][bx]) return true
    }
  }
  return false
}

/** Moves a piece, or tries a new shape with simple sideways kicks. Null when blocked. */
export function nudge(board: Grid, piece: Piece, dx: number, dy: number, shape = piece.shape): Piece | null {
  const kicks = dx === 0 && shape !== piece.shape ? [0, -1, 1, -2, 2] : [0]
  for (const kick of kicks) {
    const next = { ...piece, shape, x: piece.x + dx + kick, y: piece.y + dy }
    if (!collides(board, next)) return next
  }
  return null
}

// Super Rotation System wall kicks, as [dx, dy] with y pointing down.
type Kick = [number, number]
const flip = (list: Kick[]): Kick[] => list.map(([x, y]) => [x, -y])
const JLSTZ: Record<string, Kick[]> = {
  '01': flip([
    [0, 0],
    [-1, 0],
    [-1, 1],
    [0, -2],
    [-1, -2],
  ]),
  '10': flip([
    [0, 0],
    [1, 0],
    [1, -1],
    [0, 2],
    [1, 2],
  ]),
  '12': flip([
    [0, 0],
    [1, 0],
    [1, -1],
    [0, 2],
    [1, 2],
  ]),
  '21': flip([
    [0, 0],
    [-1, 0],
    [-1, 1],
    [0, -2],
    [-1, -2],
  ]),
  '23': flip([
    [0, 0],
    [1, 0],
    [1, 1],
    [0, -2],
    [1, -2],
  ]),
  '32': flip([
    [0, 0],
    [-1, 0],
    [-1, -1],
    [0, 2],
    [-1, 2],
  ]),
  '30': flip([
    [0, 0],
    [-1, 0],
    [-1, -1],
    [0, 2],
    [-1, 2],
  ]),
  '03': flip([
    [0, 0],
    [1, 0],
    [1, 1],
    [0, -2],
    [1, -2],
  ]),
}
const I_KICKS: Record<string, Kick[]> = {
  '01': flip([
    [0, 0],
    [-2, 0],
    [1, 0],
    [-2, -1],
    [1, 2],
  ]),
  '10': flip([
    [0, 0],
    [2, 0],
    [-1, 0],
    [2, 1],
    [-1, -2],
  ]),
  '12': flip([
    [0, 0],
    [-1, 0],
    [2, 0],
    [-1, 2],
    [2, -1],
  ]),
  '21': flip([
    [0, 0],
    [1, 0],
    [-2, 0],
    [1, -2],
    [-2, 1],
  ]),
  '23': flip([
    [0, 0],
    [2, 0],
    [-1, 0],
    [2, 1],
    [-1, -2],
  ]),
  '32': flip([
    [0, 0],
    [-2, 0],
    [1, 0],
    [-2, -1],
    [1, 2],
  ]),
  '30': flip([
    [0, 0],
    [1, 0],
    [-2, 0],
    [1, -2],
    [-2, 1],
  ]),
  '03': flip([
    [0, 0],
    [-1, 0],
    [2, 0],
    [-1, 2],
    [2, -1],
  ]),
}

/** Rotates with Super Rotation System wall kicks. `dir` 1 is clockwise. Null when every kick is blocked. */
export function turn(board: Grid, piece: Piece, dir: 1 | -1): Piece | null {
  if (piece.id === 1) return piece
  const from = piece.rot ?? 0
  const to = (from + dir + 4) % 4
  const shape = dir === 1 ? rotate(piece.shape) : rotateBack(piece.shape)
  const kicks = (piece.id === 0 ? I_KICKS : JLSTZ)[`${from}${to}`]
  for (const [dx, dy] of kicks) {
    const next = { ...piece, shape, rot: to, x: piece.x + dx, y: piece.y + dy }
    if (!collides(board, next)) return next
  }
  return null
}

/** Where the piece would land if dropped straight down. */
export function ghost(board: Grid, piece: Piece): Piece {
  let landed = piece
  for (;;) {
    const next = { ...landed, y: landed.y + 1 }
    if (collides(board, next)) return landed
    landed = next
  }
}

export function lockPiece(board: Grid, piece: Piece): Grid {
  const next = board.map((row) => row.slice())
  for (let y = 0; y < piece.shape.length; y += 1) {
    for (let x = 0; x < piece.shape[y].length; x += 1) {
      if (!piece.shape[y][x]) continue
      const by = piece.y + y
      const bx = piece.x + x
      if (by >= 0 && by < BLOCK_ROWS && bx >= 0 && bx < BLOCK_COLS) next[by][bx] = piece.id + 1
    }
  }
  return next
}

/** True when any block of the piece sits above the top of the well. */
export function aboveTop(piece: Piece): boolean {
  return piece.shape.some((row, y) => row.some((bit) => bit && piece.y + y < 0))
}

export function fullRows(board: Grid): number[] {
  const rows: number[] = []
  board.forEach((row, y) => {
    if (row.every((cell) => cell !== 0)) rows.push(y)
  })
  return rows
}

export function clearLines(board: Grid): { board: Grid; cleared: number } {
  const kept = board.filter((row) => row.some((cell) => cell === 0))
  const cleared = board.length - kept.length
  const blank = Array.from({ length: cleared }, () => Array(BLOCK_COLS).fill(0))
  return { board: [...blank, ...kept], cleared }
}

/** Drop one row, or lock the piece and bring in `nextId`. `spawned` is true only when a new piece entered. */
export function drop(
  board: Grid,
  piece: Piece,
  nextId: number,
): { board: Grid; piece: Piece; cleared: number; dead: boolean; spawned: boolean } {
  const fallen = nudge(board, piece, 0, 1)
  if (fallen) return { board, piece: fallen, cleared: 0, dead: false, spawned: false }
  const lockedOut = aboveTop(piece)
  const locked = clearLines(lockPiece(board, piece))
  const spawned = spawn(nextId)
  const dead = lockedOut || collides(locked.board, spawned)
  return { board: locked.board, piece: spawned, cleared: locked.cleared, dead, spawned: true }
}

/** The 7-bag randomiser: every run of seven pieces holds each piece exactly once. */
export function sevenBag(rand: () => number): number[] {
  const bag = [0, 1, 2, 3, 4, 5, 6]
  for (let i = bag.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1))
    ;[bag[i], bag[j]] = [bag[j], bag[i]]
  }
  return bag
}

const LINE_POINTS = [0, 100, 300, 500, 800]

/** Guideline points for a clear: single 100, double 300, triple 500, four rows 800, times the level. */
export function lineScore(lines: number, level: number): number {
  return (LINE_POINTS[Math.min(4, lines)] ?? 0) * Math.max(1, level)
}

/** Rows fallen per 60 Hz frame at a level, on the guideline speed curve. */
export function gravity(level: number): number {
  const n = Math.max(1, Math.min(20, level)) - 1
  const seconds = Math.pow(0.8 - n * 0.007, n)
  return Math.min(20, 1 / (seconds * 60))
}

/** Level from cleared lines: one level per ten lines, from `start`. */
export function levelFor(lines: number, start = 1): number {
  return Math.max(start, start + Math.floor(lines / 10))
}
