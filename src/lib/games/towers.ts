export type Towers = { pegs: number[][]; selected: number }

export function freshTowers(disks = 5): Towers {
  return { pegs: [Array.from({ length: disks }, (_, index) => disks - index), [], []], selected: -1 }
}

/** Whether the top disc of `from` may go onto `to`: only onto an empty peg or a larger disc. */
export function canMoveDisc(pegs: number[][], from: number, to: number): boolean {
  if (from === to || !pegs[from]?.length || !pegs[to]) return false
  const disk = pegs[from][pegs[from].length - 1]
  const top = pegs[to][pegs[to].length - 1]
  return top === undefined || top > disk
}

export function moveDisc(pegs: number[][], from: number, to: number): number[][] {
  if (!canMoveDisc(pegs, from, to)) return pegs
  const next = pegs.map((pile) => pile.slice())
  next[to].push(next[from].pop() as number)
  return next
}

/** Click-to-move: the first click picks a peg, the second drops its top disc. */
export function moveTower(state: Towers, peg: number): Towers {
  if (state.selected < 0) {
    if (!state.pegs[peg].length) return state
    return { ...state, selected: peg }
  }
  if (state.selected === peg) return { ...state, selected: -1 }
  if (!canMoveDisc(state.pegs, state.selected, peg)) return { ...state, selected: -1 }
  return { pegs: moveDisc(state.pegs, state.selected, peg), selected: -1 }
}

/** Solved when every disc sits on the right-hand peg, whatever the disc count. */
export function towersWon(state: Towers) {
  const total = state.pegs.reduce((sum, pile) => sum + pile.length, 0)
  return total > 0 && state.pegs[2].length === total
}

export function minTowerMoves(disks: number): number {
  return 2 ** disks - 1
}
