import { useCallback, useLayoutEffect, useRef } from 'react'

/**
 * One arcade palette for every game: warm near-black stage, paper ink, and
 * the BitKit lime as the player colour. The stage stays dark in every theme
 * so the games look the same in Light, Paper, and Contrast.
 */
export const PAL = {
  bg: '#12140e',
  bg2: '#1a1d15',
  bg3: '#232719',
  grid: '#262a1f',
  line: '#333828',
  ink: '#f4f1e4',
  dim: '#9a9c8a',
  faint: '#5d604f',
  lime: '#c9f150',
  limeDeep: '#8fb52a',
  red: '#ff6b5b',
  orange: '#ff9f43',
  yellow: '#ffd54a',
  green: '#4ade80',
  teal: '#2dd4bf',
  cyan: '#67e8f9',
  blue: '#60a5fa',
  purple: '#b794f6',
  pink: '#f472b6',
  white: '#ffffff',
} as const

/** Most backing pixels a stage may use, about a 4K frame, to keep big screens fast. */
const MAX_BACKING = 8_300_000

/**
 * Sizes a canvas to `width` x `height` logical pixels. The backing store
 * follows the size the canvas is shown at times the screen's pixel ratio, so
 * a stage scaled up to fill a tablet or a fullscreen window stays sharp and
 * one scaled down on a phone does not waste pixels. `get` returns a context
 * already scaled to logical units, so game code never sees the difference.
 */
export function useCanvas(width: number, height: number) {
  const ref = useRef<HTMLCanvasElement>(null)
  const ctxRef = useRef<CanvasRenderingContext2D | null>(null)
  const ratio = useRef(1)
  useLayoutEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    let sized = false
    const fit = () => {
      const dpr = Math.min(3, Math.max(1, window.devicePixelRatio || 1))
      const shown = canvas.clientWidth || width
      const cap = Math.sqrt(MAX_BACKING / (width * height))
      const scale = Math.min(cap, Math.max(0.5, (shown / width) * dpr))
      const backW = Math.round(width * scale)
      const backH = Math.round(height * scale)
      if (sized && canvas.width === backW && canvas.height === backH) return
      // Resizing clears the bitmap; carry the last frame over so a paused or
      // turn-based game is not left blank until it next draws.
      let previous: HTMLCanvasElement | null = null
      if (sized && canvas.width && canvas.height) {
        previous = document.createElement('canvas')
        previous.width = canvas.width
        previous.height = canvas.height
        previous.getContext('2d')?.drawImage(canvas, 0, 0)
      }
      canvas.width = backW
      canvas.height = backH
      ratio.current = scale
      sized = true
      const ctx = canvas.getContext('2d')
      ctxRef.current = ctx
      if (ctx && previous) ctx.drawImage(previous, 0, 0, backW, backH)
    }
    fit()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(fit)
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [width, height])
  const get = useCallback(() => {
    const ctx = ctxRef.current ?? ref.current?.getContext('2d') ?? null
    if (!ctx) return null
    ctxRef.current = ctx
    ctx.setTransform(ratio.current, 0, 0, ratio.current, 0, 0)
    return ctx
  }, [])
  return { ref, get }
}

/** Converts a pointer event to logical canvas coordinates. */
export function pointerAt(
  event: { clientX: number; clientY: number },
  canvas: HTMLCanvasElement,
  width: number,
  height: number,
) {
  const box = canvas.getBoundingClientRect()
  return {
    x: ((event.clientX - box.left) / box.width) * width,
    y: ((event.clientY - box.top) / box.height) * height,
  }
}

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2))
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.arcTo(x + w, y, x + w, y + h, radius)
  ctx.arcTo(x + w, y + h, x, y + h, radius)
  ctx.arcTo(x, y + h, x, y, radius)
  ctx.arcTo(x, y, x + w, y, radius)
  ctx.closePath()
}

export function fillRound(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  color: string,
) {
  ctx.fillStyle = color
  roundRect(ctx, x, y, w, h, r)
  ctx.fill()
}

export function circle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.arc(x, y, Math.max(0, r), 0, Math.PI * 2)
  ctx.fill()
}

export function text(
  ctx: CanvasRenderingContext2D,
  value: string,
  x: number,
  y: number,
  options: {
    size?: number
    color?: string
    align?: CanvasTextAlign
    weight?: number
    base?: CanvasTextBaseline
    mono?: boolean
  } = {},
) {
  const { size = 14, color = PAL.ink, align = 'center', weight = 700, base = 'middle', mono = false } = options
  ctx.font = `${weight} ${size}px ${mono ? 'ui-monospace, SFMono-Regular, Menlo, monospace' : "'Inter Variable', Inter, system-ui, sans-serif"}`
  ctx.textAlign = align
  ctx.textBaseline = base
  ctx.fillStyle = color
  ctx.fillText(value, x, y)
}

/** Clears to the stage colour, with an optional faint grid. */
export function clear(ctx: CanvasRenderingContext2D, width: number, height: number, grid = 0, color: string = PAL.bg) {
  ctx.fillStyle = color
  ctx.fillRect(0, 0, width, height)
  if (!grid) return
  ctx.strokeStyle = 'rgba(255,255,255,0.035)'
  ctx.lineWidth = 1
  ctx.beginPath()
  for (let x = grid; x < width; x += grid) {
    ctx.moveTo(x + 0.5, 0)
    ctx.lineTo(x + 0.5, height)
  }
  for (let y = grid; y < height; y += grid) {
    ctx.moveTo(0, y + 0.5)
    ctx.lineTo(width, y + 0.5)
  }
  ctx.stroke()
}

