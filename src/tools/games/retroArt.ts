import { useCallback, useRef, useState } from 'react'
import { DIRECTION_KEYS, PAL, text } from './engine'

/**
 * Shared drawing helpers for the retro group (platformer, run-and-gun,
 * climber, brawler, boxing, shooter, tanks). Worlds are drawn in small
 * logical units and scaled up by ZOOM so pixel sprites stay crisp.
 */

export const ZOOM = 2

export type Sprite = readonly string[]
export type Palette = Readonly<Record<string, string>>

const baked = new WeakMap<Sprite, WeakMap<Palette, HTMLCanvasElement>>()
const whites = new WeakMap<Palette, Palette>()

function bake(rows: Sprite, pal: Palette): HTMLCanvasElement {
  const width = Math.max(1, ...rows.map((row) => row.length))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = Math.max(1, rows.length)
  const g = canvas.getContext('2d')
  if (!g) return canvas
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x += 1) {
      const color = pal[row[x]]
      if (!color) continue
      g.fillStyle = color
      g.fillRect(x, y, 1, 1)
    }
  })
  return canvas
}

/** The same palette with every colour turned white, for hit flashes. */
export function whiteOf(pal: Palette): Palette {
  let found = whites.get(pal)
  if (!found) {
    found = Object.fromEntries(Object.keys(pal).map((key) => [key, '#ffffff']))
    whites.set(pal, found)
  }
  return found
}

/**
 * Draws a pixel sprite given as rows of palette characters. Unknown
 * characters (such as '.') are transparent. The sprite is rendered once per
 * palette and cached, so drawing is a single drawImage.
 */
export function drawSprite(
  ctx: CanvasRenderingContext2D,
  rows: Sprite,
  pal: Palette,
  x: number,
  y: number,
  options: { flip?: boolean; scale?: number; alpha?: number; flash?: boolean } = {},
) {
  const palette = options.flash ? whiteOf(pal) : pal
  let byPal = baked.get(rows)
  if (!byPal) {
    byPal = new WeakMap()
    baked.set(rows, byPal)
  }
  let image = byPal.get(palette)
  if (!image) {
    image = bake(rows, palette)
    byPal.set(palette, image)
  }
  const scale = options.scale ?? 1
  const w = image.width * scale
  const h = image.height * scale
  const px = Math.round(x * 2) / 2
  const py = Math.round(y * 2) / 2
  ctx.save()
  ctx.imageSmoothingEnabled = false
  if (options.alpha !== undefined) ctx.globalAlpha = options.alpha
  if (options.flip) {
    ctx.translate(px + w, py)
    ctx.scale(-1, 1)
    ctx.drawImage(image, 0, 0, w, h)
  } else ctx.drawImage(image, px, py, w, h)
  ctx.restore()
}

/** Pads a sprite's rows to one width so frames line up. */
export function sheet(...rows: string[]): Sprite {
  const width = Math.max(...rows.map((row) => row.length))
  return rows.map((row) => row.padEnd(width, '.'))
}

/** HUD values in React state, updated only when one of them changes. */
export function useHud<T extends Record<string, string | number | boolean>>(initial: T) {
  const [hud, setHud] = useState<T>(initial)
  const last = useRef<T>(initial)
  const push = useCallback((next: T) => {
    const prev = last.current
    for (const key of Object.keys(next)) {
      if (prev[key] !== next[key]) {
        last.current = next
        setHud(next)
        return
      }
    }
  }, [])
  return [hud, push] as const
}

/** Arrows and WASD steer; extra named buttons map to their own keys. */
export function keyMap(buttons: Record<string, string[]>): Record<string, string> {
  const map: Record<string, string> = { ...DIRECTION_KEYS }
  for (const [name, keys] of Object.entries(buttons)) for (const key of keys) map[key] = name
  return map
}

/** Cheap deterministic noise for scenery. */
export function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return s - Math.floor(s)
}

