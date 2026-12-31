import {
  CalcError,
  CONSTANTS,
  evaluate,
  FUNCTIONS,
  JOINING,
  Parser,
  tokenize,
  type AngleMode,
  type Node,
  type Token,
} from './calc'

/**
 * The maths of the graphing calculator: reads "y = a x^2", "x^2 + y^2 = 9" or
 * "y < 2x", turns them into lines for a canvas, and finds where they cross.
 * Nothing here draws.
 */

export type View = { x0: number; x1: number; y0: number; y1: number }

/** Which side is coloured in: -1 where the left side is smaller, 1 where it is larger, 0 for a plain line. */
export type Side = -1 | 0 | 1

export type Plot =
  | { kind: 'blank' }
  | { kind: 'error'; error: CalcError }
  /** "a = 3": a value the other lines use. */
  | { kind: 'value'; name: string; value: number }
  /** One y for each x. */
  | { kind: 'curve'; f: (x: number) => number; side: Side; edge: boolean }
  /** Anything else in x and y, such as a circle. It is drawn where `f` is zero. */
  | { kind: 'relation'; f: (x: number, y: number) => number; side: Side; edge: boolean }

export type Curve = Extract<Plot, { kind: 'curve' }>
export type Relation = Extract<Plot, { kind: 'relation' }>

const LONGEST = 300
const SIGN = /<=|>=|=<|=>|≤|≥|=|<|>/g

/* ---------- Reading ---------- */

/** "mx" is m times x here, and "xsin(x)" is x times sin(x). */
function splitNames(tokens: Token[], own: ReadonlySet<string>): Token[] {
  const known = (word: string) =>
    FUNCTIONS.has(word) || JOINING.has(word) || Object.hasOwn(CONSTANTS, word) || own.has(word)
  return tokens.flatMap((token) => {
    if (token.type !== 'name' || token.value.length === 1 || known(token.value)) return [token]
    const word = token.value
    const digit = /[\d_]/.exec(word)
    if (digit) {
      const letters = word.slice(0, digit.index)
      const rest = word.slice(digit.index)
      throw new CalcError(
        `“${word}” is not clear. Write ${letters}^${rest} for a power, or ${rest}${letters} to multiply.`,
        `“${word}” साफ़ नहीं है। घात के लिए ${letters}^${rest} लिखें, या गुणा के लिए ${rest}${letters}।`,
      )
    }
    const parts: Token[] = []
    for (let at = 0; at < word.length;) {
      let end = word.length
      while (end > at + 1 && !known(word.slice(at, end))) end -= 1
      parts.push({ type: 'name', value: word.slice(at, end) })
      at = end
    }
    return parts
  })
}

function namesIn(node: Node, found: Set<string> = new Set(), calls: Set<string> = new Set()) {
  switch (node.kind) {
    case 'name':
      found.add(node.name)
      break
    case 'unary':
    case 'postfix':
      namesIn(node.arg, found, calls)
      break
    case 'binary':
      namesIn(node.left, found, calls)
      namesIn(node.right, found, calls)
      break
    case 'call':
      calls.add(node.name)
      for (const arg of node.args) namesIn(arg, found, calls)
  }
  return { names: found, calls }
}

type Read =
  | { kind: 'blank' }
  | { kind: 'error'; error: CalcError }
  | { kind: 'value'; name: string; tree: Node }
  | { kind: 'curve'; tree: Node; side: Side; edge: boolean; name?: string }
  | { kind: 'relation'; left: Node; right: Node; side: Side; edge: boolean }

const problem = (en: string, hi: string): Read => ({ kind: 'error', error: new CalcError(en, hi) })

/** f(x) = … gives the line a name that other lines can use. */
const NAMED = /^\s*([a-z])\s*\(\s*x\s*\)\s*$/i
const LETTER = /^\s*([a-z])\s*$/i

