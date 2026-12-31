/**
 * Crate Push. Levels use the standard text format: `#` wall, ` ` floor,
 * `$` box, `.` goal, `*` box on a goal, `@` player, `+` player on a goal.
 * Every level here is checked by `solvePush` in the tests.
 */

export const LEVELS: string[][] = [
  ['  #### ', '###  # ', '#@$  ##', '#     #', '###  .#', '  #####'],
  ['#####', '#   #', '#   #', '##$ #', ' #@.#', ' ####'],
  ['#######', '#.    #', '# $ $ #', '#  @  #', '#    .#', '#######'],
  ['  #####', '###   #', '#.@$  #', '### $.#', '  #   #', '  #####'],
  ['   ####', '####  #', '#  $@.#', '#  $  #', '### # #', '  #  .#', '  #####'],
  ['#####  ', '# . ###', '#   $@#', '#  #  #', '#  #$##', '#.   # ', '###### '],
  ['#####   ', '#   ####', '# .  . #', '# #@$  #', '# #$####', '#   #   ', '#####   '],
  ['########', '#      #', '# $$$  #', '#  @   #', '#      #', '##...  #', ' #######'],
  ['  ####  ', ' ##  ###', ' # $ . #', '##     #', '# $ ####', '# #$ #  ', '#..@ #  ', '######  '],
  ['   ######', '  ## .  #', '  # $ . #', '### $ ###', '#  $@####', '# # #   #', '#.      #', '#########'],
  ['#########', '#       #', '#       #', '###$.#  #', '#  $@#  #', '#  $##..#', '###     #', '  #######'],
  [' ########', ' #@ ## .#', '##$$    #', '#  $##. #', '#    #  #', '####.   #', '   #    #', '   ######'],
  ['    #####', '    #   #', '  ###  .#', '  #@$  ##', '  #$## # ', '### #. # ', '#      # ', '# $ $..# ', '######## '],
  ['  #######', '  #  #  #', '  #@ .  #', '###$ .# #', '#   #.# #', '#  .# $ #', '##  $$ ##', ' ##   ## ', '  #####  '],
  [
    '##########',
    '#        #',
    '#  #$### #',
    '### $ $  #',
    '#  +$    #',
    '#   ## # #',
    '##.    # #',
    ' #.  .   #',
    ' #########',
  ],
]

export const LEVEL_NAMES = [
  'Warm-up',
  'Behind it',
  'Pair',
  'Pillar',
  'Corner',
  'Detour',
  'Back room',
  'Three in a row',
  'Switchback',
  'Long hall',
  'The bay',
  'Tight start',
  'Cellar',
  'Courtyard',
  'Warehouse',
]

/** Fewest moves that solve each level, found by `solvePush`. */
export const PAR = [9, 12, 12, 11, 30, 23, 39, 22, 53, 58, 62, 92, 83, 81, 109]

export type Push = {
  rows: string[]
  level: number
  won: boolean
  moves: number
  pushes: number
}

export type PushStep = Push & {
  /** The move happened (false when a wall or a stuck box blocked it). */
  moved: boolean
  /** A box moved; its old and new cell. */
  pushed: { r: number; c: number; tr: number; tc: number } | null
}

export function freshPush(level = 0): Push {
  const index = Math.max(0, Math.min(LEVELS.length - 1, level))
  return { rows: LEVELS[index].slice(), level: index, won: false, moves: 0, pushes: 0 }
}

export function findPlayer(rows: string[]) {
  for (let r = 0; r < rows.length; r += 1) {
    for (let c = 0; c < rows[r].length; c += 1) {
      const ch = rows[r][c]
      if (ch === '@' || ch === '+') return { r, c }
    }
  }
  return null
}

export function isSolved(rows: string[]): boolean {
  return !rows.some((row) => row.includes('$'))
}

export function stepPush(state: Push, dr: number, dc: number): PushStep {
  const still = { ...state, moved: false, pushed: null }
  if (state.won) return still
  const player = findPlayer(state.rows)
  if (!player) return still
  const r = player.r + dr
  const c = player.c + dc
  const here = state.rows[player.r][player.c]
  const next = state.rows[r]?.[c]
  if (!next || next === '#') return still
  const rows = state.rows.map((row) => row.split(''))
  let pushed: PushStep['pushed'] = null
  if (next === '$' || next === '*') {
    const br = r + dr
    const bc = c + dc
    const beyond = rows[br]?.[bc]
    if (beyond !== ' ' && beyond !== '.') return still
    rows[br][bc] = beyond === '.' ? '*' : '$'
    rows[r][c] = next === '*' ? '+' : '@'
    pushed = { r, c, tr: br, tc: bc }
  } else {
    rows[r][c] = next === '.' ? '+' : '@'
  }
  rows[player.r][player.c] = here === '+' ? '.' : ' '
  const built = rows.map((row) => row.join(''))
  return {
    rows: built,
    level: state.level,
    won: isSolved(built),
    moves: state.moves + 1,
    pushes: state.pushes + (pushed ? 1 : 0),
    moved: true,
    pushed,
  }
}

export function nextPush(state: Push): Push {
  if (!state.won || state.level >= LEVELS.length - 1) return state
  return freshPush(state.level + 1)
}

/** Floor cells the player could ever stand on, so the outside of a level is not drawn as floor. */
export function interior(rows: string[]): boolean[][] {
  const inside = rows.map((row) => Array.from(row, () => false))
  const start = findPlayer(rows)
  if (!start) return inside
  const stack = [start]
  while (stack.length) {
    const { r, c } = stack.pop()!
    if (inside[r]?.[c] !== false || rows[r][c] === '#') continue
    inside[r][c] = true
    stack.push({ r: r + 1, c }, { r: r - 1, c }, { r, c: c + 1 }, { r, c: c - 1 })
  }
  return inside
}

