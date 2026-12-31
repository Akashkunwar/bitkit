/** Path data as moves, lines, cubic curves and closings, all with absolute places. */
export type PathStep =
  | { type: 'M' | 'L'; x: number; y: number }
  | { type: 'C'; x1: number; y1: number; x2: number; y2: number; x: number; y: number }
  | { type: 'Z' }

const COUNT: Record<string, number> = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 }
const NUMBER = /[\s,]*([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)/iy
/** The two flags of an arc may be written without anything between them: "a1 1 0 01 5 5". */
const FLAG = /[\s,]*([01])/y

/** One arc as cubic curves, each at most a quarter turn. The maths is from the SVG specification, F.6. */
function arc(x0: number, y0: number, [r1, r2, turn, large, sweep, x, y]: number[]): PathStep[] {
  let [rx, ry] = [Math.abs(r1), Math.abs(r2)]
  if (!rx || !ry) return [{ type: 'L', x, y }]
  if (x0 === x && y0 === y) return []
  const phi = (turn * Math.PI) / 180
  const [cos, sin] = [Math.cos(phi), Math.sin(phi)]
  const [dx, dy] = [(x0 - x) / 2, (y0 - y) / 2]
  const [px, py] = [cos * dx + sin * dy, cos * dy - sin * dx]
  const grow = Math.sqrt((px / rx) ** 2 + (py / ry) ** 2)
  if (grow > 1) [rx, ry] = [rx * grow, ry * grow]
  const under = (rx * py) ** 2 + (ry * px) ** 2
  const side = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, ((rx * ry) ** 2 - under) / under))
  const [cx1, cy1] = [(side * rx * py) / ry, (-side * ry * px) / rx]
  const [cx, cy] = [cos * cx1 - sin * cy1 + (x0 + x) / 2, sin * cx1 + cos * cy1 + (y0 + y) / 2]
  const from = Math.atan2((py - cy1) / ry, (px - cx1) / rx)
  let span = Math.atan2((-py - cy1) / ry, (-px - cx1) / rx) - from
  if (sweep && span < 0) span += 2 * Math.PI
  if (!sweep && span > 0) span -= 2 * Math.PI
  const parts = Math.max(1, Math.ceil(Math.abs(span) / (Math.PI / 2) - 1e-6))
  const step = span / parts
  const reach = (4 / 3) * Math.tan(step / 4)
  const place = (u: number, v: number) => ({
    x: cx + cos * rx * u - sin * ry * v,
    y: cy + sin * rx * u + cos * ry * v,
  })
  return Array.from({ length: parts }, (_, i): PathStep => {
    const a = from + i * step
    const b = a + step
    const one = place(Math.cos(a) - reach * Math.sin(a), Math.sin(a) + reach * Math.cos(a))
    const two = place(Math.cos(b) + reach * Math.sin(b), Math.sin(b) - reach * Math.cos(b))
    const end = i === parts - 1 ? { x, y } : place(Math.cos(b), Math.sin(b))
    return { type: 'C', x1: one.x, y1: one.y, x2: two.x, y2: two.y, ...end }
  })
}

/** Reads path data. As browsers do, it keeps everything before the first mistake. */
export function readPath(d: string): PathStep[] {
  const steps: PathStep[] = []
  let at = 0
  let [x, y, startX, startY] = [0, 0, 0, 0]
  /** The handle a smooth curve mirrors, and which kind of curve it came from. */
  let handle: { kind: 'C' | 'Q'; x: number; y: number } | null = null
  let command = ''
  const read = (pattern: RegExp): number | null => {
    pattern.lastIndex = at
    const found = pattern.exec(d)
    if (!found) return null
    at = pattern.lastIndex
    return Number(found[1])
  }
  while (at < d.length) {
    const letter = /[\s,]*([a-z])/iy
    letter.lastIndex = at
    const found = letter.exec(d)
    if (found) {
      command = found[1]
      at = letter.lastIndex
    } else if (!command || /z/i.test(command)) break
    const kind = command.toUpperCase()
    const count = COUNT[kind]
    if (count === undefined || (!steps.length && kind !== 'M')) break
    const n: number[] = []
    for (let i = 0; i < count; i += 1) {
      const value = read(kind === 'A' && (i === 3 || i === 4) ? FLAG : NUMBER)
      if (value === null) break
      n.push(value)
    }
    if (n.length < count) break
    const relative = command !== kind
    if (relative && kind !== 'A') {
      if (kind === 'H') n[0] += x
      else if (kind === 'V') n[0] += y
      else n.forEach((_, i) => (n[i] += i % 2 ? y : x))
    } else if (relative) [n[5], n[6]] = [n[5] + x, n[6] + y]

    const [fromX, fromY] = [x, y]
    const cubic = (x1: number, y1: number, x2: number, y2: number, toX: number, toY: number) => {
      steps.push({ type: 'C', x1, y1, x2, y2, x: toX, y: toY })
      ;[x, y] = [toX, toY]
    }
    const quadratic = (cx: number, cy: number, toX: number, toY: number) => {
      const third = (a: number, b: number) => a + ((b - a) * 2) / 3
      cubic(third(fromX, cx), third(fromY, cy), third(toX, cx), third(toY, cy), toX, toY)
      handle = { kind: 'Q', x: cx, y: cy }
    }
    const mirror = (of: 'C' | 'Q') =>
      handle?.kind === of ? { x: 2 * x - handle.x, y: 2 * y - handle.y } : { x: fromX, y: fromY }
    let keep = false
    switch (kind) {
      case 'M':
        ;[x, y, startX, startY] = [n[0], n[1], n[0], n[1]]
        steps.push({ type: 'M', x, y })
        // More pairs after a move are lines.
        command = relative ? 'l' : 'L'
        break
      case 'L':
      case 'H':
      case 'V':
        if (kind !== 'V') x = n[0]
        if (kind !== 'H') y = kind === 'V' ? n[0] : n[1]
        steps.push({ type: 'L', x, y })
        break
      case 'C':
        cubic(n[0], n[1], n[2], n[3], n[4], n[5])
        handle = { kind: 'C', x: n[2], y: n[3] }
        keep = true
        break
      case 'S': {
        const one = mirror('C')
        cubic(one.x, one.y, n[0], n[1], n[2], n[3])
        handle = { kind: 'C', x: n[0], y: n[1] }
        keep = true
        break
      }
      case 'Q':
        quadratic(n[0], n[1], n[2], n[3])
        keep = true
        break
      case 'T': {
        const one = mirror('Q')
        quadratic(one.x, one.y, n[0], n[1])
        keep = true
        break
      }
      case 'A':
        steps.push(...arc(x, y, n))
        ;[x, y] = [n[5], n[6]]
        break
      case 'Z':
        steps.push({ type: 'Z' })
        ;[x, y] = [startX, startY]
    }
    if (!keep) handle = null
  }
  return steps
}