function readLine(text: string, own: ReadonlySet<string>): Read {
  if (!text.trim()) return { kind: 'blank' }
  if (text.length > LONGEST) return problem('That line is too long.', 'यह पंक्ति बहुत लंबी है।')
  const parse = (part: string) => new Parser(splitNames(tokenize(part), own), own).parse()
  const has = (tree: Node, name: string) => namesIn(tree).names.has(name)
  const signs = [...text.matchAll(SIGN)]
  if (signs.length > 1) {
    return problem('Use one = or < sign on each line.', 'हर पंक्ति में = या < का एक ही चिह्न लिखें।')
  }
  if (!signs.length) {
    const tree = parse(text)
    if (!has(tree, 'y')) return { kind: 'curve', tree, side: 0, edge: true }
    return problem('Add an = sign, such as x^2 + y^2 = 9.', '= का चिह्न लगाएँ, जैसे x^2 + y^2 = 9।')
  }
  const [sign] = signs
  const before = text.slice(0, sign.index)
  const after = text.slice(sign.index + sign[0].length)
  const side: Side = /[<≤]/.test(sign[0]) ? -1 : /[>≥]/.test(sign[0]) ? 1 : 0
  const edge = !/^[<>]$/.test(sign[0])
  if (!before.trim() || !after.trim()) {
    return problem('Write something on both sides of the sign.', 'चिह्न के दोनों ओर कुछ लिखें।')
  }
  const named = NAMED.exec(before)?.[1].toLowerCase()
  if (named && own.has(named) && side === 0) {
    const tree = parse(after)
    if (has(tree, 'y')) return problem(`Use only x in ${named}(x).`, `${named}(x) में सिर्फ़ x लिखें।`)
    return { kind: 'curve', tree, side, edge, name: named }
  }
  const letter = LETTER.exec(before)?.[1].toLowerCase()
  const right = parse(after)
  if (letter && side === 0 && !'xye'.includes(letter) && !has(right, 'x') && !has(right, 'y')) {
    return { kind: 'value', name: letter, tree: right }
  }
  if (letter === 'y' && !has(right, 'y')) return { kind: 'curve', tree: right, side, edge }
  const left = parse(before)
  if (LETTER.exec(after)?.[1].toLowerCase() === 'y' && !has(left, 'y')) {
    return { kind: 'curve', tree: left, side: side ? (-side as Side) : 0, edge }
  }
  if (![left, right].some((tree) => has(tree, 'x') || has(tree, 'y'))) {
    return problem('There is no x or y in this line.', 'इस पंक्ति में x या y नहीं है।')
  }
  return { kind: 'relation', left, right, side, edge }
}

export type Sheet = {
  /** One for each line, in the same order. */
  plots: Plot[]
  /** Letters nobody gave a value: each gets a slider. */
  letters: string[]
}

