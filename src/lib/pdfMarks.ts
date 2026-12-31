/**
 * Moving, resizing and measuring marks in the PDF editor.
 *
 * Everything is in points on the page as it is shown, from its top left corner.
 */
import type { Annotation, Point } from './pdfEdit'

export type Box = { x: number; y: number; w: number; h: number }
export type Corner = 'nw' | 'ne' | 'sw' | 'se'

/** The sign of a comment is always this large. */
export const NOTE_SIZE = 20

/** The filled tip of an arrow, and where its line should stop so it does not poke through. */
export function arrowHead(from: Point, to: Point, width: number): { points: [Point, Point, Point]; neck: Point } {
  const length = Math.hypot(to.x - from.x, to.y - from.y) || 1
  const [dx, dy] = [(to.x - from.x) / length, (to.y - from.y) / length]
  const size = Math.min(6 + width * 3, Math.max(length, 1))
  const half = size * 0.45
  const base = { x: to.x - dx * size, y: to.y - dy * size }
  return {
    points: [to, { x: base.x - dy * half, y: base.y + dx * half }, { x: base.x + dy * half, y: base.y - dx * half }],
    neck: { x: to.x - dx * size * 0.8, y: to.y - dy * size * 0.8 },
  }
}

export function boxAround(points: Point[]): Box {
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity]
  for (const { x, y } of points) {
    left = Math.min(left, x)
    top = Math.min(top, y)
    right = Math.max(right, x)
    bottom = Math.max(bottom, y)
  }
  return { x: left, y: top, w: right - left, h: bottom - top }
}

/** The area a mark covers. Null for text, whose width only the screen knows. */
export function boxOf(ann: Annotation): Box | null {
  if (ann.kind === 'text') return null
  if (ann.kind === 'pen') return boxAround(ann.points)
  if (ann.kind === 'line') return boxAround(ann.lines.flat())
  if (ann.kind === 'note') return { x: ann.x, y: ann.y, w: NOTE_SIZE, h: NOTE_SIZE }
  if (ann.kind !== 'image' || !ann.turn) return { x: ann.x, y: ann.y, w: ann.w, h: ann.h }
  if (ann.turn === 180) return { x: ann.x - ann.w, y: ann.y - ann.h, w: ann.w, h: ann.h }
  if (ann.turn === 90) return { x: ann.x - ann.h, y: ann.y, w: ann.h, h: ann.w }
  return { x: ann.x, y: ann.y - ann.w, w: ann.h, h: ann.w }
}

/** Boxes may take any shape. Anything drawn keeps its own, or a signature would look squashed. */
export function keepsShape(ann: Annotation): boolean {
  return ann.kind === 'image' || ann.kind === 'text' || ann.kind === 'pen' || ann.kind === 'line'
}

/** A single straight line is changed by its two ends, not by a box around it. */
export function endsOf(ann: Annotation): [Point, Point] | null {
  return ann.kind === 'line' && ann.lines.length === 1 ? ann.lines[0] : null
}

function mapPoints(ann: Annotation, change: (p: Point) => Point): Annotation {
  if (ann.kind === 'pen') return { ...ann, points: ann.points.map(change) }
  if (ann.kind === 'line') return { ...ann, lines: ann.lines.map(([from, to]) => [change(from), change(to)]) }
  return { ...ann, ...change(ann) }
}

export function moveMark(ann: Annotation, dx: number, dy: number): Annotation {
  return mapPoints(ann, (p) => ({ x: p.x + dx, y: p.y + dy }))
}

/** How far a mark may go so that at least a corner of it stays on the page to be picked up again. */
export function limitMove(box: Box, dx: number, dy: number, page: { w: number; h: number }): Point {
  const keepX = Math.min(12, box.w / 2)
  const keepY = Math.min(12, box.h / 2)
  const between = (value: number, low: number, high: number) =>
    Math.min(Math.max(value, Math.min(low, 0)), Math.max(high, 0))
  return {
    x: between(dx, keepX - box.x - box.w, page.w - keepX - box.x),
    y: between(dy, keepY - box.y - box.h, page.h - keepY - box.y),
  }
}

const SMALLEST_TEXT = 4
const LARGEST_TEXT = 300

function scaleMark(ann: Annotation, about: Point, wanted: number): Annotation {
  let k = wanted
  if (ann.kind === 'text') k = Math.min(Math.max(k, SMALLEST_TEXT / ann.size), LARGEST_TEXT / ann.size)
  const moved = mapPoints(ann, (p) => ({ x: about.x + (p.x - about.x) * k, y: about.y + (p.y - about.y) * k }))
  if (moved.kind === 'text') return { ...moved, size: Math.round(moved.size * k * 10) / 10 }
  if (moved.kind === 'image') return { ...moved, w: moved.w * k, h: moved.h * k }
  return moved
}

/** The mark after one corner of the box around it is dragged to `to`. The opposite corner stays where it is. */
export function resizeMark(ann: Annotation, box: Box, corner: Corner, to: Point): Annotation {
  const fixed = {
    x: corner.endsWith('w') ? box.x + box.w : box.x,
    y: corner.startsWith('n') ? box.y + box.h : box.y,
  }
  if (!keepsShape(ann)) {
    const x = Math.min(fixed.x, to.x)
    const y = Math.min(fixed.y, to.y)
    return {
      ...ann,
      x,
      y,
      w: Math.max(3, Math.abs(to.x - fixed.x)),
      h: Math.max(3, Math.abs(to.y - fixed.y)),
    } as Annotation
  }
  const [w, h] = [Math.max(box.w, 0.1), Math.max(box.h, 0.1)]
  const [wide, tall] = [
    corner.endsWith('w') ? fixed.x - to.x : to.x - fixed.x,
    corner.startsWith('n') ? fixed.y - to.y : to.y - fixed.y,
  ]
  // How far the pointer went along the diagonal, so the corner follows it from any side.
  const k = (wide * w + tall * h) / (w * w + h * h)
  return scaleMark(ann, fixed, Math.max(k, 6 / Math.max(w, h)))
}

/** The line with one of its ends somewhere else. */
export function moveEnd(ann: Annotation, end: 0 | 1, to: Point): Annotation {
  const ends = endsOf(ann)
  if (ann.kind !== 'line' || !ends) return ann
  return { ...ann, lines: [end ? [ends[0], to] : [to, ends[1]]] }
}

/** A line drawn with Shift held lies flat, upright, or halfway between. */
export function straighten(from: Point, to: Point): Point {
  const length = Math.hypot(to.x - from.x, to.y - from.y)
  const angle = (Math.round(Math.atan2(to.y - from.y, to.x - from.x) / (Math.PI / 4)) * Math.PI) / 4
  return { x: from.x + Math.cos(angle) * length, y: from.y + Math.sin(angle) * length }
}

/** Whether one box hides the other, give or take half a point. */
export function covers(outer: Box, inner: Box): boolean {
  const slack = 0.5
  return (
    outer.x <= inner.x + slack &&
    outer.y <= inner.y + slack &&
    outer.x + outer.w >= inner.x + inner.w - slack &&
    outer.y + outer.h >= inner.y + inner.h - slack
  )
}
