/**
 * Layout maths for sprite sheets, contact sheets, and grid splits. Pure, so
 * the packers can be checked for overlaps and bounds without a canvas.
 */
import { alphaBounds } from './colorKey'

export type Size = { w: number; h: number }
export type Rect = { x: number; y: number; w: number; h: number }
export type PackMethod = 'grid' | 'shelf' | 'maxrects'
/** `rects[i]` is where input `i` goes. */
export type PackResult = { width: number; height: number; rects: Rect[] }

export function nextPow2(n: number): number {
  let p = 1
  while (p < n) p *= 2
  return p
}

export function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
}

/** Every item in a cell the size of the largest item, `columns` across (auto ≈ square). */
export function packGrid(sizes: readonly Size[], padding = 0, columns = 0): PackResult {
  if (!sizes.length) return { width: 0, height: 0, rects: [] }
  const cellW = Math.max(...sizes.map((s) => s.w))
  const cellH = Math.max(...sizes.map((s) => s.h))
  const cols = Math.max(1, Math.min(sizes.length, columns || Math.ceil(Math.sqrt(sizes.length))))
  const rows = Math.ceil(sizes.length / cols)
  const rects = sizes.map((s, i) => ({
    x: padding + (i % cols) * (cellW + padding),
    y: padding + Math.floor(i / cols) * (cellH + padding),
    w: s.w,
    h: s.h,
  }))
  return { width: padding + cols * (cellW + padding), height: padding + rows * (cellH + padding), rects }
}

function targetWidth(sizes: readonly Size[], padding: number, factor = 1): number {
  const area = sizes.reduce((sum, s) => sum + (s.w + padding) * (s.h + padding), 0)
  const widest = Math.max(...sizes.map((s) => s.w + padding))
  return Math.max(widest, Math.ceil(Math.sqrt(area) * factor))
}

function finish(placed: Rect[], sizes: readonly Size[], padding: number): PackResult {
  const rects = placed.map((r, i) => ({ x: r.x + padding, y: r.y + padding, w: sizes[i].w, h: sizes[i].h }))
  const width = Math.max(0, ...placed.map((r) => r.x + r.w)) + padding
  const height = Math.max(0, ...placed.map((r) => r.y + r.h)) + padding
  return { width, height, rects }
}

/** Tallest first, left to right in rows ("shelves") about √area wide. */
export function packShelf(sizes: readonly Size[], padding = 0, width = 0): PackResult {
  if (!sizes.length) return { width: 0, height: 0, rects: [] }
  const limit = width || targetWidth(sizes, padding)
  const order = sizes.map((_, i) => i).sort((a, b) => sizes[b].h - sizes[a].h || sizes[b].w - sizes[a].w)
  const placed: Rect[] = new Array<Rect>(sizes.length)
  let x = 0
  let y = 0
  let shelf = 0
  for (const i of order) {
    const w = sizes[i].w + padding
    const h = sizes[i].h + padding
    if (x > 0 && x + w > limit) {
      x = 0
      y += shelf
      shelf = 0
    }
    placed[i] = { x, y, w, h }
    x += w
    shelf = Math.max(shelf, h)
  }
  return finish(placed, sizes, padding)
}

function contains(a: Rect, b: Rect): boolean {
  return b.x >= a.x && b.y >= a.y && b.x + b.w <= a.x + a.w && b.y + b.h <= a.y + a.h
}

/** MaxRects with bottom-left placement into a bin `binWidth` wide and as tall as it needs. */
function maxRectsInto(sizes: readonly Size[], padding: number, binWidth: number): Rect[] | null {
  const binHeight = sizes.reduce((sum, s) => sum + s.h + padding, 0)
  let free: Rect[] = [{ x: 0, y: 0, w: binWidth, h: binHeight }]
  const order = sizes
    .map((_, i) => i)
    .sort((a, b) => Math.max(sizes[b].w, sizes[b].h) - Math.max(sizes[a].w, sizes[a].h))
  const placed: Rect[] = new Array<Rect>(sizes.length)
  for (const i of order) {
    const w = sizes[i].w + padding
    const h = sizes[i].h + padding
    let best: Rect | null = null
    for (const f of free) {
      if (w > f.w || h > f.h) continue
      if (!best || f.y + h < best.y + best.h || (f.y + h === best.y + best.h && f.x < best.x)) {
        best = { x: f.x, y: f.y, w, h }
      }
    }
    if (!best) return null
    placed[i] = best
    const next: Rect[] = []
    for (const f of free) {
      if (!overlaps(f, best)) {
        next.push(f)
        continue
      }
      if (best.x > f.x) next.push({ x: f.x, y: f.y, w: best.x - f.x, h: f.h })
      if (best.x + best.w < f.x + f.w) next.push({ x: best.x + best.w, y: f.y, w: f.x + f.w - best.x - best.w, h: f.h })
      if (best.y > f.y) next.push({ x: f.x, y: f.y, w: f.w, h: best.y - f.y })
      if (best.y + best.h < f.y + f.h) next.push({ x: f.x, y: best.y + best.h, w: f.w, h: f.y + f.h - best.y - best.h })
    }
    free = next.filter((r, idx) => !next.some((o, j) => j !== idx && contains(o, r) && (!contains(r, o) || j < idx)))
  }
  return placed
}