/** `values` holds the sliders. A letter without one counts as 1. */
export function readSheet(lines: readonly string[], values: Record<string, number>, angle: AngleMode): Sheet {
  const own = new Set<string>()
  for (const line of lines) {
    const name = NAMED.exec(line.split('=')[0])?.[1].toLowerCase()
    // x(x) and e(x) are products.
    if (name && line.includes('=') && !/[<>]/.test(line) && !'xye'.includes(name)) own.add(name)
  }
  const reads = lines.map((line): Read => {
    try {
      return readLine(line, own)
    } catch (error) {
      if (error instanceof CalcError) return { kind: 'error', error }
      return problem('That line is too complicated.', 'यह पंक्ति बहुत उलझी हुई है।')
    }
  })

  const owner = new Map<string, number>()
  reads.forEach((read, index) => {
    const name = read.kind === 'value' ? read.name : read.kind === 'curve' ? read.name : undefined
    if (!name) return
    if (owner.has(name)) {
      const other = owner.get(name)! + 1
      reads[index] = problem(
        `Line ${other} already says what ${name} is.`,
        `पंक्ति ${other} में ${name} पहले से लिखा है।`,
      )
    } else owner.set(name, index)
  })

  const treesOf = (read: Read): Node[] =>
    read.kind === 'relation' ? [read.left, read.right] : 'tree' in read ? [read.tree] : []
  const letters: string[] = []
  for (const read of reads) {
    for (const tree of treesOf(read)) {
      for (const name of namesIn(tree).names) {
        if (name === 'x' || name === 'y' || Object.hasOwn(CONSTANTS, name) || owner.has(name)) continue
        if (name.length === 1 && !letters.includes(name)) letters.push(name)
      }
    }
  }

  // One table for every line. `x` and `y` are set just before each sum.
  const vars: Record<string, number> = {}
  for (const letter of letters) vars[letter] = values[letter] ?? 1
  const ownFunctions: Record<string, (x: number) => number> = {}
  const scope = { angle, vars, own: ownFunctions, gaps: true }

  const plots: Plot[] = reads.map(() => ({ kind: 'blank' }))
  const state = new Map<number, 'open' | 'done'>()
  const settle = (index: number): void => {
    if (state.get(index) === 'done') return
    const read = reads[index]
    if (read.kind === 'blank' || read.kind === 'error') {
      plots[index] = read
      state.set(index, 'done')
      return
    }
    state.set(index, 'open')
    try {
      for (const tree of treesOf(read)) {
        const { names, calls } = namesIn(tree)
        for (const name of [...names, ...calls]) {
          const line = owner.get(name)
          if (line === undefined) {
            if (calls.has(name) && own.has(name)) {
              throw new CalcError(`Fix ${name}(x) first.`, `पहले ${name}(x) ठीक करें।`)
            }
            continue
          }
          if (state.get(line) === 'open') {
            throw new CalcError(`${name} depends on itself.`, `${name} ख़ुद पर ही टिका है।`)
          }
          settle(line)
          if (plots[line].kind === 'error') {
            throw new CalcError(`Fix line ${line + 1} first.`, `पहले पंक्ति ${line + 1} ठीक करें।`)
          }
        }
      }
      plots[index] = build(read)
    } catch (error) {
      plots[index] = {
        kind: 'error',
        error:
          error instanceof CalcError
            ? error
            : new CalcError('That line is too complicated.', 'यह पंक्ति बहुत उलझी हुई है।'),
      }
    }
    state.set(index, 'done')
  }

  const at = (tree: Node, x: number, y = 0): number => {
    const [oldX, oldY] = [vars.x, vars.y]
    vars.x = x
    vars.y = y
    const value = evaluate(tree, scope)
    vars.x = oldX
    vars.y = oldY
    return value
  }

  const build = (read: Exclude<Read, { kind: 'blank' | 'error' }>): Plot => {
    if (read.kind === 'value') {
      const value = at(read.tree, 0)
      if (!Number.isFinite(value)) {
        throw new CalcError(`${read.name} has no value.`, `${read.name} का कोई मान नहीं निकलता।`)
      }
      vars[read.name] = value
      return { kind: 'value', name: read.name, value }
    }
    if (read.kind === 'curve') {
      const { tree, side, edge, name } = read
      const f = (x: number) => at(tree, x)
      // Once now, so that sin(1, 2) is reported on its line and not while drawing.
      f(1)
      if (name) ownFunctions[name] = f
      return { kind: 'curve', f, side, edge }
    }
    const { left, right, side, edge } = read
    const f = (x: number, y: number) => at(left, x, y) - at(right, x, y)
    f(1, 1)
    return { kind: 'relation', f, side, edge }
  }

  reads.forEach((_, index) => settle(index))
  return { plots, letters }
}

/* ---------- Lines for the canvas ---------- */

/** x, y, x, y… in graph units. */
export type Path = number[]

const HALVINGS = 14

/**
 * Follows y = f(x) across the view. A new path starts wherever the curve is
 * broken: at the poles of tan x, the steps of floor(x) and the edge of √x.
 */
export function traceCurve(f: (x: number) => number, view: View, width: number, height: number): Path[] {
  const paths: Path[] = []
  let path: Path = []
  const perPixel = (view.y1 - view.y0) / height
  const far = (view.y1 - view.y0) * 3
  const middle = (view.y0 + view.y1) / 2
  // A canvas loses its footing at enormous distances.
  const near = (y: number) => Math.min(middle + far, Math.max(middle - far, y))
  const add = (x: number, y: number) => path.push(x, near(y))
  const cut = () => {
    if (path.length) paths.push(path)
    path = []
  }
  const sameSide = (a: number, b: number) => (a > view.y1 && b > view.y1) || (a < view.y0 && b < view.y0)

  const join = (ax: number, ay: number, bx: number, by: number, left: number, before: number) => {
    const jump = Math.abs(by - ay)
    if (jump <= 4 * perPixel || sameSide(ay, by)) {
      add(bx, by)
      return
    }
    if (left === 0) {
      // Half the distance, half the climb: steep but whole. Otherwise there is a break.
      if (jump > before * 0.7) cut()
      add(bx, by)
      return
    }
    const mx = (ax + bx) / 2
    const my = f(mx)
    if (!Number.isFinite(my)) {
      edgeOf(ax, mx)
      cut()
      edgeOf(bx, mx)
      add(bx, by)
      return
    }
    join(ax, ay, mx, my, left - 1, jump)
    join(mx, my, bx, by, left - 1, jump)
  }

  /** The last place with an answer, going from `inside` towards `outside`. */
  const edgeOf = (inside: number, outside: number) => {
    let good = inside
    let bad = outside
    for (let i = 0; i < 40; i += 1) {
      const x = (good + bad) / 2
      if (x === good || x === bad) break
      if (Number.isFinite(f(x))) good = x
      else bad = x
    }
    if (good !== inside) add(good, f(good))
  }

  const steps = Math.max(2, Math.round(width))
  let x = view.x0
  let y = f(x)
  if (Number.isFinite(y)) add(x, y)
  for (let i = 1; i <= steps; i += 1) {
    const nextX = view.x0 + ((view.x1 - view.x0) * i) / steps
    const nextY = f(nextX)
    const [was, is] = [Number.isFinite(y), Number.isFinite(nextY)]
    if (was && is) join(x, y, nextX, nextY, HALVINGS, Infinity)
    else if (was) {
      edgeOf(x, nextX)
      cut()
    } else if (is) {
      edgeOf(nextX, x)
      add(nextX, nextY)
    }
    x = nextX
    y = nextY
  }
  cut()
  return paths
}

