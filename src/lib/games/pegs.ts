/** English peg solitaire: 33 holes in a cross, every hole but the centre filled. */
const SHAPE = ['..***..', '..***..', '*******', '***O***', '*******', '..***..', '..***..']

export const PEG_COLS = 7
export const PEG_CENTRE = 24
export const PEG_START = 32

export type Pegs = { cells: string[]; selected: number; won: boolean }

export function freshPegs(): Pegs {
  return { cells: SHAPE.join('').split(''), selected: -1, won: false }
}

export function canJump(cells: string[], from: number, to: number) {
  if (cells[from] !== '*' || cells[to] !== 'O') return false
  const row = Math.floor(from / 7)
  const col = from % 7
  const tr = Math.floor(to / 7)
  const tc = to % 7
  if (!((row === tr && Math.abs(col - tc) === 2) || (col === tc && Math.abs(row - tr) === 2))) return false
  const mid = ((row + tr) / 2) * 7 + (col + tc) / 2
  return cells[mid] === '*'
}

/** Holes the peg at `from` can jump into. */
export function pegTargets(cells: string[], from: number): number[] {
  if (cells[from] !== '*') return []
  return [from - 14, from + 14, from - 2, from + 2].filter(
    (to) =>
      to >= 0 &&
      to < cells.length &&
      (Math.abs(to - from) === 14 || Math.floor(to / 7) === Math.floor(from / 7)) &&
      canJump(cells, from, to),
  )
}

export function pegsLeft(cells: string[]): number {
  return cells.filter((cell) => cell === '*').length
}

export function pegsStuck(cells: string[]) {
  const pegs = pegsLeft(cells)
  if (pegs <= 1) return false
  for (let from = 0; from < cells.length; from += 1) if (pegTargets(cells, from).length) return false
  return true
}

/** The peg removed by a jump from `from` to `to`. */
export function jumpedOver(from: number, to: number): number {
  return (from + to) / 2
}

export function playPeg(state: Pegs, index: number): Pegs {
  if (state.won || state.cells[index] === '.') return state
  if (state.selected < 0) return state.cells[index] === '*' ? { ...state, selected: index } : state
  if (state.selected === index) return { ...state, selected: -1 }
  if (!canJump(state.cells, state.selected, index))
    return { ...state, selected: state.cells[index] === '*' ? index : -1 }
  const cells = state.cells.slice()
  const from = state.selected
  const mid = jumpedOver(from, index)
  cells[from] = 'O'
  cells[mid] = 'O'
  cells[index] = '*'
  return { cells, selected: -1, won: pegsLeft(cells) === 1 }
}

/** A short verdict on a finished board, after the classic scoring card. */
export function pegRating(cells: string[]): string {
  const left = pegsLeft(cells)
  if (left === 1 && cells[PEG_CENTRE] === '*') return 'Perfect: one peg, right in the centre.'
  if (left === 1) return 'Outstanding: one peg left.'
  if (left === 2) return 'Excellent: two pegs left.'
  if (left === 3) return 'Very good: three pegs left.'
  if (left === 4) return 'Good: four pegs left.'
  if (left === 5) return 'Not bad: five pegs left.'
  return `${left} pegs left. Try to finish with one.`
}
