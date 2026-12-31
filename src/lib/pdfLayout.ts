/**
 * Puts the words of a PDF page back into headings, paragraphs, lists and tables.
 *
 * A PDF only says where each piece of text stands. What belongs together has to
 * be worked out from the places: first the tables that are drawn with lines,
 * then the columns a page is set in, and only then the lines and paragraphs of
 * each column. Doing the lines first would read straight across two columns.
 */
import { blocksToText, cellRuns, plain, type DocBlock, type Run, type TableBlock } from './docBlocks'
import type { Box, PageContent, Piece } from './pdfPageContent'

export type LayoutOptions = {
  /** Promote larger type to headings instead of leaving everything as body text. */
  headings?: boolean
  /** Emit a page break block between pages. */
  pageBreaks?: boolean
  /** Drop lines that repeat at the same spot on most pages. */
  dropRunningHeads?: boolean
}

/** A block and where it was. `columns` are the places a table is divided at, to find out whether the next page goes on with it. */
export type PlacedBlock = Box & { block: DocBlock; columns?: number[] }

export type DocLayout = { blocks: DocBlock[]; pages: PlacedBlock[][] }

type Style = Omit<Run, 'text'>
type Seg = Box & { y: number; size: number; runs: Run[]; text: string }
type Thing = PlacedBlock & { image: boolean }
type Item = { box: Box; seg?: Seg; thing?: Thing }
type Row = Box & { y: number; size: number; segs: Seg[] }

const BULLET =
  /^\s*([•·▪◦‣⁃∙●○■□▶►➢➤✓✔❖*\uf0a7\uf0b7\uf0d8\uf0fc\uf076–—-]|\(?\d{1,3}[.)]|[a-z][.)]|\(?[ivx]{1,4}[.)])\s+/i
const SIGN = /^[^\p{L}\p{N}(]$/u
const RTL = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/g
const LETTER = /\p{L}/gu
const NUMERIC = /^[-+(]?[\d,.]+%?\)?$/
const NUMBERISH = /^[\s\d.,:%()+/₹$€£¥–-]*\d[\s\d.,:%()+/₹$€£¥–-]*$/
/** The row of dots between a chapter and its page number. */
const LEADER_START = /(?:[.·…]\s?){6,}/u

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0)

export function percentile(values: number[], p: number): number {
  if (!values.length) return 0
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))]
}
const median = (values: number[]) => percentile(values, 0.5)

const around = (boxes: Box[]): Box => ({
  x0: Math.min(...boxes.map((b) => b.x0)),
  y0: Math.min(...boxes.map((b) => b.y0)),
  x1: Math.max(...boxes.map((b) => b.x1)),
  y1: Math.max(...boxes.map((b) => b.y1)),
})

const isRtl = (text: string) => (text.match(RTL)?.length ?? 0) * 2 > (text.match(LETTER)?.length ?? 0)

// --- runs ---

const styleOf = ({ bold, italic, mono, href }: Style): Style => ({
  ...(bold && { bold }),
  ...(italic && { italic }),
  ...(mono && { mono }),
  ...(href && { href }),
})

const same = (a: Style, b: Style) =>
  !a.bold === !b.bold && !a.italic === !b.italic && !a.mono === !b.mono && a.href === b.href

function push(runs: Run[], text: string, style: Style): void {
  if (!text) return
  const last = runs[runs.length - 1]
  // A space has no look of its own, so it does not start a new piece.
  if (last && (same(last, style) || (!text.trim() && !last.href))) last.text += text
  else runs.push({ text, ...styleOf(style) })
}

/** One space between words, none at the ends. */
function tidy(runs: Run[]): Run[] {
  const out: Run[] = []
  for (const { text, ...style } of runs) {
    const before = out.length ? out[out.length - 1].text : '\n'
    let next = text.replace(/[^\S\n]+/g, ' ').replace(/ ?\n ?/g, '\n')
    if (/\s$/.test(before)) next = next.replace(/^ +/, '')
    push(out, next, style)
  }
  while (out.length && !out[out.length - 1].text.trimEnd()) out.pop()
  if (out.length) out[out.length - 1].text = out[out.length - 1].text.trimEnd()
  return out
}

const styled = (runs: Run[]) => runs.some((r) => r.bold || r.italic || r.mono || r.href)

function cutFront(runs: Run[], count: number): Run[] {
  const out: Run[] = []
  let left = count
  for (const run of runs) {
    if (run.text.length > left) out.push({ ...run, text: run.text.slice(left) })
    left = Math.max(0, left - run.text.length)
  }
  return tidy(out)
}

// --- lines ---

function segFrom(pieces: Piece[]): Seg {
  const words = pieces.map((p) => p.text).join(' ')
  const ordered = [...pieces].sort((a, b) => (isRtl(words) ? b.x1 - a.x1 : a.x0 - b.x0))
  const runs: Run[] = []
  let before: Piece | null = null
  for (const piece of ordered) {
    const gap = before ? Math.max(piece.x0 - before.x1, before.x0 - piece.x1) : 0
    const last = runs[runs.length - 1]
    if (before && gap > piece.size * 0.18 && !/\s$/.test(last.text) && !/^\s/.test(piece.text)) push(runs, ' ', last)
    push(runs, piece.text, piece)
    before = piece
  }
  const size = median(pieces.flatMap((p) => new Array<number>(Math.min(50, p.text.length)).fill(p.size)))
  const main = pieces.reduce((a, b) => (b.text.length * b.size > a.text.length * a.size ? b : a))
  const clean = tidy(runs)
  return {
    x0: Math.min(...pieces.map((p) => p.x0)),
    x1: Math.max(...pieces.map((p) => p.x1)),
    y0: main.y - size * 0.8,
    y1: main.y + size * 0.2,
    y: main.y,
    size,
    runs: clean,
    text: plain(clean).trim(),
  }
}