/** A soft ground shadow. */
export function shadow(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry = rx * 0.3, alpha = 0.35) {
  ctx.fillStyle = `rgba(0,0,0,${alpha})`
  ctx.beginPath()
  ctx.ellipse(x, y, Math.max(0.5, rx), Math.max(0.5, ry), 0, 0, Math.PI * 2)
  ctx.fill()
}

/** A rounded meter with a dark track. */
export function meter(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  frac: number,
  color: string,
  track = 'rgba(0,0,0,0.55)',
) {
  ctx.fillStyle = track
  ctx.fillRect(x - 1, y - 1, w + 2, h + 2)
  ctx.fillStyle = 'rgba(255,255,255,0.08)'
  ctx.fillRect(x, y, w, h)
  ctx.fillStyle = color
  ctx.fillRect(x, y, Math.max(0, Math.min(1, frac)) * w, h)
  ctx.fillStyle = 'rgba(255,255,255,0.25)'
  ctx.fillRect(x, y, Math.max(0, Math.min(1, frac)) * w, Math.max(1, h * 0.3))
}

/** A centred title band, such as "Stage 2", faded by `alpha`. */
export function banner(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  title: string,
  sub = '',
  alpha = 1,
  y = height / 2,
) {
  if (alpha <= 0) return
  ctx.save()
  ctx.globalAlpha = Math.min(1, alpha)
  ctx.fillStyle = 'rgba(10,12,8,0.72)'
  ctx.fillRect(0, y - (sub ? 26 : 18), width, sub ? 52 : 36)
  ctx.fillStyle = PAL.lime
  ctx.fillRect(0, y - (sub ? 26 : 18), width, 1)
  ctx.fillRect(0, y + (sub ? 25 : 17), width, 1)
  text(ctx, title, width / 2, y - (sub ? 7 : 0), { size: 18, weight: 800, color: PAL.ink })
  if (sub) text(ctx, sub, width / 2, y + 13, { size: 10, weight: 600, color: PAL.dim })
  ctx.restore()
}

/** A ridge of hills for parallax backdrops. */
export function ridge(
  ctx: CanvasRenderingContext2D,
  width: number,
  base: number,
  cam: number,
  factor: number,
  amp: number,
  step: number,
  color: string,
  seed = 1,
  bottom = base + 400,
) {
  const offset = cam * factor
  const first = Math.floor(offset / step) - 1
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(-step, bottom)
  for (let i = first; i <= first + Math.ceil(width / step) + 2; i += 1) {
    const x = i * step - offset
    ctx.lineTo(x, base - hash(i * 3.1 + seed) * amp)
  }
  ctx.lineTo(width + step, bottom)
  ctx.closePath()
  ctx.fill()
}

/** Puffy cloud built from circles. */
export function cloud(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, color: string) {
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.arc(x, y, size * 0.55, 0, Math.PI * 2)
  ctx.arc(x + size * 0.55, y - size * 0.25, size * 0.6, 0, Math.PI * 2)
  ctx.arc(x + size * 1.15, y, size * 0.5, 0, Math.PI * 2)
  ctx.rect(x, y - size * 0.1, size * 1.15, size * 0.55)
  ctx.fill()
}

/** Vertical gradient fill. */
export function gradient(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, stops: string[]) {
  const g = ctx.createLinearGradient(0, y, 0, y + h)
  stops.forEach((color, i) => g.addColorStop(stops.length === 1 ? 0 : i / (stops.length - 1), color))
  ctx.fillStyle = g
  ctx.fillRect(x, y, w, h)
}

/** A flash of white light for explosions and impacts. */
export function flare(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, alpha = 1) {
  if (alpha <= 0 || r <= 0) return
  const g = ctx.createRadialGradient(x, y, 0, x, y, r)
  g.addColorStop(0, color)
  g.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  ctx.globalAlpha = Math.min(1, alpha)
  ctx.fillStyle = g
  ctx.fillRect(x - r, y - r, r * 2, r * 2)
  ctx.restore()
}