/** Where `f` is zero between two points of opposite sign. Null at a pole, where it only jumps. */
function zeroBetween(
  f: (t: number) => number,
  a: number,
  fa: number,
  b: number,
  fb: number,
  times = 60,
): number | null {
  const size = Math.max(Math.abs(fa), Math.abs(fb))
  let [low, high, flow] = [a, b, fa]
  for (let i = 0; i < times; i += 1) {
    const mid = (low + high) / 2
    if (mid === low || mid === high) break
    const value = f(mid)
    if (Number.isNaN(value)) return null
    if (value === 0) return mid
    if (value < 0 === flow < 0) [low, flow] = [mid, value]
    else high = mid
  }
  const at = Math.abs(f(low)) < Math.abs(f(high)) ? low : high
  return Math.abs(f(at)) <= size * (times > 40 ? 1e-6 : 0.2) ? at : null
}

export type Contour = {
  /** Pieces of the line, each x1, y1, x2, y2. */
  lines: number[]
  /** The coloured side, as outlines. Whole rows of squares are joined. */
  areas: Path[]
}

/** The line f(x, y) = 0, and the side that belongs to an inequality, on squares of about `cell` pixels. */
export function traceRelation(
  f: (x: number, y: number) => number,
  side: Side,
  view: View,
  width: number,
  height: number,
  cell = 6,
): Contour {
  const columns = Math.max(2, Math.min(260, Math.round(width / cell)))
  const rows = Math.max(2, Math.min(260, Math.round(height / cell)))
  const X = (i: number) => view.x0 + ((view.x1 - view.x0) * i) / columns
  const Y = (j: number) => view.y0 + ((view.y1 - view.y0) * j) / rows
  const grid = new Float64Array((columns + 1) * (rows + 1))
  for (let j = 0; j <= rows; j += 1) {
    for (let i = 0; i <= columns; i += 1) grid[j * (columns + 1) + i] = f(X(i), Y(j))
  }
  const value = (i: number, j: number) => grid[j * (columns + 1) + i]
  // Zero counts as above, so that a line through the corners of the squares is still found.
  const below = (v: number) => v < 0

  const cross = (ax: number, ay: number, av: number, bx: number, by: number, bv: number): [number, number] | null => {
    if (Number.isNaN(av) || Number.isNaN(bv) || below(av) === below(bv)) return null
    if (av === 0) return [ax, ay]
    if (bv === 0) return [bx, by]
    const t = zeroBetween((s) => f(ax + (bx - ax) * s, ay + (by - ay) * s), 0, av, 1, bv, 12)
    return t === null ? null : [ax + (bx - ax) * t, ay + (by - ay) * t]
  }

  const lines: number[] = []
  const areas: Path[] = []
  const inside = (v: number) => (side < 0 ? v < 0 : v > 0)
  for (let j = 0; j < rows; j += 1) {
    let run = -1
    const closeRun = (end: number) => {
      if (run >= 0) areas.push([X(run), Y(j), X(end), Y(j), X(end), Y(j + 1), X(run), Y(j + 1)])
      run = -1
    }
    for (let i = 0; i < columns; i += 1) {
      const corners: [number, number, number][] = [
        [X(i), Y(j), value(i, j)],
        [X(i + 1), Y(j), value(i + 1, j)],
        [X(i + 1), Y(j + 1), value(i + 1, j + 1)],
        [X(i), Y(j + 1), value(i, j + 1)],
      ]
      const crossings = corners.map(([ax, ay, av], k) => {
        const [bx, by, bv] = corners[(k + 1) % 4]
        return cross(ax, ay, av, bx, by, bv)
      })
      const met = crossings.filter((point) => point !== null)
      for (let k = 0; k + 1 < met.length; k += 2) lines.push(...met[k], ...met[k + 1])
      if (!side) continue
      const count = corners.filter(([, , v]) => inside(v)).length
      if (count === 4) {
        if (run < 0) run = i
        continue
      }
      closeRun(i)
      if (!count) continue
      const area: Path = []
      corners.forEach(([x, y, v], k) => {
        if (inside(v)) area.push(x, y)
        const point = crossings[k]
        if (point) area.push(...point)
      })
      if (area.length >= 6) areas.push(area)
    }
    closeRun(columns)
  }
  return { lines, areas }
}

