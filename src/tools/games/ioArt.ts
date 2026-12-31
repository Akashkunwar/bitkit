import { useEffect, useRef, useState, type RefObject } from 'react'
import { fillRound, PAL, text } from './engine'

/** Shared drawing and pointer helpers for the io-style arena games and racers. */

export const RIVAL_NAMES = [
  'Mossy',
  'Pixel',
  'Nova',
  'Bramble',
  'Echo',
  'Juniper',
  'Quill',
  'Rook',
  'Sable',
  'Tango',
  'Umber',
  'Vex',
  'Wren',
  'Zephyr',
  'Ember',
  'Fable',
  'Gizmo',
  'Hazel',
  'Indigo',
  'Kestrel',
  'Lumen',
  'Maple',
  'Orbit',
  'Pebble',
]

export const RIVAL_COLORS = [
  PAL.red,
  PAL.orange,
  PAL.yellow,
  PAL.teal,
  PAL.cyan,
  PAL.blue,
  PAL.purple,
  PAL.pink,
  '#f0a35e',
  '#7dd3fc',
]

/** Lightens (positive) or darkens (negative) a #rrggbb colour by `amount` in -1..1. */
export function shade(hex: string, amount: number): string {
  const n = parseInt(hex.slice(1, 7), 16)
  const mix = (c: number) => Math.round(amount >= 0 ? c + (255 - c) * amount : c * (1 + amount))
  const r = mix((n >> 16) & 255)
  const g = mix((n >> 8) & 255)
  const b = mix(n & 255)
  return `rgb(${r},${g},${b})`
}

