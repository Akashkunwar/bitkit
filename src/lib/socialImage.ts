/**
 * Layout maths for the Social image maker: where each template puts the text
 * block and the picture, and how big the heading can be before it stops
 * fitting. Measuring is passed in, so tests use a fake ruler and the tool uses
 * canvas `measureText`.
 */

import { wrapByMeasure } from './paper'

export type TemplateId = 'center' | 'left' | 'split' | 'bar' | 'quote'

export const TEMPLATES: { id: TemplateId; label: string }[] = [
  { id: 'center', label: 'Centred' },
  { id: 'left', label: 'Left' },
  { id: 'split', label: 'Split' },
  { id: 'bar', label: 'Bottom bar' },
  { id: 'quote', label: 'Quote' },
]

export type Box = { x: number; y: number; w: number; h: number }
export type Align = 'left' | 'center' | 'right'

export type TemplateLayout = {
  /** Where the heading, subheading and label stack. */
  text: Box
  /** Vertical placement of the stack inside `text`. */
  valign: 'top' | 'middle' | 'bottom'
  /** Default alignment; the user can override it. */
  align: Align
  /** Picture panel for the split template. */
  picture?: Box
  /** Solid band behind the text for the bottom-bar template. */
  band?: Box
  /** Where a large quote mark goes, for the quote template. */
  quoteMark?: { x: number; y: number; size: number }
}

/**
 * `margin` is a fraction of the shorter side. A wide canvas splits left and
 * right; a tall one splits top and bottom.
 */
export function layoutTemplate(template: TemplateId, width: number, height: number, margin = 0.08): TemplateLayout {
  const m = Math.round(Math.min(width, height) * margin)
  const full: Box = { x: m, y: m, w: width - m * 2, h: height - m * 2 }
  switch (template) {
    case 'left':
      return { text: { ...full, w: Math.round(full.w * 0.78) }, valign: 'middle', align: 'left' }
    case 'split': {
      if (width >= height) {
        const half = Math.round(width / 2)
        return {
          picture: { x: half, y: 0, w: width - half, h: height },
          text: { x: m, y: m, w: half - m * 2, h: height - m * 2 },
          valign: 'middle',
          align: 'left',
        }
      }
      const half = Math.round(height / 2)
      return {
        picture: { x: 0, y: 0, w: width, h: half },
        text: { x: m, y: half + m, w: width - m * 2, h: height - half - m * 2 },
        valign: 'middle',
        align: 'left',
      }
    }
    case 'bar': {
      const bandH = Math.round(height * (width >= height ? 0.36 : 0.3))
      const inner = Math.round(m * 0.7)
      return {
        band: { x: 0, y: height - bandH, w: width, h: bandH },
        text: { x: m, y: height - bandH + inner, w: width - m * 2, h: bandH - inner * 2 },
        valign: 'middle',
        align: 'left',
      }
    }
    case 'quote': {
      const size = Math.round(Math.min(width, height) * 0.28)
      return {
        quoteMark: { x: m, y: m, size },
        text: { x: m, y: m + Math.round(size * 0.55), w: full.w, h: full.h - Math.round(size * 0.55) },
        valign: 'middle',
        align: 'left',
      }
    }
    default:
      return { text: full, valign: 'middle', align: 'center' }
  }
}

/** Measures `text` at font size `size`, in the same units as the box. */
export type MeasureAt = (text: string, size: number) => number

export type FittedText = { size: number; lines: string[]; height: number }

/**
 * The largest whole font size from `max` down to `min` at which `text`
 * wraps inside `maxWidth` and its lines fit in `maxHeight`. Below `min` the
 * text is still returned at `min`, wrapped, so the caller can show it
 * overflowing rather than silently dropping words.
 */
export function fitText(
  text: string,
  maxWidth: number,
  maxHeight: number,
  measureAt: MeasureAt,
  options: { max: number; min: number; lineHeight: number },
): FittedText {
  const wrapAt = (size: number) => {
    const lines = wrapByMeasure(text, maxWidth, (s) => measureAt(s, size))
    // A single word wider than the box still counts as not fitting.
    const tooWide = lines.some((line) => measureAt(line, size) > maxWidth + 0.5)
    return { lines, height: lines.length * size * options.lineHeight, tooWide }
  }
  if (!text.trim()) return { size: options.max, lines: [], height: 0 }
  let lo = Math.max(1, Math.floor(options.min))
  let hi = Math.max(lo, Math.floor(options.max))
  const ok = (size: number) => {
    const r = wrapAt(size)
    return !r.tooWide && r.height <= maxHeight
  }
  if (!ok(lo)) {
    const r = wrapAt(lo)
    return { size: lo, lines: r.lines, height: r.height }
  }
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2)
    if (ok(mid)) lo = mid
    else hi = mid - 1
  }
  const r = wrapAt(lo)
  return { size: lo, lines: r.lines, height: r.height }
}

/** X position of a line drawn with `align` inside a box. */
export function lineX(box: Box, align: Align): number {
  if (align === 'center') return box.x + box.w / 2
  if (align === 'right') return box.x + box.w
  return box.x
}

/** Corner placement for a logo of `size` with `margin` from the edges. */
export function cornerBox(
  corner: 'tl' | 'tr' | 'bl' | 'br',
  width: number,
  height: number,
  logoW: number,
  logoH: number,
  margin: number,
): Box {
  const x = corner === 'tl' || corner === 'bl' ? margin : width - margin - logoW
  const y = corner === 'tl' || corner === 'tr' ? margin : height - margin - logoH
  return { x, y, w: logoW, h: logoH }
}