/* ---------- Points worth knowing ---------- */

export type PointKind = 'cross' | 'zero' | 'start' | 'low' | 'high'

export type GraphPoint = {
  kind: PointKind
  x: number
  y: number
  /** The lines it belongs to: one, or the two that meet. */
  lines: number[]
}

/** More than these are not worth listing; sin(50x) has hundreds. */
export const MOST_POINTS = 60

/** 1.9999999998 is 2, when 2 is at least as good. */
function neat(x: number, step: number, good: (x: number) => boolean): number {
  for (let places = -Math.floor(Math.log10(step)) - 1; places <= 15 && places < 100; places += 1) {
    if (places < 0) continue
    const rounded = Number(x.toFixed(places))
    if (Math.abs(rounded - x) < step * 1e-4 && good(rounded)) return rounded + 0
  }
  return x
}

/** Every x in the view where `f` is zero, also where it only touches. */
export function zerosOf(f: (x: number) => number, from: number, to: number, steps: number): number[] {
  const step = (to - from) / steps
  const X = (i: number) => from + step * i
  const values = Array.from({ length: steps + 1 }, (_, i) => f(X(i)))
  const found: number[] = []
  const add = (x: number, size: number) => {
    const limit = Math.max(Math.abs(f(x)), size * 1e-9)
    const best = neat(x, step, (other) => Math.abs(f(other)) <= limit)
    if (!found.some((other) => Math.abs(other - best) < step * 0.01)) found.push(best)
  }
  for (let i = 0; i <= steps && found.length < MOST_POINTS; i += 1) {
    const [a, b] = [values[i], values[i + 1]]
    if (a === 0) {
      // Zero for a while, such as floor(x) from 0 to 1, is not a point.
      if (values[i - 1] !== 0 && b !== 0) add(X(i), 0)
      continue
    }
    if (i === steps || !Number.isFinite(a) || !Number.isFinite(b)) continue
    if (b !== 0 && a < 0 !== b < 0) {
      const x = zeroBetween(f, X(i), a, X(i + 1), b)
      if (x !== null) add(x, Math.max(Math.abs(a), Math.abs(b)))
      continue
    }
    const before = values[i - 1]
    if (i && before * a > 0 && Math.abs(a) <= Math.abs(before) && Math.abs(a) <= Math.abs(b) && a * b > 0) {
      const x = lowest((t) => Math.abs(f(t)), X(i - 1), X(i + 1))
      const size = Math.max(Math.abs(before), Math.abs(b))
      if (Math.abs(f(x)) < size * 1e-7) add(x, size)
    }
  }
  return found
}

/** Golden section: the lowest place of a dip. */
function lowest(f: (x: number) => number, from: number, to: number): number {
  const part = (Math.sqrt(5) - 1) / 2
  let [a, b] = [from, to]
  let c = b - part * (b - a)
  let d = a + part * (b - a)
  let [fc, fd] = [f(c), f(d)]
  for (let i = 0; i < 70; i += 1) {
    if (fc < fd) {
      ;[b, d, fd] = [d, c, fc]
      c = b - part * (b - a)
      fc = f(c)
    } else {
      ;[a, c, fc] = [c, d, fd]
      d = a + part * (b - a)
      fd = f(d)
    }
  }
  return (a + b) / 2
}