export function alpha(hex: string, a: number): string {
  const n = parseInt(hex.slice(1, 7), 16)
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`
}

/** Two eyes looking along `angle`, for blobs, snakes and racers. */
export function eyes(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number, size: number, spread = 0.55) {
  const fx = Math.cos(angle)
  const fy = Math.sin(angle)
  for (const side of [-1, 1]) {
    const ex = x + fx * size * 0.35 - fy * size * spread * side
    const ey = y + fy * size * 0.35 + fx * size * spread * side
    ctx.fillStyle = PAL.white
    ctx.beginPath()
    ctx.arc(ex, ey, size * 0.36, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#111'
    ctx.beginPath()
    ctx.arc(ex + fx * size * 0.14, ey + fy * size * 0.14, size * 0.19, 0, Math.PI * 2)
    ctx.fill()
  }
}

/** A front-facing pair of eyes whose pupils glance toward `angle`. */
export function face(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number, size: number) {
  const fx = Math.cos(angle) * size * 0.14
  const fy = Math.sin(angle) * size * 0.14
  for (const side of [-1, 1]) {
    const ex = x + side * size * 0.5
    ctx.fillStyle = PAL.white
    ctx.beginPath()
    ctx.ellipse(ex, y, size * 0.3, size * 0.36, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#111'
    ctx.beginPath()
    ctx.arc(ex + fx, y + fy, size * 0.16, 0, Math.PI * 2)
    ctx.fill()
  }
}

export type BoardRow = { name: string; value: string; you?: boolean; color?: string }

/** A compact top-five leaderboard in a corner of the stage. */
export function leaderboard(
  ctx: CanvasRenderingContext2D,
  rows: BoardRow[],
  right: number,
  top: number,
  options: { title?: string; width?: number; rank?: number } = {},
) {
  const { title = 'Leaderboard', width = 132, rank } = options
  const shown = rows.slice(0, 5)
  const youRow = rank && rank > 5 ? rows[rank - 1] : undefined
  const lines = shown.length + (youRow ? 1 : 0)
  const h = 26 + lines * 16
  const x = right - width
  fillRound(ctx, x, top, width, h, 8, 'rgba(10,12,8,0.62)')
  text(ctx, title, x + 10, top + 13, { size: 10, color: PAL.dim, align: 'left', weight: 700 })
  const line = (row: BoardRow, place: number, y: number) => {
    const color = row.you ? PAL.lime : PAL.ink
    text(ctx, `${place}.`, x + 10, y, { size: 11, color: row.you ? PAL.lime : PAL.dim, align: 'left', weight: 700 })
    if (row.color) {
      ctx.fillStyle = row.color
      ctx.beginPath()
      ctx.arc(x + 31, y, 3.2, 0, Math.PI * 2)
      ctx.fill()
    }
    const name = row.name.length > 10 ? `${row.name.slice(0, 9)}…` : row.name
    text(ctx, name, x + 38, y, { size: 11, color, align: 'left', weight: row.you ? 800 : 600 })
    text(ctx, row.value, x + width - 10, y, { size: 11, color, align: 'right', weight: 700, mono: true })
  }
  shown.forEach((row, index) => line(row, index + 1, top + 31 + index * 16))
  if (youRow && rank) line(youRow, rank, top + 31 + shown.length * 16)
}

export type Aim = {
  /** Logical canvas coordinates of the pointer. */
  x: number
  y: number
  /** The pointer is over the stage (mouse) or touching it (touch). */
  active: boolean
  /** A mouse button or a finger is held. */
  down: boolean
  touch: boolean
}

/**
 * Tracks the pointer over a canvas in logical units. A mouse steers by
 * hovering; a finger steers while it touches. Holding a button or a second
 * finger reports `down`, which games use for boost.
 */
export function useAim(ref: RefObject<HTMLCanvasElement | null>, width: number, height: number): RefObject<Aim> {
  const aim = useRef<Aim>({ x: width / 2, y: height / 2, active: false, down: false, touch: false })
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const fingers = new Set<number>()
    const at = (event: PointerEvent) => {
      const box = el.getBoundingClientRect()
      aim.current.x = ((event.clientX - box.left) / box.width) * width
      aim.current.y = ((event.clientY - box.top) / box.height) * height
    }
    const move = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse' && !fingers.has(event.pointerId)) return
      if (event.pointerType !== 'mouse' && fingers.size > 1 && [...fingers][0] !== event.pointerId) return
      at(event)
      aim.current.active = true
      aim.current.touch = event.pointerType !== 'mouse'
    }
    const down = (event: PointerEvent) => {
      if (event.pointerType === 'mouse') {
        at(event)
        aim.current.active = true
        aim.current.down = true
        return
      }
      event.preventDefault()
      fingers.add(event.pointerId)
      el.setPointerCapture?.(event.pointerId)
      if (fingers.size === 1) at(event)
      aim.current.active = true
      aim.current.touch = true
      aim.current.down = fingers.size > 1
    }
    const up = (event: PointerEvent) => {
      if (event.pointerType === 'mouse') {
        aim.current.down = false
        return
      }
      fingers.delete(event.pointerId)
      aim.current.down = fingers.size > 1
      if (!fingers.size) aim.current.active = false
    }
    const leave = (event: PointerEvent) => {
      if (event.pointerType === 'mouse') {
        aim.current.active = false
        aim.current.down = false
      }
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerdown', down)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', up)
    el.addEventListener('pointerleave', leave)
    return () => {
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerdown', down)
      el.removeEventListener('pointerup', up)
      el.removeEventListener('pointercancel', up)
      el.removeEventListener('pointerleave', leave)
    }
  }, [ref, width, height])
  return aim
}

/** A world-to-screen camera that eases its centre and zoom. */
export class Camera {
  x = 0
  y = 0
  zoom = 1
  constructor(
    public width: number,
    public height: number,
  ) {}

  snap(x: number, y: number, zoom: number) {
    this.x = x
    this.y = y
    this.zoom = zoom
  }

  follow(x: number, y: number, zoom: number, ease = 0.12, zoomEase = 0.04) {
    this.x += (x - this.x) * ease
    this.y += (y - this.y) * ease
    this.zoom += (zoom - this.zoom) * zoomEase
  }

  sx(x: number) {
    return (x - this.x) * this.zoom + this.width / 2
  }

  sy(y: number) {
    return (y - this.y) * this.zoom + this.height / 2
  }

  /** The visible world rectangle, padded by `pad` world units. */
  view(pad = 0) {
    const hw = this.width / 2 / this.zoom + pad
    const hh = this.height / 2 / this.zoom + pad
    return { left: this.x - hw, right: this.x + hw, top: this.y - hh, bottom: this.y + hh }
  }

  /** Applies the camera transform so drawing can use world units. Pair with ctx.restore(). */
  apply(ctx: CanvasRenderingContext2D) {
    ctx.save()
    ctx.translate(this.width / 2, this.height / 2)
    ctx.scale(this.zoom, this.zoom)
    ctx.translate(-this.x, -this.y)
  }
}

/** Ordinal place, as in 1st, 2nd, 3rd. */
export function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd']
  const v = n % 100
  return n + (s[(v - 20) % 10] || s[v] || s[0])
}

/** A small banner in the middle of the stage, such as a countdown or "Ball saved". */
export function banner(ctx: CanvasRenderingContext2D, label: string, x: number, y: number, life = 1, size = 22) {
  ctx.save()
  ctx.globalAlpha = Math.max(0, Math.min(1, life))
  ctx.font = `800 ${size}px 'Inter Variable', Inter, system-ui, sans-serif`
  const w = ctx.measureText(label).width + size * 1.2
  fillRound(ctx, x - w / 2, y - size * 0.9, w, size * 1.8, size * 0.5, 'rgba(10,12,8,0.7)')
  text(ctx, label, x, y + 1, { size, color: PAL.ink, weight: 800 })
  ctx.restore()
}

/** True on phones and tablets, matching the shell's rule for showing the touch pad. */
export function useTouchDevice(): boolean {
  const [touch] = useState(
    () =>
      typeof window !== 'undefined' &&
      ((window.matchMedia?.('(any-pointer: coarse)').matches ?? false) || navigator.maxTouchPoints > 0),
  )
  return touch
}

/**
 * Picks a logical stage size for camera-driven arenas: wide on desktops and
 * landscape screens, tall on portrait phones and tablets, so the arena fills
 * the screen instead of becoming a thin strip.
 */
export function useArenaSize(wide: [number, number], tall: [number, number]): [number, number] {
  const pick = () =>
    typeof window !== 'undefined' && window.innerHeight > window.innerWidth * 1.15 && window.innerWidth < 900
  const [portrait, setPortrait] = useState(pick)
  useEffect(() => {
    const sync = () => setPortrait(pick())
    window.addEventListener('resize', sync)
    window.addEventListener('orientationchange', sync)
    return () => {
      window.removeEventListener('resize', sync)
      window.removeEventListener('orientationchange', sync)
    }
  }, [])
  return portrait ? tall : wide
}
