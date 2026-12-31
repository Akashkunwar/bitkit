import { PAL } from './engine'

/** Shared drawing helpers for the action games (Hurdles, Stack, Catch, Lander, Mole, Sky Bounce, Light Trails, Road Hopper). */

export const clamp = (value: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, value))
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t

function hex(color: string): [number, number, number] {
  const value = color.replace('#', '')
  const full = value.length === 3 ? [...value].map((c) => c + c).join('') : value
  const n = parseInt(full, 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

/** Blends two #rrggbb colours. */
export function mix(a: string, b: string, t: number): string {
  const [r1, g1, b1] = hex(a)
  const [r2, g2, b2] = hex(b)
  const k = clamp(t, 0, 1)
  return `rgb(${Math.round(lerp(r1, r2, k))},${Math.round(lerp(g1, g2, k))},${Math.round(lerp(b1, b2, k))})`
}

/** A cartoon eye: white, a pupil that looks along (lx, ly), and a glint. */
export function eye(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, lx = 0, ly = 0, blink = false) {
  if (blink) {
    ctx.strokeStyle = PAL.bg
    ctx.lineWidth = Math.max(1.2, r * 0.35)
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(x - r * 0.8, y)
    ctx.lineTo(x + r * 0.8, y)
    ctx.stroke()
    return
  }
  ctx.fillStyle = PAL.white
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = PAL.bg
  ctx.beginPath()
  ctx.arc(x + lx * r * 0.4, y + ly * r * 0.4, r * 0.55, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = PAL.white
  ctx.fillRect(x + lx * r * 0.4 - r * 0.25, y + ly * r * 0.4 - r * 0.35, Math.max(1, r * 0.3), Math.max(1, r * 0.3))
}

/** A vertical gradient fill of the whole rectangle. */
export function vgrad(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  top: string,
  bottom: string,
) {
  const g = ctx.createLinearGradient(0, y, 0, y + h)
  g.addColorStop(0, top)
  g.addColorStop(1, bottom)
  ctx.fillStyle = g
  ctx.fillRect(x, y, w, h)
}

/** A thick rounded line, for limbs and capsules. */
export function limb(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  width: number,
  color: string,
) {
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(x1, y1)
  ctx.lineTo(x2, y2)
  ctx.stroke()
}

/** A heart for lives counters. */
export function heart(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, color: string) {
  const s = size / 2
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(x, y + s * 0.9)
  ctx.bezierCurveTo(x - s * 1.6, y - s * 0.2, x - s * 0.6, y - s * 1.3, x, y - s * 0.45)
  ctx.bezierCurveTo(x + s * 0.6, y - s * 1.3, x + s * 1.6, y - s * 0.2, x, y + s * 0.9)
  ctx.fill()
}