/** Tight packing: tries a few bin widths and keeps the smallest sheet. */
export function packMaxRects(sizes: readonly Size[], padding = 0): PackResult {
  if (!sizes.length) return { width: 0, height: 0, rects: [] }
  let best: PackResult | null = null
  for (const factor of [1, 1.15, 1.3, 1.6]) {
    const placed = maxRectsInto(sizes, padding, targetWidth(sizes, padding, factor))
    if (!placed) continue
    const result = finish(placed, sizes, padding)
    if (!best || result.width * result.height < best.width * best.height) best = result
  }
  return best ?? packShelf(sizes, padding)
}

export function pack(sizes: readonly Size[], method: PackMethod, padding = 0, powerOfTwo = false): PackResult {
  const result =
    method === 'grid'
      ? packGrid(sizes, padding)
      : method === 'shelf'
        ? packShelf(sizes, padding)
        : packMaxRects(sizes, padding)
  if (!powerOfTwo) return result
  return { ...result, width: nextPow2(result.width), height: nextPow2(result.height) }
}

/** The opaque area of an RGBA buffer, or the whole thing when it is fully transparent. */
export function trimRect(data: Uint8ClampedArray, width: number, height: number): Rect {
  return alphaBounds({ data, width, height }, 0) ?? { x: 0, y: 0, w: width, h: height }
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })

/** Indices in name order (natural: icon2 before icon10) or by area, largest first. */
export function orderIndices(
  items: readonly { name: string; w: number; h: number }[],
  by: 'name' | 'size' | 'none',
): number[] {
  const idx = items.map((_, i) => i)
  if (by === 'name') return idx.sort((a, b) => collator.compare(items[a].name, items[b].name))
  if (by === 'size') return idx.sort((a, b) => items[b].w * items[b].h - items[a].w * items[a].h)
  return idx
}

// ---------- Sprite output ----------

export type SpriteFrame = {
  name: string
  /** Where the (trimmed) image sits on the sheet. */
  x: number
  y: number
  w: number
  h: number
  /** Untrimmed size and the trimmed area's offset inside it. */
  sourceW: number
  sourceH: number
  offsetX: number
  offsetY: number
}