/** A box not on a goal, wedged into a corner, can never move again. */
export function stuckBoxes(rows: string[]): { r: number; c: number }[] {
  const wall = (r: number, c: number) => (rows[r]?.[c] ?? '#') === '#'
  const out: { r: number; c: number }[] = []
  rows.forEach((row, r) => {
    for (let c = 0; c < row.length; c += 1) {
      if (row[c] !== '$') continue
      const vertical = wall(r - 1, c) || wall(r + 1, c)
      const horizontal = wall(r, c - 1) || wall(r, c + 1)
      if (vertical && horizontal) out.push({ r, c })
    }
  })
  return out
}

const DIRS = [
  [-1, 0, 'u'],
  [1, 0, 'd'],
  [0, -1, 'l'],
  [0, 1, 'r'],
] as const

/**
 * Breadth-first search over moves, so the answer is the fewest moves. Returns
 * the moves as a string of u/d/l/r, or null if the level cannot be solved
 * within `limit` explored positions.
 */
export function solvePush(rows: string[], limit = 2_000_000): string | null {
  const h = rows.length
  const w = Math.max(...rows.map((row) => row.length))
  const at = (r: number, c: number) => rows[r]?.[c] ?? '#'
  const walls: boolean[] = []
  const goals = new Set<number>()
  const boxes: number[] = []
  let player = -1
  for (let r = 0; r < h; r += 1) {
    for (let c = 0; c < w; c += 1) {
      const ch = at(r, c)
      const i = r * w + c
      walls[i] = ch === '#'
      if (ch === '.' || ch === '*' || ch === '+') goals.add(i)
      if (ch === '$' || ch === '*') boxes.push(i)
      if (ch === '@' || ch === '+') player = i
    }
  }
  if (player < 0) return null
  // Cells a box can be pulled to from some goal: anywhere else is dead.
  const live = new Set<number>()
  const queue = [...goals]
  queue.forEach((g) => live.add(g))
  while (queue.length) {
    const i = queue.shift()!
    const r = Math.floor(i / w)
    const c = i % w
    for (const [dr, dc] of DIRS) {
      const b = (r + dr) * w + (c + dc)
      const p = (r + 2 * dr) * w + (c + 2 * dc)
      if (r + 2 * dr < 0 || r + 2 * dr >= h || c + 2 * dc < 0 || c + 2 * dc >= w) continue
      if (walls[b] || walls[p] || live.has(b)) continue
      live.add(b)
      queue.push(b)
    }
  }
  // States are numbered: one number packs the player and the sorted boxes
  // (base = cell count), and parents live in flat arrays. String keys made the
  // larger levels take seconds.
  const base = h * w
  const n = boxes.length
  if (base ** (n + 1) > Number.MAX_SAFE_INTEGER) return null
  const pack = (p: number, list: number[]) => {
    let k = 0
    for (let j = n - 1; j >= 0; j -= 1) k = k * base + list[j]
    return k * base + p
  }
  const blocked = (i: number, list: number[]) => walls[i] || list.includes(i)
  // A pushed box that closes a 2 × 2 block of walls and boxes can never move
  // again; unless every box in the block is on a goal, the position is lost.
  const frozen = (b: number, list: number[]) => {
    const r = Math.floor(b / w)
    const c = b % w
    for (const [dr, dc] of [
      [-1, -1],
      [-1, 0],
      [0, -1],
      [0, 0],
    ]) {
      const cells = [0, 1, w, w + 1].map((d) => (r + dr) * w + (c + dc) + d)
      if (r + dr < 0 || c + dc < 0 || r + dr + 1 >= h || c + dc + 1 >= w) continue
      if (!cells.every((i) => blocked(i, list))) continue
      if (cells.some((i) => list.includes(i) && !goals.has(i))) return true
    }
    return false
  }
  const startBoxes = boxes.slice().sort((a, b) => a - b)
  const seen = new Set<number>([pack(player, startBoxes)])
  const players = [player]
  const states = [startBoxes]
  const parent = [-1]
  const moves = ['']
  for (let at = 0; at < players.length; at += 1) {
    const list = states[at]
    if (list.every((b) => goals.has(b))) {
      let path = ''
      for (let i = at; i > 0; i = parent[i]) path = moves[i] + path
      return path
    }
    const r = Math.floor(players[at] / w)
    const c = players[at] % w
    for (const [dr, dc, name] of DIRS) {
      const nr = r + dr
      const nc = c + dc
      if (nr < 0 || nr >= h || nc < 0 || nc >= w) continue
      const np = nr * w + nc
      if (walls[np]) continue
      let next = list
      const hit = list.indexOf(np)
      if (hit >= 0) {
        const br = nr + dr
        const bc = nc + dc
        const bp = br * w + bc
        if (br < 0 || br >= h || bc < 0 || bc >= w || walls[bp] || list.includes(bp) || !live.has(bp)) continue
        next = list.slice()
        next[hit] = bp
        next.sort((a, b) => a - b)
        if (frozen(bp, next)) continue
      }
      const k = pack(np, next)
      if (seen.has(k)) continue
      seen.add(k)
      if (seen.size > limit) return null
      players.push(np)
      states.push(next)
      parent.push(at)
      moves.push(name)
    }
  }
  return null
}