/** Takes out the dots that lead to something at the end of the line. Dots to write on stay. */
function withoutLeaders(line: Piece[]): Piece[] {
  if (!line.some(({ text }) => LEADER_START.test(text))) return line
  const end = Math.max(...line.filter(({ text }) => /[\p{L}\p{N}]/u.test(text)).map(({ x1 }) => x1))
  return line.flatMap((piece) => {
    const found = LEADER_START.exec(piece.text)
    if (!found) return [piece]
    const each = (piece.x1 - piece.x0) / piece.text.length
    const stop = found.index + found[0].length
    const front = piece.text.slice(0, found.index).trimEnd()
    const back = piece.text.slice(stop).trimStart()
    if (!back && piece.x1 >= end) return [piece]
    return [
      ...(front ? [{ ...piece, text: front, x1: piece.x0 + found.index * each }] : []),
      ...(back ? [{ ...piece, text: back, x0: Math.max(piece.x0 + stop * each, piece.x1 - back.length * each) }] : []),
    ]
  })
}

/** Pieces that stand on one line. */
function onLines(pieces: Piece[]): Piece[][] {
  const sorted = [...pieces].sort((a, b) => a.y - b.y || a.x0 - b.x0)
  const lines: { y: number; size: number; pieces: Piece[] }[] = []
  for (const piece of sorted) {
    const line = lines[lines.length - 1]
    if (line && Math.abs(piece.y - line.y) <= Math.max(2, Math.max(piece.size, line.size) * 0.42)) {
      line.pieces.push(piece)
      // A small raised figure must not decide where the line is.
      if (piece.size > line.size) Object.assign(line, { y: piece.y, size: piece.size })
    } else lines.push({ y: piece.y, size: piece.size, pieces: [piece] })
  }
  return lines.map((line) => line.pieces.sort((a, b) => a.x0 - b.x0))
}

/** Cuts a line where the gap is far wider than a space: a column ends there, not a word. */
function segments(line: Piece[]): Seg[] {
  const groups: Piece[][] = []
  let end = -Infinity
  for (const piece of withoutLeaders(line)) {
    if (piece.x0 - end > piece.size * 0.9 || !groups.length) groups.push([piece])
    else groups[groups.length - 1].push(piece)
    end = Math.max(end, piece.x1)
  }
  return groups.map(segFrom).filter((seg) => seg.text)
}

function rowsOf(segs: Seg[]): Row[] {
  const rows: Row[] = []
  for (const seg of [...segs].sort((a, b) => a.y - b.y)) {
    const row = rows[rows.length - 1]
    if (row && Math.abs(seg.y - row.y) <= Math.max(2, Math.max(seg.size, row.size) * 0.42)) row.segs.push(seg)
    else rows.push({ ...seg, segs: [seg] })
  }
  for (const row of rows) {
    row.segs.sort((a, b) => a.x0 - b.x0)
    Object.assign(row, around(row.segs), { size: median(row.segs.map((s) => s.size)) })
  }
  return rows
}

function rowRuns(row: Row): Run[] {
  const order = isRtl(row.segs.map((s) => s.text).join(' ')) ? [...row.segs].reverse() : row.segs
  const runs: Run[] = []
  for (const seg of order) {
    if (runs.length) push(runs, ' ', runs[runs.length - 1])
    for (const { text, ...style } of seg.runs) push(runs, text, style)
  }
  return tidy(runs)
}

// --- tables drawn with lines ---

const NEAR = 3

/** The middles of groups of values that are nearly equal. */
function clusters(values: number[]): number[] {
  const out: number[][] = []
  for (const value of [...values].sort((a, b) => a - b)) {
    const last = out[out.length - 1]
    if (last && value - last[last.length - 1] <= NEAR) last.push(value)
    else out.push([value])
  }
  return out.map((group) => sum(group) / group.length)
}

/** Puts lines together that touch or cross each other. */
function grids(rules: Box[]): { across: Box[]; down: Box[] }[] {
  const across = rules.filter((r) => r.x1 - r.x0 >= r.y1 - r.y0)
  const down = rules.filter((r) => r.x1 - r.x0 < r.y1 - r.y0)
  if (across.length < 2 || down.length < 2 || across.length * down.length > 4e6) return []
  const parent = [...across, ...down].map((_, i) => i)
  const root = (i: number): number => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]]
    return i
  }
  across.forEach((a, i) =>
    down.forEach((d, k) => {
      const touch = d.x0 >= a.x0 - NEAR && d.x1 <= a.x1 + NEAR && a.y0 >= d.y0 - NEAR && a.y1 <= d.y1 + NEAR
      if (touch) parent[root(i)] = root(across.length + k)
    }),
  )
  const groups = new Map<number, { across: Box[]; down: Box[] }>()
  const of = (i: number) => {
    const key = root(i)
    if (!groups.has(key)) groups.set(key, { across: [], down: [] })
    return groups.get(key)!
  }
  across.forEach((a, i) => of(i).across.push(a))
  down.forEach((d, k) => of(across.length + k).down.push(d))
  return [...groups.values()].filter((g) => g.across.length > 1 && g.down.length > 1)
}

const covers = (lines: [number, number][], from: number, to: number) => {
  const length = to - from
  let found = 0
  let end = from
  for (const [a, b] of lines.sort((p, q) => p[0] - q[0])) {
    const start = Math.max(end, a - NEAR)
    const stop = Math.min(to, b + NEAR)
    if (stop > start) found += stop - start
    end = Math.max(end, stop)
  }
  return found > length * 0.6
}