/** The tops and bottoms of a curve. */
export function turnsOf(f: (x: number) => number, from: number, to: number, steps: number) {
  const step = (to - from) / steps
  const X = (i: number) => from + step * i
  const found: { x: number; kind: 'low' | 'high' }[] = []
  let last = 0
  let since = 0
  let previous = f(from)
  for (let i = 1; i <= steps && found.length < MOST_POINTS; i += 1) {
    const value = f(X(i))
    const change = value - previous
    if (!Number.isFinite(change)) {
      last = 0
    } else if (Math.abs(change) > 1e-13 * Math.max(1, Math.abs(value))) {
      const way = Math.sign(change)
      if (last && way !== last) {
        const sign = last > 0 ? -1 : 1
        const g = (x: number) => sign * f(x)
        const [a, b] = [X(since - 1), X(i)]
        const x = lowest(g, a, b)
        const depth = Math.max(Math.abs(f(a) - f(x)), Math.abs(f(b) - f(x)))
        const beside = Math.max(Math.abs(f(x + step * 1e-4) - f(x)), Math.abs(f(x - step * 1e-4) - f(x)))
        // At the pole of tan x the curve jumps instead of turning.
        if (Number.isFinite(beside) && beside < depth * 0.1) {
          const best = neat(x, step, (other) => g(other) <= g(x) + depth * 1e-9)
          found.push({ x: best, kind: sign > 0 ? 'low' : 'high' })
        }
      }
      last = way
      since = i
    }
    previous = value
  }
  return found
}

function crossingsOfRelations(a: Relation, b: Relation, view: View): [number, number][] {
  const cells = 70
  const dx = (view.x1 - view.x0) / cells
  const dy = (view.y1 - view.y0) / cells
  const found: [number, number][] = []
  const values = [a, b].map(({ f }) =>
    Array.from({ length: cells + 1 }, (_, j) =>
      Array.from({ length: cells + 1 }, (_, i) => f(view.x0 + dx * i, view.y0 + dy * j)),
    ),
  )
  const changes = (grid: number[][], i: number, j: number) => {
    const corners = [grid[j][i], grid[j][i + 1], grid[j + 1][i], grid[j + 1][i + 1]]
    return corners.some((v) => v <= 0) && corners.some((v) => v >= 0)
  }
  for (let j = 0; j < cells; j += 1) {
    for (let i = 0; i < cells && found.length < MOST_POINTS; i += 1) {
      if (!changes(values[0], i, j) || !changes(values[1], i, j)) continue
      // Newton's method from the middle of the square.
      let x = view.x0 + dx * (i + 0.5)
      let y = view.y0 + dy * (j + 0.5)
      let moved = Infinity
      for (let k = 0; k < 30 && moved > 1e-13; k += 1) {
        const [hx, hy] = [dx * 1e-5, dy * 1e-5]
        const [p, q] = [a.f(x, y), b.f(x, y)]
        const px = (a.f(x + hx, y) - a.f(x - hx, y)) / (2 * hx)
        const py = (a.f(x, y + hy) - a.f(x, y - hy)) / (2 * hy)
        const qx = (b.f(x + hx, y) - b.f(x - hx, y)) / (2 * hx)
        const qy = (b.f(x, y + hy) - b.f(x, y - hy)) / (2 * hy)
        const det = px * qy - py * qx
        const mx = (p * qy - q * py) / det
        const my = (q * px - p * qx) / det
        if (!Number.isFinite(mx) || !Number.isFinite(my)) break
        x -= mx
        y -= my
        moved = Math.abs(mx / dx) + Math.abs(my / dy)
      }
      if (moved > 1e-6 || x < view.x0 || x > view.x1 || y < view.y0 || y > view.y1) continue
      if (found.some(([ox, oy]) => Math.abs(ox - x) < dx * 0.05 && Math.abs(oy - y) < dy * 0.05)) continue
      const off = Math.abs(a.f(x, y)) + Math.abs(b.f(x, y)) + 1e-12
      const nx = neat(x, dx, (other) => Math.abs(a.f(other, y)) + Math.abs(b.f(other, y)) <= off * 4)
      const ny = neat(y, dy, (other) => Math.abs(a.f(nx, other)) + Math.abs(b.f(nx, other)) <= off * 4)
      found.push([nx, ny])
    }
  }
  return found
}

export type Drawn = { line: number; plot: Curve | Relation }

const CHECKED = 40

/** Places on a line that the view shows, spread out. */
function placesOn(plot: Curve | Relation, view: View): [number, number][] {
  const all: [number, number][] = []
  if (plot.kind === 'curve') {
    for (let i = 0; i <= 400; i += 1) {
      const x = view.x0 + ((view.x1 - view.x0) * i) / 400
      const y = plot.f(x)
      if (y >= view.y0 && y <= view.y1) all.push([x, y])
    }
  } else {
    const { lines } = traceRelation(plot.f, 0, view, 400, 400, 10)
    for (let i = 0; i < lines.length; i += 4) all.push([lines[i], lines[i + 1]])
  }
  const every = Math.max(1, Math.floor(all.length / CHECKED))
  return all.filter((_, i) => i % every === 0)
}