/** `My Icon@2x.png` → `my-icon-2x`. Never starts with a digit. */
export function cssClassName(name: string): string {
  const slug = name
    .replace(/\.[^.]+$/, '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
  if (!slug) return 'image'
  return /^[0-9-]/.test(slug) ? `i-${slug}` : slug
}

/** Class names for every frame, made unique with -2, -3 … */
export function uniqueClassNames(names: readonly string[]): string[] {
  const seen = new Map<string, number>()
  return names.map((name) => {
    const base = cssClassName(name)
    const count = (seen.get(base) ?? 0) + 1
    seen.set(base, count)
    return count === 1 ? base : `${base}-${count}`
  })
}

export type SpriteCssOptions = {
  image: string
  sheetW: number
  sheetH: number
  prefix: string
  /** The art is drawn at 2×: halve every CSS size and set background-size. */
  retina: boolean
}

export function spriteCss(frames: readonly SpriteFrame[], options: SpriteCssOptions): string {
  const k = options.retina ? 2 : 1
  const px = (n: number) => (n === 0 ? '0' : `${n / k}px`)
  const prefix = cssClassName(options.prefix || 'sprite')
  const names = uniqueClassNames(frames.map((f) => f.name))
  const lines = [
    `.${prefix} {`,
    '  display: inline-block;',
    `  background-image: url(${options.image});`,
    '  background-repeat: no-repeat;',
  ]
  if (options.retina) lines.push(`  background-size: ${px(options.sheetW)} ${px(options.sheetH)};`)
  lines.push('}', '')
  frames.forEach((f, i) => {
    lines.push(
      `.${prefix}-${names[i]} {`,
      `  width: ${px(f.w)};`,
      `  height: ${px(f.h)};`,
      `  background-position: ${px(-f.x)} ${px(-f.y)};`,
      '}',
    )
  })
  return `${lines.join('\n')}\n`
}

/** TexturePacker-style JSON hash, which most game engines can read. */
export function spriteJson(frames: readonly SpriteFrame[], image: string, sheetW: number, sheetH: number): string {
  const out: Record<string, unknown> = {}
  for (const f of frames) {
    out[f.name] = {
      frame: { x: f.x, y: f.y, w: f.w, h: f.h },
      rotated: false,
      trimmed: f.w !== f.sourceW || f.h !== f.sourceH,
      spriteSourceSize: { x: f.offsetX, y: f.offsetY, w: f.w, h: f.h },
      sourceSize: { w: f.sourceW, h: f.sourceH },
    }
  }
  return `${JSON.stringify({ frames: out, meta: { app: 'BitKit', image, format: 'RGBA8888', size: { w: sheetW, h: sheetH }, scale: '1' } }, null, 2)}\n`
}

// ---------- Contact sheet ----------

export type ContactOptions = {
  count: number
  columns: number
  /** Thumbnail box, square. */
  thumb: number
  gap: number
  padding: number
  /** Height reserved under each thumbnail for captions; 0 for none. */
  caption: number
  /** Height reserved at the top of each page for a title; 0 for none. */
  header: number
  rowsPerPage: number
}

export type ContactCell = { index: number; x: number; y: number; w: number; h: number; captionY: number }
export type ContactPage = { width: number; height: number; cells: ContactCell[] }

export function layoutContact(options: ContactOptions): ContactPage[] {
  const cols = Math.max(1, Math.round(options.columns))
  const rowsPerPage = Math.max(1, Math.round(options.rowsPerPage))
  const perPage = cols * rowsPerPage
  const width = options.padding * 2 + cols * options.thumb + (cols - 1) * options.gap
  const rowH = options.thumb + options.caption
  const pages: ContactPage[] = []
  for (let start = 0; start < options.count; start += perPage) {
    const n = Math.min(perPage, options.count - start)
    const rows = Math.ceil(n / cols)
    const cells: ContactCell[] = []
    for (let k = 0; k < n; k += 1) {
      const col = k % cols
      const row = Math.floor(k / cols)
      const x = options.padding + col * (options.thumb + options.gap)
      const y = options.padding + options.header + row * (rowH + options.gap)
      cells.push({ index: start + k, x, y, w: options.thumb, h: options.thumb, captionY: y + options.thumb })
    }
    const height = options.padding * 2 + options.header + rows * rowH + (rows - 1) * options.gap
    pages.push({ width, height, cells })
  }
  return pages
}

/** Fits a w×h picture inside a box, centred, without cropping. */
export function fitContain(w: number, h: number, box: Rect): Rect {
  const scale = Math.min(box.w / w, box.h / h)
  const dw = Math.max(1, Math.round(w * scale))
  const dh = Math.max(1, Math.round(h * scale))
  return { x: box.x + Math.round((box.w - dw) / 2), y: box.y + Math.round((box.h - dh) / 2), w: dw, h: dh }
}

// ---------- Grid split ----------

export type GridSpec = { mode: 'count'; rows: number; cols: number } | { mode: 'tile'; tileW: number; tileH: number }
/** `row` and `col` are 1-based. */
export type Tile = Rect & { row: number; col: number }

function edgesFor(total: number, spec: GridSpec, axis: 'x' | 'y'): number[] {
  if (spec.mode === 'count') {
    const n = Math.max(1, Math.min(total, Math.round(axis === 'x' ? spec.cols : spec.rows)))
    return Array.from({ length: n + 1 }, (_, i) => Math.round((i * total) / n))
  }
  const size = Math.max(1, Math.round(axis === 'x' ? spec.tileW : spec.tileH))
  const edges: number[] = []
  for (let v = 0; v < total; v += size) edges.push(v)
  edges.push(total)
  return edges
}

/** Tiles in row-major order. `overlap` extends each tile into its neighbours, clamped to the picture. */
export function gridTiles(width: number, height: number, spec: GridSpec, overlap = 0): Tile[] {
  const xs = edgesFor(width, spec, 'x')
  const ys = edgesFor(height, spec, 'y')
  const pad = Math.max(0, Math.round(overlap))
  const tiles: Tile[] = []
  for (let r = 0; r < ys.length - 1; r += 1) {
    for (let c = 0; c < xs.length - 1; c += 1) {
      const x0 = Math.max(0, xs[c] - pad)
      const y0 = Math.max(0, ys[r] - pad)
      const x1 = Math.min(width, xs[c + 1] + pad)
      const y1 = Math.min(height, ys[r + 1] + pad)
      tiles.push({ row: r + 1, col: c + 1, x: x0, y: y0, w: x1 - x0, h: y1 - y0 })
    }
  }
  return tiles
}

export function tileName(source: string, row: number, col: number, ext = 'png'): string {
  const base = source.replace(/\.[^.]+$/, '') || 'tile'
  return `${base}_r${row}_c${col}.${ext}`
}