/** Words that run over a line between two cells were written side by side with only a space between them. */
function cutAt(pieces: Piece[], xs: number[]): Piece[] {
  return pieces.flatMap((piece) => {
    const x = xs.find((edge) => edge > piece.x0 + piece.size * 0.4 && edge < piece.x1 - piece.size * 0.4)
    if (x === undefined) return [piece]
    const each = (piece.x1 - piece.x0) / piece.text.length
    const at = (x - piece.x0) / each
    const spaces = [...piece.text.matchAll(/\s/g)].map((found) => found.index)
    const cut = spaces.sort((a, b) => Math.abs(a - at) - Math.abs(b - at))[0]
    if (cut === undefined || Math.abs(cut - at) > 4) return [piece]
    const left = { ...piece, text: piece.text.slice(0, cut), x1: Math.min(x - 1, piece.x0 + cut * each) }
    const right = { ...piece, text: piece.text.slice(cut + 1), x0: Math.max(x + 1, piece.x0 + (cut + 1) * each) }
    return [left, ...cutAt([right], xs)]
  })
}

type Cell = { lines: Seg[]; box: Box }

function tableBlock(cells: Run[][][], right: boolean[] | null): TableBlock {
  const rows = cells.map((row) => row.map((runs) => plain(runs)))
  // A first row of labels above rows that carry numbers is a header row, and so is one that alone is bold.
  const [first, ...rest] = rows
  const labels = first.every((cell) => !NUMERIC.test(cell))
  const bold = (row: Run[][]) => row.some((runs) => runs.length) && row.every((runs) => runs.every((r) => r.bold))
  const header =
    rest.length > 0 &&
    labels &&
    (rest.some((row) => row.some((cell) => NUMERIC.test(cell))) || (bold(cells[0]) && !cells.slice(1).some(bold)))
  const table: TableBlock = { kind: 'table', rows, header }
  // The header is drawn bold anyway.
  const rich = header ? [cells[0].map((runs) => runs.map(({ bold: _bold, ...run }) => run)), ...cells.slice(1)] : cells
  if (rich.some((row) => row.some(styled))) table.rich = rich
  if (right?.some(Boolean)) table.right = right
  return table
}

/** Columns whose words end at one place but start at many, as numbers are set. */
function rightSide(columns: Seg[][]): boolean[] {
  return columns.map((segs) => {
    const body = segs.length > 2 ? segs.slice(1) : segs
    if (body.length < 2) return false
    const spread = (values: number[]) => Math.max(...values) - Math.min(...values)
    return spread(body.map((s) => s.x1)) < 3 && spread(body.map((s) => s.x0)) > 4
  })
}

function drawnTables(content: PageContent): { tables: Thing[]; rest: Piece[] } {
  let rest = content.pieces
  const tables: Thing[] = []
  for (const { across, down } of grids(content.rules)) {
    let xs = clusters(down.map((d) => (d.x0 + d.x1) / 2))
    let ys = clusters(across.map((a) => (a.y0 + a.y1) / 2))
    // Tables are often left open at the sides.
    const far = around([...across, ...down])
    xs = [...(xs[0] - far.x0 > 8 ? [far.x0] : []), ...xs, ...(far.x1 - xs[xs.length - 1] > 8 ? [far.x1] : [])]
    ys = [...(ys[0] - far.y0 > 8 ? [far.y0] : []), ...ys, ...(far.y1 - ys[ys.length - 1] > 8 ? [far.y1] : [])]
    const wide = xs.length - 1
    const high = ys.length - 1
    if (wide < 2 || high < 1 || wide > 60 || high > 400) continue
    const inside = (p: Piece) => {
      const x = (p.x0 + p.x1) / 2
      const y = p.y - p.size * 0.3
      return x > xs[0] && x < xs[wide] && y > ys[0] && y < ys[high]
    }
    const words = rest.filter(inside)
    if (!words.length) continue

    const parent = Array.from({ length: wide * high }, (_, i) => i)
    const root = (i: number): number => (parent[i] === i ? i : (parent[i] = root(parent[i])))
    const downAt = xs.map((x) => down.filter((d) => Math.abs((d.x0 + d.x1) / 2 - x) <= NEAR * 1.5))
    const acrossAt = ys.map((y) => across.filter((a) => Math.abs((a.y0 + a.y1) / 2 - y) <= NEAR * 1.5))
    for (let r = 0; r < high; r += 1) {
      for (let c = 0; c < wide; c += 1) {
        const at = r * wide + c
        const rightEdge = downAt[c + 1].map((d): [number, number] => [d.y0, d.y1])
        const lowEdge = acrossAt[r + 1].map((a): [number, number] => [a.x0, a.x1])
        // The smaller number stays the root, so the words of a joined cell go to its first place.
        const join = (other: number) => {
          const [a, b] = [root(at), root(other)].sort((p, q) => p - q)
          parent[b] = a
        }
        if (c + 1 < wide && !covers(rightEdge, ys[r], ys[r + 1])) join(at + 1)
        if (r + 1 < high && !covers(lowEdge, xs[c], xs[c + 1])) join(at + wide)
      }
    }
    const cells = new Map<number, Piece[]>()
    const place = (edges: number[], value: number) => edges.findIndex((edge, i) => i > 0 && value < edge) - 1
    for (const piece of cutAt(words, xs)) {
      const c = place(xs, (piece.x0 + piece.x1) / 2)
      const r = place(ys, piece.y - piece.size * 0.3)
      if (c < 0 || r < 0) continue
      const key = root(r * wide + c)
      cells.set(key, [...(cells.get(key) ?? []), piece])
    }
    const columnsUsed = new Set([...cells.keys()].map((key) => key % wide))
    // A chart has such lines too, with hardly a word between them.
    if (columnsUsed.size < 2 || cells.size < Math.max(2, wide * high * 0.12)) continue

    const filled: Cell[][] = []
    for (let r = 0; r < high; r += 1) {
      const row = Array.from({ length: wide }, (_, c): Cell => {
        const pieces = root(r * wide + c) === r * wide + c ? (cells.get(r * wide + c) ?? []) : []
        return {
          lines: onLines(pieces).map(segFrom),
          box: { x0: xs[c], x1: xs[c + 1], y0: ys[r], y1: ys[r + 1] },
        }
      })
      filled.push(...splitBand(row))
    }
    // Two lines close together make an empty strip.
    const keepColumn = xs.slice(1).map((x, c) => x - xs[c] > 7 || filled.some((row) => row[c].lines.length))
    const keepRow = (row: Cell[]) => row[0].box.y1 - row[0].box.y0 > 7 || row.some((cell) => cell.lines.length)
    const kept = filled.filter(keepRow).map((row) => row.filter((_, c) => keepColumn[c]))
    const columns = kept[0].map((_, c) => kept.flatMap((row) => row[c].lines))
    tables.push({
      x0: xs[0],
      x1: xs[wide],
      y0: ys[0],
      y1: ys[high],
      image: false,
      columns: xs,
      block: tableBlock(
        kept.map((row) => row.map((cell) => joinLines(cell.lines))),
        rightSide(columns),
      ),
    })
    const taken = new Set(words)
    rest = rest.filter((piece) => !taken.has(piece))
  }
  return { tables, rest }
}