/** The numbers of two lines that are the same line, such as x + y = 5 and 2x + 2y = 10. Null when there are none. */
export function sameLines(drawn: readonly Drawn[], view: View): [number, number] | null {
  const places = drawn.map(({ plot }) => placesOn(plot, view))
  const covers = (plot: Curve | Relation, list: [number, number][]) => {
    const off = plot.kind === 'curve' ? (x: number, y: number) => y - plot.f(x) : plot.f
    const [dx, dy] = [(view.x1 - view.x0) / 100, (view.y1 - view.y0) / 100]
    return list.every(([x, y]) => {
      const beside = [off(x + dx, y), off(x - dx, y), off(x, y + dy), off(x, y - dy)].filter(Number.isFinite)
      return Math.abs(off(x, y)) <= Math.max(0, ...beside.map(Math.abs)) * 0.005
    })
  }
  for (let i = 0; i < drawn.length; i += 1) {
    for (let j = i + 1; j < drawn.length; j += 1) {
      if (places[i].length < 5 || places[j].length < 5) continue
      if (covers(drawn[j].plot, places[i]) && covers(drawn[i].plot, places[j])) return [drawn[i].line, drawn[j].line]
    }
  }
  return null
}

/** Whether any of a line is in view, to say so when a graph looks empty. */
export function inSight(plot: Curve | Relation, view: View): boolean {
  if (plot.side) return true
  if (plot.kind === 'relation') return traceRelation(plot.f, 0, view, 400, 400).lines.length > 0
  const { y0, y1 } = view
  return Array.from({ length: 401 }, (_, i) => plot.f(view.x0 + ((view.x1 - view.x0) * i) / 400)).some(
    (y, i, all) => (y >= y0 && y <= y1) || (i > 0 && (y - y0) * (all[i - 1] - y1) < 0),
  )
}

/** Crossings first, then where each line meets the axes and turns. Only what the view shows. */
export function pointsOf(drawn: readonly Drawn[], view: View, steps = 900): GraphPoint[] {
  const points: GraphPoint[] = []
  const shown = (y: number) => y >= view.y0 && y <= view.y1
  const add = (kind: PointKind, x: number, y: number, lines: number[]) => {
    if (Number.isFinite(y) && shown(y)) points.push({ kind, x: x + 0, y: y + 0, lines })
  }

  drawn.forEach(({ plot: a, line: first }, index) => {
    for (const { plot: b, line: second } of drawn.slice(index + 1)) {
      const lines = [first, second]
      if (a.kind === 'relation' && b.kind === 'relation') {
        for (const [x, y] of crossingsOfRelations(a, b, view)) add('cross', x, y, lines)
        continue
      }
      const curve = (a.kind === 'curve' ? a : b) as Curve
      const other = a.kind === 'curve' ? b : a
      const gap =
        other.kind === 'curve' ? (x: number) => curve.f(x) - other.f(x) : (x: number) => other.f(x, curve.f(x))
      for (const x of zerosOf(gap, view.x0, view.x1, steps)) {
        const y = curve.f(x)
        // 1e-17 is zero with a rounding error.
        add('cross', x, Math.abs(y) < (view.y1 - view.y0) * 1e-12 ? 0 : y, lines)
      }
    }
  })

  const onAxisX = view.y0 <= 0 && view.y1 >= 0
  const onAxisY = view.x0 <= 0 && view.x1 >= 0
  for (const { plot, line } of drawn) {
    if (plot.kind === 'curve') {
      if (onAxisX) for (const x of zerosOf(plot.f, view.x0, view.x1, steps)) add('zero', x, 0, [line])
      if (onAxisY) add('start', 0, plot.f(0), [line])
      for (const { x, kind } of turnsOf(plot.f, view.x0, view.x1, steps)) add(kind, x, plot.f(x), [line])
    } else {
      if (onAxisX) {
        for (const x of zerosOf((t) => plot.f(t, 0), view.x0, view.x1, steps)) add('zero', x, 0, [line])
      }
      if (onAxisY) {
        for (const y of zerosOf((t) => plot.f(0, t), view.y0, view.y1, steps)) add('start', 0, y, [line])
      }
    }
  }
  return points
}

/* ---------- The view ---------- */

/** What is looked at, whatever the size of the canvas: a width, a middle, and how much y is stretched. */
export type Frame = { x0: number; x1: number; middle: number; stretch: number }

