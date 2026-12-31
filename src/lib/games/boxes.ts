/**
 * Dots and Boxes on an n x n grid of boxes. Horizontal edges are indexed
 * row * n + col over n + 1 rows; vertical edges row * (n + 1) + col over n
 * rows. An edge holds the player who drew it (0 when open). Closing a box
 * claims it and earns another move.
 */
export type Boxes = {
  n: number
  h: number[]
  v: number[]
  owner: number[]
  turn: 1 | 2
  score: [number, number]
  over: boolean
}

export type Edge = { kind: 'h' | 'v'; index: number }

export function freshBoxes(n = 4, first: 1 | 2 = 1): Boxes {
  return {
    n,
    h: Array((n + 1) * n).fill(0),
    v: Array(n * (n + 1)).fill(0),
    owner: Array(n * n).fill(0),
    turn: first,
    score: [0, 0],
    over: false,
  }
}

/** The four edges of a box. */
export function boxEdges(n: number, box: number): Edge[] {
  const row = Math.floor(box / n)
  const col = box % n
  return [
    { kind: 'h', index: row * n + col },
    { kind: 'h', index: (row + 1) * n + col },
    { kind: 'v', index: row * (n + 1) + col },
    { kind: 'v', index: row * (n + 1) + col + 1 },
  ]
}

/** The one or two boxes an edge borders. */
export function edgeBoxes(n: number, kind: 'h' | 'v', index: number): number[] {
  const out: number[] = []
  if (kind === 'h') {
    const row = Math.floor(index / n)
    const col = index % n
    if (row > 0) out.push((row - 1) * n + col)
    if (row < n) out.push(row * n + col)
  } else {
    const row = Math.floor(index / (n + 1))
    const col = index % (n + 1)
    if (col > 0) out.push(row * n + col - 1)
    if (col < n) out.push(row * n + col)
  }
  return out
}

/** How many of a box's sides are drawn. */
export function sides(state: Pick<Boxes, 'n' | 'h' | 'v'>, box: number): number {
  return boxEdges(state.n, box).filter((edge) => (edge.kind === 'h' ? state.h : state.v)[edge.index]).length
}

export function openEdges(state: Boxes): Edge[] {
  const out: Edge[] = []
  state.h.forEach((by, index) => {
    if (!by) out.push({ kind: 'h', index })
  })
  state.v.forEach((by, index) => {
    if (!by) out.push({ kind: 'v', index })
  })
  return out
}

export function playBoxes(state: Boxes, kind: 'h' | 'v', index: number): Boxes {
  const list = kind === 'h' ? state.h : state.v
  if (state.over || index < 0 || index >= list.length || list[index]) return state
  const h = state.h.slice()
  const v = state.v.slice()
  if (kind === 'h') h[index] = state.turn
  else v[index] = state.turn
  const owner = state.owner.slice()
  const score: [number, number] = [state.score[0], state.score[1]]
  let made = 0
  for (const box of edgeBoxes(state.n, kind, index)) {
    if (!owner[box] && sides({ n: state.n, h, v }, box) === 4) {
      owner[box] = state.turn
      score[state.turn - 1] += 1
      made += 1
    }
  }
  const over = owner.every((cell) => cell !== 0)
  const turn = made || over ? state.turn : state.turn === 1 ? 2 : 1
  return { n: state.n, h, v, owner, turn, score, over }
}

/** Boxes an edge would close right now. */
function closes(state: Boxes, edge: Edge): number {
  return edgeBoxes(state.n, edge.kind, edge.index).filter((box) => !state.owner[box] && sides(state, box) === 3).length
}

/** An edge is safe when it neither closes a box nor gives a box its third side. */
function safe(state: Boxes, edge: Edge): boolean {
  return edgeBoxes(state.n, edge.kind, edge.index).every((box) => sides(state, box) < 2)
}

export type Level = 'easy' | 'medium' | 'hard'

/**
 * The simple strong policy: take any box on offer, otherwise draw a safe
 * line, otherwise open the move that hands over the fewest boxes.
 */