function joinLines(lines: Seg[]): Run[] {
  const runs: Run[] = []
  for (const line of lines) {
    if (runs.length) push(runs, ' ', runs[runs.length - 1])
    for (const { text, ...style } of line.runs) push(runs, text, style)
  }
  return tidy(runs)
}

/** Some tables only have lines around the whole body and between the columns. Its rows then come from the words. */
function splitBand(row: Cell[]): Cell[][] {
  const lines = row.flatMap((cell) => cell.lines)
  const bands = rowsOf(lines)
  if (bands.length < 2) return [row]
  const stacked = row.some((cell) => cell.lines.length > 1 && cell.lines.every((line) => NUMBERISH.test(line.text)))
  const full = bands.filter((band) => band.segs.length > 1).length
  if (!stacked && !(bands.length >= 4 && full >= bands.length * 0.7 && row.length > 2)) return [row]
  const out: Cell[][] = []
  for (const band of bands) {
    const own = new Set(band.segs)
    const next = row.map((cell) => ({ box: cell.box, lines: cell.lines.filter((line) => own.has(line)) }))
    const before = out[out.length - 1]
    // Only the words in the middle go on: the row above was too long for its cell.
    if (before && !next.some((cell) => cell.lines.some((line) => NUMBERISH.test(line.text))) && own.size === 1)
      next.forEach((cell, c) => before[c].lines.push(...cell.lines))
    else out.push(next)
  }
  return out
}

// --- columns ---

type Side = { segs: Seg[]; score: number }

/** How much one side of a gap reads like running text, and not like the column of a table. */
function sideOf(segs: Seg[]): Side {
  const words = segs.map((s) => Math.max(s.text.split(/\s+/).length, Math.round(s.text.length / 8)))
  const widths = segs.map((s) => s.x1 - s.x0)
  const wide = percentile(widths, 0.9)
  const share = (test: (seg: Seg, i: number) => boolean) => segs.filter(test).length / segs.length
  const typical = median(words)
  let score = 0
  if (typical >= 4) score += 1
  if (typical >= 7) score += 1
  if (typical <= 2) score -= 2
  if (share((_, i) => widths[i] >= wide * 0.8) >= 0.5) score += 1
  if (share((s) => /^\p{Ll}/u.test(s.text)) >= 0.25) score += 1
  if (share((s) => NUMBERISH.test(s.text)) > 0.3) score -= 3
  return { segs, score }
}

const alone = (a: Seg[], b: Seg[]) =>
  a.filter((s) => !b.some((o) => Math.abs(o.y - s.y) <= Math.max(1.5, s.size * 0.2))).length / a.length

type Split = { above: Item[]; left: Item[]; right: Item[]; below: Item[] }