export const HOME: Frame = { x0: -10, x1: 10, middle: 0, stretch: 1 }
/** Two whole waves each way. */
export const HOME_DEGREES: Frame = { x0: -360, x1: 360, middle: 0, stretch: 0.01 }

export function viewOf({ x0, x1, middle, stretch }: Frame, width: number, height: number): View {
  const half = (((x1 - x0) / width) * height * stretch) / 2
  return { x0, x1, y0: middle - half, y1: middle + half }
}

export function frameOf({ x0, x1, y0, y1 }: View, width: number, height: number): Frame {
  return { x0, x1, middle: (y0 + y1) / 2, stretch: ((y1 - y0) * width) / ((x1 - x0) * height) }
}

/** Keeps the view where numbers still have figures left to tell two pixels apart. */
export function usable(view: View): boolean {
  const { x0, x1, y0, y1 } = view
  if (![x0, x1, y0, y1].every(Number.isFinite)) return false
  const fine = (from: number, to: number) => {
    const size = to - from
    return size > 1e-9 && size < 1e12 && size > Math.max(Math.abs(from), Math.abs(to)) * 1e-9
  }
  return fine(x0, x1) && fine(y0, y1)
}

/** `by` below 1 comes closer. The point `x, y` stays where it is. */
export function zoomed(view: View, by: number, x: number, y: number): View {
  const next = {
    x0: x - (x - view.x0) * by,
    x1: x + (view.x1 - x) * by,
    y0: y - (y - view.y0) * by,
    y1: y + (view.y1 - y) * by,
  }
  return usable(next) ? next : view
}

/** From where to where y has to go to show the curves, leaving out the arms that run off to infinity. */
export function fitHeight(curves: readonly Curve[], x0: number, x1: number): { y0: number; y1: number } | null {
  let low = Infinity
  let high = -Infinity
  for (const { f } of curves) {
    const values = Array.from({ length: 401 }, (_, i) => f(x0 + ((x1 - x0) * i) / 400))
      .filter(Number.isFinite)
      .sort((a, b) => a - b)
    if (!values.length) continue
    const at = (part: number) => values[Math.round((values.length - 1) * part)]
    const [first, last, start, end] = [at(0.05), at(0.95), at(0), at(1)]
    const usual = last - first
    // The whole curve when it is tame, or the usual part when a few values are enormous.
    low = Math.min(low, first - start > usual * 3 ? first : start)
    high = Math.max(high, end - last > usual * 3 ? last : end)
  }
  if (low > high) return null
  const room = (high - low) * 0.08 || Math.max(1, Math.abs(high) * 0.2)
  return { y0: low - room, y1: high + room }
}

/** Steps between grid lines: 1, 2 or 5 times a power of ten, or whole parts of a turn in degrees. */
export function gridStep(size: number, pixels: number, apart: number, degrees = false): number {
  const rough = (size / pixels) * apart
  if (degrees && rough > 5 && rough <= 360) return [10, 15, 30, 45, 90, 180, 360].find((step) => step >= rough)!
  const power = 10 ** Math.floor(Math.log10(rough))
  return ([1, 2, 5, 10].find((step) => step * power >= rough) ?? 10) * power
}

/** A mark on an axis: 0.25, 1000, 2e6. */
export function axisText(value: number, step: number): string {
  if (Math.abs(value) < step / 1e6) return '0'
  const abs = Math.abs(value)
  if (abs >= 1e6 || step < 1e-5)
    return value
      .toExponential(Math.max(0, Math.min(8, Math.ceil(Math.log10(abs / step) - 1e-9))))
      .replace('e+', 'e')
      .replace(/\.?0+e/, 'e')
  return value.toFixed(Math.max(0, -Math.floor(Math.log10(step) + 1e-9)))
}

/** A coordinate, as fine as the view can tell. */
export function pointText(value: number, size: number): string {
  if (value === 0) return '0'
  if (Math.abs(value) >= 1e9 || size < 1e-6) return String(Number(value.toPrecision(8)))
  const places = Math.min(12, Math.max(0, 4 - Math.floor(Math.log10(size / 20))))
  return String(Number(value.toFixed(places)) + 0)
}

/** "(3.5355, 3.5355)". Both numbers are as fine as each other, unless the two axes have very different scales. */
export function placeText({ x, y }: { x: number; y: number }, view: View): string {
  const [across, up] = [view.x1 - view.x0, view.y1 - view.y0]
  const wide = Math.max(across, up)
  const alike = wide / Math.min(across, up) < 10
  return `(${pointText(x, alike ? wide : across)}, ${pointText(y, alike ? wide : up)})`
}
