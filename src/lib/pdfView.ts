/**
 * The maths behind the PDF viewer: zoom to fit, capping canvas size, mapping
 * PDF coordinates onto a rotated, scaled page view, and finding search
 * matches in a page's text items so they can be highlighted.
 *
 * Pure, so it is tested without pdf.js or a canvas.
 */

export type ZoomMode = 'fit-width' | 'fit-page' | number

/** Scale for a page of `pageW × pageH` points (already rotated for the view) in a box of CSS pixels. */
export function fitScale(mode: ZoomMode, boxW: number, boxH: number, pageW: number, pageH: number): number {
  if (typeof mode === 'number') return mode / 100
  const byWidth = Math.max(0.05, boxW / pageW)
  if (mode === 'fit-width') return byWidth
  return Math.max(0.05, Math.min(byWidth, boxH / pageH))
}

export const ZOOM_STEPS = [50, 67, 75, 90, 100, 110, 125, 150, 175, 200, 250, 300, 400]

/** The next preset zoom above or below the current one, clamped to 50–400%. */
export function stepZoom(currentPercent: number, direction: 1 | -1): number {
  if (direction > 0) return ZOOM_STEPS.find((z) => z > currentPercent + 0.5) ?? 400
  return [...ZOOM_STEPS].reverse().find((z) => z < currentPercent - 0.5) ?? 50
}

/**
 * Device pixels per CSS pixel for a page canvas. Normally the screen's DPR,
 * but lowered when the canvas would pass a pixel budget, because a 400% zoom
 * on a 3× phone screen would otherwise ask for a canvas the browser refuses.
 */
export function renderRatio(cssW: number, cssH: number, dpr: number, maxPixels = 16_000_000): number {
  const area = cssW * cssH * dpr * dpr
  if (area <= maxPixels) return dpr
  return Math.max(0.25, Math.sqrt(maxPixels / (cssW * cssH)))
}

/** Size of a page as viewed, for a rotation in degrees. */
export function viewSize(width: number, height: number, rotation: number): { width: number; height: number } {
  const r = ((rotation % 360) + 360) % 360
  return r === 90 || r === 270 ? { width: height, height: width } : { width, height }
}

/**
 * A point in PDF user space to CSS pixels on a page view, matching pdf.js's
 * PageViewport for the same `view` box ([x0, y0, x1, y1]), rotation, and scale.
 */
export function pdfToView(
  x: number,
  y: number,
  view: [number, number, number, number],
  rotation: number,
  scale: number,
): { x: number; y: number } {
  const [x0, y0, x1, y1] = view
  switch (((rotation % 360) + 360) % 360) {
    case 90:
      return { x: (y - y0) * scale, y: (x - x0) * scale }
    case 180:
      return { x: (x1 - x) * scale, y: (y - y0) * scale }
    case 270:
      return { x: (y1 - y) * scale, y: (x1 - x) * scale }
    default:
      return { x: (x - x0) * scale, y: (y1 - y) * scale }
  }
}

export type Box = { left: number; top: number; width: number; height: number }

/** A PDF-space rectangle as a CSS box on the view. */
export function rectToView(
  rect: { x: number; y: number; width: number; height: number },
  view: [number, number, number, number],
  rotation: number,
  scale: number,
): Box {
  const a = pdfToView(rect.x, rect.y, view, rotation, scale)
  const b = pdfToView(rect.x + rect.width, rect.y + rect.height, view, rotation, scale)
  return {
    left: Math.min(a.x, b.x),
    top: Math.min(a.y, b.y),
    width: Math.abs(a.x - b.x),
    height: Math.abs(a.y - b.y),
  }
}

// ---------------------------------------------------------------- search

export type TextItem = { str: string; transform: number[]; width: number; height?: number; hasEOL?: boolean }

export type SearchIndex = {
  /** Page text, lower-cased, items joined with a space where a line ends. */
  text: string
  /** For each character of `text`, the item it came from, or -1 for an added space. */
  itemOf: Int32Array
  /** For each character, its offset inside that item. */
  offsetOf: Int32Array
}

export function buildSearchIndex(items: TextItem[]): SearchIndex {
  let text = ''
  const itemOf: number[] = []
  const offsetOf: number[] = []
  items.forEach((item, i) => {
    const lower = item.str.toLowerCase()
    // Lower-casing can change length for a few scripts; keep the mapping honest.
    const chars = lower.length === item.str.length ? lower : item.str
    for (let c = 0; c < chars.length; c += 1) {
      text += chars[c]
      itemOf.push(i)
      offsetOf.push(c)
    }
    if (item.hasEOL && !/\s$/.test(chars)) {
      text += ' '
      itemOf.push(-1)
      offsetOf.push(-1)
    }
  })
  return { text, itemOf: Int32Array.from(itemOf), offsetOf: Int32Array.from(offsetOf) }
}

/** Start and end (exclusive) of every case-insensitive, non-overlapping match. */
export function findMatches(index: SearchIndex, query: string): { start: number; end: number }[] {
  const needle = query.toLowerCase()
  if (!needle.trim()) return []
  const out: { start: number; end: number }[] = []
  let from = 0
  for (;;) {
    const at = index.text.indexOf(needle, from)
    if (at < 0) break
    out.push({ start: at, end: at + needle.length })
    from = at + needle.length
  }
  return out
}

/**
 * The PDF-space rectangles covering one match, one per text item it touches.
 * Character positions inside an item are estimated in proportion to its
 * width, which is exact for monospaced text and close for everything else.
 */
export function matchRects(
  items: TextItem[],
  index: SearchIndex,
  match: { start: number; end: number },
): { x: number; y: number; width: number; height: number }[] {
  const spans = new Map<number, { from: number; to: number }>()
  for (let c = match.start; c < match.end; c += 1) {
    const item = index.itemOf[c]
    if (item < 0) continue
    const offset = index.offsetOf[c]
    const span = spans.get(item)
    if (span) span.to = offset + 1
    else spans.set(item, { from: offset, to: offset + 1 })
  }
  const rects: { x: number; y: number; width: number; height: number }[] = []
  for (const [i, span] of spans) {
    const item = items[i]
    const len = item.str.length || 1
    const [a, b, c, d, e, f] = item.transform
    const size = Math.hypot(c, d) || Math.hypot(a, b) || item.height || 10
    const x = e + (item.width * span.from) / len
    const width = (item.width * (span.to - span.from)) / len
    // The baseline is at f; most glyphs sit between 0.25 below it and 0.95 above.
    rects.push({ x, y: f - size * 0.25, width: Math.max(width, 1), height: size * 1.2 })
  }
  return rects
}