/** A static starfield, seeded so it does not shimmer between frames. */
export function stars(ctx: CanvasRenderingContext2D, width: number, height: number, count = 60, offset = 0) {
  let seed = 1337
  const rand = () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  for (let i = 0; i < count; i += 1) {
    const x = rand() * width
    const y = (rand() * height + offset * (0.3 + rand() * 0.7)) % height
    const s = rand() < 0.15 ? 2 : 1
    ctx.fillStyle = `rgba(244,241,228,${0.2 + rand() * 0.5})`
    ctx.fillRect(x, y, s, s)
  }
}

type Particle = {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  max: number
  size: number
  color: string
  gravity: number
}

/** Sparks for hits, pickups, and explosions. Step once per update. Left out when less motion is asked for. */
export class Particles {
  list: Particle[] = []

  burst(
    x: number,
    y: number,
    options: {
      color?: string | string[]
      count?: number
      speed?: number
      life?: number
      size?: number
      gravity?: number
    } = {},
  ) {
    if (prefersReducedMotion()) return
    const { color = PAL.lime, count = 14, speed = 3, life = 32, size = 3, gravity = 0.06 } = options
    const colors = Array.isArray(color) ? color : [color]
    for (let i = 0; i < count; i += 1) {
      const angle = Math.random() * Math.PI * 2
      const v = speed * (0.35 + Math.random() * 0.75)
      const max = life * (0.6 + Math.random() * 0.6)
      this.list.push({
        x,
        y,
        vx: Math.cos(angle) * v,
        vy: Math.sin(angle) * v,
        life: max,
        max,
        size: size * (0.6 + Math.random() * 0.8),
        color: colors[i % colors.length],
        gravity,
      })
    }
    if (this.list.length > 600) this.list.splice(0, this.list.length - 600)
  }

  step() {
    for (const p of this.list) {
      p.x += p.vx
      p.y += p.vy
      p.vx *= 0.97
      p.vy = p.vy * 0.97 + p.gravity
      p.life -= 1
    }
    this.list = this.list.filter((p) => p.life > 0)
  }

  draw(ctx: CanvasRenderingContext2D) {
    for (const p of this.list) {
      ctx.globalAlpha = Math.max(0, p.life / p.max)
      ctx.fillStyle = p.color
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size)
    }
    ctx.globalAlpha = 1
  }

  clear() {
    this.list = []
  }
}

type Popup = { x: number; y: number; text: string; life: number; color: string; size: number }

/** Floating "+100" labels that rise and fade. With less motion they stay where they are and go sooner. */
export class Popups {
  list: Popup[] = []

  add(x: number, y: number, label: string, color: string = PAL.ink, size = 14) {
    this.list.push({ x, y, text: label, life: prefersReducedMotion() ? 34 : 48, color, size })
  }

  step() {
    const rise = prefersReducedMotion() ? 0 : 0.7
    for (const p of this.list) {
      p.y -= rise
      p.life -= 1
    }
    this.list = this.list.filter((p) => p.life > 0)
  }

  draw(ctx: CanvasRenderingContext2D) {
    for (const p of this.list) {
      ctx.globalAlpha = Math.min(1, p.life / 20)
      text(ctx, p.text, p.x, p.y, { size: p.size, color: p.color, weight: 800 })
    }
    ctx.globalAlpha = 1
  }

  clear() {
    this.list = []
  }
}

/** Screen shake that decays on its own. Wrap drawing in apply/restore. */
export class Shake {
  power = 0

  add(amount: number) {
    if (prefersReducedMotion()) return
    this.power = Math.min(14, this.power + amount)
  }

  step() {
    this.power *= 0.86
    if (this.power < 0.2) this.power = 0
  }

  apply(ctx: CanvasRenderingContext2D) {
    ctx.save()
    if (this.power) ctx.translate((Math.random() - 0.5) * this.power, (Math.random() - 0.5) * this.power)
  }

  restore(ctx: CanvasRenderingContext2D) {
    ctx.restore()
  }
}

/** Fewest updates between two flashes: three in a second can bring on a seizure, so this allows far fewer. */
const FLASH_GAP = 50

/**
 * A tint over the whole stage, for a hit or a crash. It never shows when less
 * motion is asked for, and it cannot repeat quickly however often it is added.
 */
export class StageFlash {
  private life = 0
  private length = 1
  private wait = 0

  add(frames: number) {
    if (this.wait > 0 || prefersReducedMotion()) return
    this.life = frames
    this.length = frames
    this.wait = Math.max(FLASH_GAP, frames)
  }

  step() {
    if (this.life > 0) this.life -= 1
    if (this.wait > 0) this.wait -= 1
  }

  /** How much of it is left, 1 to 0, for a tint of another shape. */
  get left() {
    return this.life > 0 ? this.life / this.length : 0
  }

  /** `rgb` is "255,107,91"; `peak` is how solid the tint starts, 0 to 1. */
  draw(ctx: CanvasRenderingContext2D, width: number, height: number, rgb: string, peak: number) {
    if (this.life <= 0) return
    ctx.fillStyle = `rgba(${rgb},${(this.life / this.length) * peak})`
    ctx.fillRect(0, 0, width, height)
  }

  clear() {
    this.life = 0
    this.wait = 0
  }
}

let calm: MediaQueryList | null | undefined

/** Respects both the OS setting and BitKit's own reduced-motion override. */
export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return false
  if (document.documentElement.dataset.motion === 'off') return true
  // Asked several times a frame, so the query is made once and only read after that.
  if (calm === undefined) calm = window.matchMedia?.('(prefers-reduced-motion: reduce)') ?? null
  return calm?.matches ?? false
}