function findColumns(items: Item[]): Split | null {
  const sorted = [...items].sort((a, b) => a.box.y0 - b.box.y0)
  const segs = sorted.flatMap((item) => (item.seg ? [item.seg] : []))
  if (segs.length < 6) return null
  const size = median(segs.map((s) => s.size))
  const edges = (values: number[], move: number) => {
    const out: number[] = []
    let group: number[] = []
    const close = () => {
      if (group.length >= 3) out.push((move < 0 ? group[0] : group[group.length - 1]) + move)
      group = []
    }
    for (const value of values.sort((a, b) => a - b)) {
      if (group.length && value - group[group.length - 1] > 2) close()
      group.push(value)
    }
    close()
    return out
  }
  const cuts = [
    ...edges(
      segs.map((s) => s.x0),
      -size * 0.3,
    ),
    ...edges(
      segs.map((s) => s.x1),
      size * 0.3,
    ),
  ]

  let best: { weight: number; split: Split } | null = null
  for (const cut of cuts) {
    let from = 0
    for (let i = 0; i <= sorted.length; i += 1) {
      const box = sorted[i]?.box
      if (box && (box.x1 <= cut || box.x0 >= cut)) continue
      const band = sorted.slice(from, i)
      const start = from
      from = i + 1
      const of = (test: (box: Box) => boolean) => band.flatMap(({ seg }) => (seg && test(seg) ? [seg] : []))
      const left = of((b) => b.x1 <= cut)
      const right = of((b) => b.x0 >= cut)
      if (left.length < 3 || right.length < 3) continue
      if (Math.min(...right.map((s) => s.x0)) - Math.max(...left.map((s) => s.x1)) < size * 0.7) continue
      const [l, r] = [around(left), around(right)]
      const shared = Math.min(l.y1, r.y1) - Math.max(l.y0, r.y0)
      if (shared < size * 3 || shared < Math.min(l.y1 - l.y0, r.y1 - r.y0) * 0.5) continue
      const scores = [sideOf(left).score, sideOf(right).score]
      const apart = Math.min(alone(left, right), alone(right, left))
      const prose = Math.min(...scores) >= 2 || (apart >= 0.4 && Math.max(...scores) >= 2 && Math.min(...scores) >= 0)
      if (!prose) continue
      const weight = sum(band.map(({ seg }) => seg?.text.length ?? 0)) * (1 + shared / 1000)
      if (best && best.weight >= weight) continue

      // What stands above or below both columns on one side only belongs to neither.
      const low = Math.min(l.y1, r.y1)
      const top = Math.max(l.y0, r.y0)
      const loose = (item: Item, side: 'above' | 'below') => {
        const mine = band.filter(({ box: b }) => b.x1 <= cut === item.box.x1 <= cut)
        if (side === 'below') {
          const before = Math.max(-Infinity, ...mine.filter((o) => o.box.y0 < item.box.y0).map((o) => o.box.y1))
          return item.box.y0 > low + size * 0.5 && item.box.y0 - before > size * 1.1
        }
        const after = Math.min(Infinity, ...mine.filter((o) => o.box.y0 > item.box.y0).map((o) => o.box.y0))
        return item.box.y1 < top - size * 0.5 && after - item.box.y1 > size * 1.1
      }
      let first = 0
      while (first < band.length && loose(band[first], 'above')) first += 1
      let last = band.length
      const tail = band.findIndex((item, k) => k >= first && loose(item, 'below'))
      // Nothing after the loose line may go back to being a column.
      if (tail >= 0 && band.slice(tail).every((item) => item.box.y0 > low + size * 0.5) && sorted[i]) last = tail
      const middle = band.slice(first, last)
      best = {
        weight,
        split: {
          above: [...sorted.slice(0, start), ...band.slice(0, first)],
          left: middle.filter((item) => item.box.x1 <= cut),
          right: middle.filter((item) => item.box.x0 >= cut),
          below: [...band.slice(last), ...sorted.slice(i)],
        },
      }
    }
  }
  return best?.split ?? null
}

// --- paragraphs ---

type Ctx = {
  body: number
  options: LayoutOptions
  /** Words that also stand somewhere in the document unbroken, to tell a cut word from one with a hyphen. */
  words: Set<string>
}

function tableFromRows(rows: Row[]): Thing | null {
  const segs = rows.flatMap((row) => row.segs)
  // How many rows cover each place. Where hardly any does, one column ends and another starts.
  const edges = segs.flatMap((s): [number, number][] => [
    [s.x0, 1],
    [s.x1, -1],
  ])
  edges.sort((a, b) => a[0] - b[0] || b[1] - a[1])
  const allowed = rows.length >= 12 ? Math.floor(rows.length * 0.08) : 0
  const columns: { x0: number; x1: number }[] = []
  let covering = 0
  for (const [x, change] of edges) {
    const before = covering
    covering += change
    if (before <= allowed && covering > allowed) {
      const last = columns[columns.length - 1]
      if (last && x - last.x1 < 1) continue
      columns.push({ x0: x, x1: x })
    } else if (before > allowed && covering <= allowed) columns[columns.length - 1].x1 = x
  }
  if (columns.length < 2 || columns.length > 40) return null
  const columnOf = (seg: Seg) => {
    const shares = columns.map((c) => Math.min(c.x1, seg.x1) - Math.max(c.x0, seg.x0))
    const most = Math.max(...shares)
    return shares.findIndex((share) => share > 0 && share >= most * 0.5 && share >= Math.min(most, 1))
  }
  const placed = rows.map((row) => {
    const cells = columns.map((): Seg[] => [])
    for (const seg of row.segs) cells[Math.max(0, columnOf(seg))].push(seg)
    return { row, cells }
  })
  const several = placed.filter(({ cells }) => cells.filter((c) => c.length).length > 1).length
  if (several < Math.max(2, rows.length * 0.5)) return null
  // Two lines of a paragraph that happen to have a wide gap at the same place.
  if (rows.length === 2 && columns.length === 2 && median(segs.map((s) => s.text.split(' ').length)) >= 5) return null

  // Rows that only go on with the cells above them.
  const steps = placed.slice(1).map(({ row }, i) => row.y - placed[i].row.y)
  const usual = median(steps)
  const joined: typeof placed = []
  placed.forEach((entry, i) => {
    const before = joined[joined.length - 1]
    const step = steps[i - 1]
    const filled = entry.cells.filter((c) => c.length).length
    const goesOn =
      before &&
      step <= entry.row.size * 1.45 &&
      !entry.cells.some((c) => c.some((s) => NUMBERISH.test(s.text))) &&
      ((!entry.cells[0].length && filled < columns.length) || (filled === 1 && step < usual * 0.85)) &&
      entry.cells.every((c, k) => !c.length || before.cells[k].length)
    if (goesOn) entry.cells.forEach((c, k) => before.cells[k].push(...c))
    else joined.push({ row: entry.row, cells: entry.cells.map((c) => [...c]) })
  })
  if (joined.length < 2) return null
  const cells = joined.map(({ cells: row }) => row.map(joinLines))
  return {
    ...around(rows),
    image: false,
    columns: [...columns.map((c) => c.x0), columns[columns.length - 1].x1],
    block: tableBlock(cells, rightSide(columns.map((_, c) => joined.flatMap(({ cells: row }) => row[c].slice(0, 1))))),
  }
}