function greedy(state: Boxes, rand: () => number): Edge | null {
  const open = openEdges(state)
  if (!open.length) return null
  const scoring = open.filter((edge) => closes(state, edge) > 0)
  if (scoring.length) return scoring[Math.floor(rand() * scoring.length)]
  const calm = open.filter((edge) => safe(state, edge))
  if (calm.length) return calm[Math.floor(rand() * calm.length)]
  const size = chainSizes(state)
  let best = open[0]
  let fewest = Infinity
  for (const edge of open) {
    const boxes = [...new Set(edgeBoxes(state.n, edge.kind, edge.index).map((box) => size.group[box]))]
    const given = boxes.reduce((sum, group) => sum + (group >= 0 ? size.count[group] : 0), 0)
    if (given < fewest) {
      fewest = given
      best = edge
    }
  }
  return best
}

/**
 * Groups open boxes into chains: neighbours joined by an undrawn shared line.
 * Once no safe line is left, opening any line hands over its whole chain.
 */
function chainSizes(state: Boxes) {
  const { n } = state
  const group: number[] = Array(n * n).fill(-1)
  const count: number[] = []
  for (let start = 0; start < n * n; start += 1) {
    if (state.owner[start] || group[start] >= 0) continue
    const id = count.length
    count.push(0)
    const stack = [start]
    group[start] = id
    while (stack.length) {
      const box = stack.pop() as number
      count[id] += 1
      for (const edge of boxEdges(n, box)) {
        if ((edge.kind === 'h' ? state.h : state.v)[edge.index]) continue
        for (const other of edgeBoxes(n, edge.kind, edge.index)) {
          if (other === box || state.owner[other] || group[other] >= 0) continue
          group[other] = id
          stack.push(other)
        }
      }
    }
  }
  return { group, count }
}

function rollout(state: Boxes, me: 1 | 2, rand: () => number): number {
  let current = state
  for (let guard = 0; guard < 400 && !current.over; guard += 1) {
    const edge = greedy(current, rand)
    if (!edge) break
    current = playBoxes(current, edge.kind, edge.index)
  }
  return current.score[me - 1] - current.score[me === 1 ? 1 : 0]
}

/** The computer's next line for the side to move. */
export function bestBoxesEdge(state: Boxes, level: Level = 'hard', rand: () => number = Math.random): Edge | null {
  const open = openEdges(state)
  if (!open.length || state.over) return null
  if (level === 'easy') {
    // Takes boxes it sees most of the time and often avoids third sides, but slips.
    const scoring = open.filter((edge) => closes(state, edge) > 0)
    if (scoring.length && rand() < 0.75) return scoring[0]
    const calm = open.filter((edge) => safe(state, edge))
    if (calm.length && rand() < 0.6) return calm[Math.floor(rand() * calm.length)]
    return open[Math.floor(rand() * open.length)]
  }
  if (level === 'medium') return greedy(state, rand)
  // Hard: while safe lines remain, play one. In the endgame, test every line
  // (including declining the last two boxes of a chain) with greedy playouts.
  const calm = open.filter((edge) => safe(state, edge))
  const scoring = open.filter((edge) => closes(state, edge) > 0)
  if (calm.length && scoring.length) return scoring[0]
  if (calm.length) return calm[Math.floor(rand() * calm.length)]
  const me = state.turn
  let best: Edge = open[0]
  let bestValue = -Infinity
  for (const edge of open) {
    const next = playBoxes(state, edge.kind, edge.index)
    let value = 0
    const tries = 3
    for (let k = 0; k < tries; k += 1) value += rollout(next, me, rand)
    value /= tries
    if (value > bestValue) {
      bestValue = value
      best = edge
    }
  }
  return best
}

export function cpuBoxes(state: Boxes, level: Level = 'hard'): Boxes {
  if (state.over) return state
  const edge = bestBoxesEdge(state, level)
  return edge ? playBoxes(state, edge.kind, edge.index) : state
}