/** The paragraphs, lists and simple tables of one column of a page. */
function readColumn(items: Item[], right: number, ctx: Ctx): PlacedBlock[] {
  const { body, options } = ctx
  const out: PlacedBlock[] = []
  const rows = rowsOf(items.flatMap((item) => (item.seg ? [item.seg] : [])))
  const things = items.flatMap((item) => (item.thing ? [item.thing] : [])).sort((a, b) => a.y0 - b.y0)
  const isBody = (row: Row) => Math.abs(row.size - body) <= body * 0.1
  const isBig = (row: Row) => row.size > body * 1.18

  // Leading inside a paragraph is the tightest gap the page uses, so take a low
  // percentile of the body-to-body gaps: the median would sit halfway between
  // line leading and paragraph spacing on a page with few paragraphs, and the
  // space above a heading would skew it further.
  const gaps: number[] = []
  for (let i = 1; i < rows.length; i += 1) {
    const gap = rows[i].y - rows[i - 1].y
    if (gap > 0 && isBody(rows[i - 1]) && isBody(rows[i])) gaps.push(gap)
  }
  const normalGap = Math.max(percentile(gaps, 0.25) || body * 1.2, body)
  const main = rows.filter(isBody)
  const leftEdge = Math.min(...main.map((row) => row.x0), Infinity)
  const widest = Math.max(...main.map((row) => row.x1 - row.x0), 1)

  let open: { runs: Run[]; box: Box[]; item: { x: number; marker: string; depth: number } | null; last: Row } | null =
    null
  const later: Thing[] = []
  /** Where the signs of the open list stand, one for each level. */
  let levels: number[] = []
  const flush = () => {
    if (open) {
      const { runs, box, item } = open
      open = null
      const clean = tidy(runs)
      if (clean.length) {
        const block: DocBlock = item
          ? { kind: 'li', runs: clean, depth: item.depth, marker: item.marker }
          : { kind: 'p', runs: clean }
        out.push({ ...around(box), block })
        if (!item) levels = []
      }
    }
    out.push(...later.splice(0))
  }

  const firstWord = (row: Row) => {
    const [seg] = row.segs
    return ((seg.x1 - seg.x0) * (seg.text.split(/\s/)[0].length || 1)) / Math.max(1, seg.text.length)
  }

  const add = (row: Row, runs: Run[]) => {
    const text = plain(runs)
    const current = open!
    const before = plain(current.runs)
    const cut = /(\p{L}{2,})[-\u00ad\u2010]$/u.exec(before)
    if (cut && /^\p{Ll}/u.test(text)) {
      // A word cut at the end of a line, unless it is written with a hyphen elsewhere too.
      const whole = `${cut[1]}-${/^\p{L}+/u.exec(text)![0]}`.toLowerCase()
      const last = current.runs[current.runs.length - 1]
      if (!ctx.words.has(whole)) last.text = last.text.slice(0, -1)
    } else {
      // The next word would still have fitted, so the line ends here on purpose, as in an address.
      const room = right - current.last.x1
      const meant = room > firstWord(row) + row.size * 1.5 && !isRtl(text)
      push(current.runs, meant ? '\n' : ' ', current.runs[current.runs.length - 1] ?? {})
    }
    for (const { text: words, ...style } of runs) push(current.runs, words, style)
    current.box.push(row)
    current.last = row
  }

  const place = (until: number, row: Row | null) => {
    while (things.length && (things[0].y0 + Math.min(things[0].y1, things[0].y0 + body)) / 2 < until) {
      const thing = things.shift()!
      const aside = open && row && thing.image && (thing.x0 >= open.last.x1 || thing.x1 <= open.last.x0)
      if (aside) later.push(thing)
      else {
        flush()
        out.push(thing)
        levels = []
      }
    }
  }

  let index = 0
  while (index < rows.length) {
    const row = rows[index]
    place(row.y0, row)
    const prev = rows[index - 1]

    // Tables are usually set smaller than the body, so the test is "not a heading" rather than "matches the body size".
    const tabular = (r: Row | undefined) => !!r && r.segs.length >= 2 && !isBig(r) && !isListRow(r)
    if (tabular(row)) {
      const stop = things[0]?.y0 ?? Infinity
      let end = index
      for (let next = index + 1; next < rows.length && rows[next].y0 < stop; next += 1) {
        const step = rows[next].y - rows[next - 1].y
        if (step > Math.max(normalGap * 3.2, rows[next].size * 4)) break
        if (tabular(rows[next])) end = next
        // One line alone may be a cell that goes on, or a name over some rows.
        else if (isBig(rows[next]) || next - end > 3) break
      }
      const table = end > index ? tableFromRows(rows.slice(index, end + 1)) : null
      const plainEnd = lastTabular(rows, index, tabular)
      const found =
        table ?? (plainEnd > index && plainEnd < end ? tableFromRows(rows.slice(index, plainEnd + 1)) : null)
      if (found) {
        flush()
        out.push(found)
        levels = []
        index = (found === table ? end : plainEnd) + 1
        continue
      }
    }

    const runs = rowRuns(row)
    const text = plain(runs)
    const gap = prev ? row.y - prev.y : 0

    if (options.headings !== false && isBig(row)) {
      flush()
      levels = []
      const last = out[out.length - 1]
      const goesOn =
        last?.block.kind === 'h' &&
        prev &&
        isBig(prev) &&
        Math.abs(prev.size - row.size) < row.size * 0.06 &&
        gap < row.size * 1.5 &&
        !later.length
      const plainRuns = runs.every((r) => r.bold) ? runs.map(({ bold: _bold, ...rest }) => rest) : runs
      if (goesOn && last.block.kind === 'h') {
        last.block.runs = tidy([...last.block.runs, { text: ' ' }, ...plainRuns])
        Object.assign(last, around([last, row]))
      } else {
        const ratio = row.size / body
        const level = ratio > 1.7 ? 1 : ratio > 1.4 ? 2 : ratio > 1.25 ? 3 : 4
        out.push({ ...around([row]), block: { kind: 'h', level, runs: plainRuns } })
      }
      index += 1
      continue
    }

    const sign = bulletOf(row, text)
    const item = open?.item ?? null
    // A wide gap, a size change, or a new bullet all end the previous paragraph.
    const breaks =
      !open ||
      !prev ||
      gap > normalGap * 1.55 ||
      !!sign ||
      isBig(prev) ||
      (item
        ? // The lines of a list item stand under its words, not under its sign.
          Math.abs(row.x0 - item.x) > body * 0.7
        : // An indented first line is the other common paragraph marker.
          Number.isFinite(leftEdge) &&
          isBody(row) &&
          row.x0 > leftEdge + body * 0.6 &&
          row.x0 > prev.x0 + body * 0.6) ||
      // A short line that ends a sentence is the end of its paragraph.
      (prev.x1 - prev.x0 < widest * 0.8 && /[.!?:;"\u201D\u2019)\u0964]$/.test(plain(open.runs).trimEnd()))

    if (breaks) {
      flush()
      if (sign) {
        while (levels.length && row.x0 < levels[levels.length - 1] - body * 0.6) levels.pop()
        if (!levels.length || row.x0 > levels[levels.length - 1] + body * 0.6) levels.push(row.x0)
        const rest = cutFront(runs, sign.length)
        open = { runs: rest, box: [row], item: { x: sign.x, marker: sign.marker, depth: levels.length - 1 }, last: row }
      } else open = { runs: [...runs], box: [row], item: null, last: row }
    } else add(row, runs)
    index += 1
  }
  place(Infinity, null)
  flush()
  return out
}

function lastTabular(rows: Row[], from: number, tabular: (row: Row) => boolean): number {
  let end = from
  while (end + 1 < rows.length && tabular(rows[end + 1])) end += 1
  return end
}

/** A sign and its words stand apart, but are one thing. */
const isListRow = (row: Row) =>
  row.segs.length === 2 && (SIGN.test(row.segs[0].text) || /^(?:\(?\d{1,3}[.)]|[a-z][.)]|o)$/i.test(row.segs[0].text))

function bulletOf(row: Row, text: string): { marker: string; length: number; x: number } | null {
  const [first, second] = row.segs
  const apart = isListRow(row) && second
  const found = BULLET.exec(text) ?? (apart ? /^\s*(\S{1,5})\s+/.exec(text) : null)
  if (!found) return null
  const each = (first.x1 - first.x0) / Math.max(1, first.text.length)
  const marker = SIGN.test(found[1]) || (apart && found[1] === 'o') ? '•' : found[1]
  return { marker, length: found[0].length, x: apart ? second.x0 : first.x0 + found[0].length * each }
}

/** Joins what was one paragraph before it was cut by the end of a column or a page. */
function goOn(blocks: PlacedBlock[], next: PlacedBlock[]): PlacedBlock[] {
  const last = blocks[blocks.length - 1]
  const first = next[0]
  if (!last || !first || (last.block.kind !== 'p' && last.block.kind !== 'li') || first.block.kind !== 'p')
    return [...blocks, ...next]
  const before = plain(last.block.runs)
  const after = plain(first.block.runs)
  if (/[.!?:;\u0964"\u201D]$/.test(before) || !/^\p{Ll}/u.test(after)) return [...blocks, ...next]
  const cut = /\p{L}{2,}-$/u.test(before)
  const front = last.block.runs.map((r) => ({ ...r }))
  if (cut) front[front.length - 1].text = front[front.length - 1].text.slice(0, -1)
  else front.push({ text: ' ' })
  const block = { ...last.block, runs: tidy([...front, ...first.block.runs]) }
  return [...blocks.slice(0, -1), { ...last, block }, ...next.slice(1)]
}

function readRegion(items: Item[], right: number, ctx: Ctx, depth = 0): PlacedBlock[] {
  if (!items.length) return []
  const split = depth < 12 ? findColumns(items) : null
  if (!split) return readColumn(items, right, ctx)
  const { above, left, right: other, below } = split
  const words = [...left, ...other].map(({ seg }) => seg?.text ?? '').join(' ')
  const columns = isRtl(words) ? [other, left] : [left, other]
  const parts = [
    readRegion(above, right, ctx, depth + 1),
    ...columns.map((side) => readRegion(side, Math.max(...side.map(({ box }) => box.x1)), ctx, depth + 1)),
    readRegion(below, right, ctx, depth + 1),
  ]
  return parts.reduce(goOn, [])
}

// --- running heads ---

type HeadRow = { key: string; pieces: Piece[] }

/** Lines repeated at the same height on most pages are running heads, not content. */
function runningHeads(pages: PageContent[]): Set<Piece> {
  const out = new Set<Piece>()
  if (pages.length < 2) return out
  const rows = pages.map((page) =>
    onLines(page.pieces).map((pieces): HeadRow => {
      const text = pieces.map((p) => p.text).join(' ')
      return { key: `${Math.round(pieces[0].y / 6)}:${text.replace(/\s+/g, '').replace(/\d+/g, '#')}`, pieces }
    }),
  )
  // Only the top and bottom of a page can hold a running head; repeated body
  // lines (a form, a template) are content and must survive.
  const few = pages.length < 4
  const edges = rows.map((lines, i) => {
    // With so few pages, only what is written in the margin of all of them counts.
    const { height } = pages[i]
    if (few) return lines.filter(({ pieces: [{ y }] }) => height > 0 && (y < height * 0.07 || y > height * 0.94))
    return lines.length <= 6 ? lines : [...lines.slice(0, 3), ...lines.slice(-3)]
  })
  const counts = new Map<string, number>()
  for (const lines of edges) {
    for (const key of new Set(lines.map((line) => line.key))) counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  const threshold = few ? pages.length : Math.max(3, Math.ceil(pages.length * 0.6))
  for (const line of edges.flat()) {
    if ((counts.get(line.key) ?? 0) >= threshold) line.pieces.forEach((piece) => out.add(piece))
  }
  return out
}

/** A logo that stands at the same place on most pages. */
function runningPictures(pages: PageContent[]): Set<string> {
  if (pages.length < 4) return new Set()
  const counts = new Map<string, number>()
  for (const page of pages)
    for (const key of new Set(page.pictures.map(pictureKey))) counts.set(key, (counts.get(key) ?? 0) + 1)
  return new Set([...counts].filter(([, count]) => count >= Math.max(3, pages.length * 0.6)).map(([key]) => key))
}
const pictureKey = ({ key, x0, y0 }: { key: string } & Box) => `${key}:${Math.round(x0 / 6)}:${Math.round(y0 / 6)}`

// --- the document ---

/** The rows of a table that goes on after the end of a page, without the header that is printed again. */
export function joinTables(before: PlacedBlock | undefined, after: PlacedBlock | undefined): PlacedBlock | null {
  if (before?.block.kind !== 'table' || after?.block.kind !== 'table' || !before.columns || !after.columns) return null
  const [a, b] = [before.block, after.block]
  const wide = a.rows[0].length
  if (wide !== b.rows[0].length || before.columns.length !== after.columns.length) return null
  const again = a.rows[0].every((cell, c) => cell === b.rows[0][c]) && a.rows[0].some(Boolean)
  const near = (x: number, i: number) => Math.abs(x - after.columns![i]) < 6
  // Columns without lines move with their longest word, so most of them have to stand where they stood.
  const placed = before.columns.filter(near).length >= Math.ceil(before.columns.length * 0.75)
  if (!again && (!placed || b.header)) return null
  const skip = again ? 1 : 0
  const block: TableBlock = { ...a, rows: [...a.rows, ...b.rows.slice(skip)] }
  if (a.rich || b.rich) {
    const rich = (table: TableBlock) => table.rows.map((row, r) => row.map((_, c) => cellRuns(table, r, c)))
    block.rich = [...rich(a), ...rich(b).slice(skip)]
  }
  if (a.right || b.right)
    block.right = a.rows[0].map((_, c) => Boolean((a.right ?? b.right)?.[c] && (b.right ?? a.right)?.[c]))
  return { ...before, block }
}

/** Puts two pages together where a table or a paragraph runs from one to the next. */
function nextPage(blocks: PlacedBlock[], next: PlacedBlock[]): PlacedBlock[] {
  const table = joinTables(blocks[blocks.length - 1], next[0])
  return table ? [...blocks.slice(0, -1), table, ...next.slice(1)] : goOn(blocks, next)
}

export function layoutPages(pages: PageContent[], options: LayoutOptions = {}): DocLayout {
  const heads = options.dropRunningHeads === false ? new Set<Piece>() : runningHeads(pages)
  const logos = options.dropRunningHeads === false ? new Set<string>() : runningPictures(pages)
  const kept = pages.map((page) => ({
    ...page,
    pieces: page.pieces.filter((piece) => !heads.has(piece)),
    pictures: page.pictures.filter((picture) => !logos.has(pictureKey(picture))),
  }))

  const words = new Set<string>()
  for (const { pieces } of kept)
    for (const { text } of pieces)
      for (const [word] of text.matchAll(/\p{L}+(?:-\p{L}+)+(?=\P{L}|$)/gu)) words.add(word.toLowerCase())

  const prepared = kept.map((page) => {
    const { tables, rest } = drawnTables(page)
    return { page, tables, segs: onLines(rest).flatMap(segments) }
  })
  // The size most lines are set in.
  const body =
    median(prepared.flatMap(({ segs }) => segs.map((s) => s.size))) ||
    median(kept.flatMap(({ pieces }) => pieces.map((p) => p.size))) ||
    10
  const ctx: Ctx = { body, options, words }

  const placed = prepared.map(({ page, tables, segs }): PlacedBlock[] => {
    const items: Item[] = segs.map((seg) => ({ box: seg, seg }))
    for (const thing of tables) items.push({ box: thing, thing })
    for (const { block, x0, y0, x1, y1 } of page.pictures) {
      const thing: Thing = { x0, y0, x1, y1, block, image: true }
      items.push({ box: thing, thing })
    }
    if (page.scan) return []
    const right = Math.max(0, ...segs.map((s) => s.x1))
    const blocks = readRegion(items, right, ctx)
    if (page.aside.length) {
      const text = page.aside.join(' ').replace(/\s+/g, ' ')
      blocks.push({ x0: 0, y0: page.height, x1: 0, y1: page.height, block: { kind: 'p', runs: [{ text }] } })
    }
    return blocks
  })

  const blocks: DocBlock[] = []
  if (options.pageBreaks) {
    placed.forEach((page, index) => {
      if (index > 0) blocks.push({ kind: 'break' })
      blocks.push(...page.map(({ block }) => block))
    })
  } else blocks.push(...placed.reduce(nextPage, []).map(({ block }) => block))
  return { blocks, pages: placed }
}

export const pageTexts = (layout: DocLayout): string[] =>
  layout.pages.map((page) => blocksToText(page.map(({ block }) => block)))
