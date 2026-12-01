/**
 * Placeholders, grain, repeating patterns, and wallpaper sizes. Pattern tiles
 * are SVG so one source feeds the preview, the PNG, and a CSS data URI.
 */

import { mulberry32 } from './paletteExtract'

export type SizePreset = { label: string; width: number; height: number }

export const PLACEHOLDER_PRESETS: SizePreset[] = [
  { label: 'Link preview', width: 1200, height: 630 },
  { label: 'Square post', width: 1080, height: 1080 },
  { label: 'Portrait post', width: 1080, height: 1350 },
  { label: 'Story', width: 1080, height: 1920 },
  { label: 'Full HD', width: 1920, height: 1080 },
  { label: 'Hero', width: 1600, height: 900 },
  { label: 'Card', width: 800, height: 600 },
  { label: 'Medium rectangle', width: 300, height: 250 },
  { label: 'Leaderboard', width: 728, height: 90 },
  { label: 'Avatar', width: 256, height: 256 },
]

export const WALLPAPER_PRESETS: SizePreset[] = [
  { label: 'Phone', width: 1179, height: 2556 },
  { label: 'Phone (tall)', width: 1080, height: 2400 },
  { label: 'Tablet', width: 2048, height: 2732 },
  { label: 'Desktop 1080p', width: 1920, height: 1080 },
  { label: 'Desktop 1440p', width: 2560, height: 1440 },
  { label: 'Desktop 4K', width: 3840, height: 2160 },
  { label: 'Ultrawide', width: 3440, height: 1440 },
]

export const MAX_SIDE = 8192

export function clampSide(n: number): number {
  return Math.max(1, Math.min(MAX_SIDE, Math.round(Number.isFinite(n) ? n : 1)))
}

export function defaultLabel(width: number, height: number): string {
  return `${clampSide(width)} × ${clampSide(height)}`
}

function escapeXml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

export type PlaceholderOptions = {
  width: number
  height: number
  background: string
  foreground: string
  label: string
  /** 0 picks a size from the box. */
  fontSize: number
}

export function placeholderFontSize(options: PlaceholderOptions): number {
  if (options.fontSize > 0) return options.fontSize
  const w = clampSide(options.width)
  const h = clampSide(options.height)
  const text = options.label || defaultLabel(w, h)
  // Fit the label to about 70% of the width, and never taller than a third of the box.
  return Math.max(8, Math.round(Math.min(h / 3, (w * 0.7) / Math.max(4, text.length * 0.58))))
}

export function placeholderSvg(options: PlaceholderOptions): string {
  const w = clampSide(options.width)
  const h = clampSide(options.height)
  const text = escapeXml(options.label || defaultLabel(w, h))
  const size = placeholderFontSize(options)
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="${options.background}"/><text x="50%" y="50%" fill="${options.foreground}" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="${size}" font-weight="600" text-anchor="middle" dominant-baseline="central">${text}</text></svg>`
}

export function drawPlaceholder(ctx: CanvasRenderingContext2D, options: PlaceholderOptions): void {
  const w = clampSide(options.width)
  const h = clampSide(options.height)
  ctx.fillStyle = options.background
  ctx.fillRect(0, 0, w, h)
  ctx.fillStyle = options.foreground
  ctx.font = `600 ${placeholderFontSize(options)}px system-ui, -apple-system, 'Segoe UI', sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(options.label || defaultLabel(w, h), w / 2, h / 2, w * 0.92)
}

export type NoiseOptions = {
  width: number
  height: number
  color: boolean
  /** 0–1: how far each pixel strays from mid grey. */
  intensity: number
  /** 0–1 alpha of the grain. */
  opacity: number
  /** Pixel size of a noise cell; 1 is per-pixel grain. */
  scale: number
  /** Wrap the noise so the tile repeats without a seam. */
  seamless: boolean
  seed: number
  /** Solid base under the grain, or null for a transparent tile. */
  base: { r: number; g: number; b: number } | null
}

/**
 * Smooth value noise sampled on a grid of `scale`-pixel cells. With
 * `seamless` the grid wraps, so the right edge matches the left.
 */
export function noisePixels(options: NoiseOptions): Uint8ClampedArray {
  const w = clampSide(options.width)
  const h = clampSide(options.height)
  const scale = Math.max(1, options.scale)
  const cellsX = options.seamless ? Math.max(1, Math.round(w / scale)) : Math.ceil(w / scale) + 1
  const cellsY = options.seamless ? Math.max(1, Math.round(h / scale)) : Math.ceil(h / scale) + 1
  const channels = options.color ? 3 : 1
  const rand = mulberry32(options.seed)
  const grid = new Float32Array(cellsX * cellsY * channels)
  for (let i = 0; i < grid.length; i += 1) grid[i] = rand()
  const out = new Uint8ClampedArray(w * h * 4)
  const fx = options.seamless ? cellsX / w : 1 / scale
  const fy = options.seamless ? cellsY / h : 1 / scale
  const smooth = (t: number) => t * t * (3 - 2 * t)
  const amp = Math.max(0, Math.min(1, options.intensity))
  const alpha = Math.round(Math.max(0, Math.min(1, options.opacity)) * 255)
  for (let y = 0; y < h; y += 1) {
    const gy = y * fy
    const y0 = Math.floor(gy)
    const ty = smooth(gy - y0)
    const r0 = (y0 % cellsY) * cellsX
    const r1 = ((y0 + 1) % cellsY) * cellsX
    for (let x = 0; x < w; x += 1) {
      const gx = x * fx
      const x0 = Math.floor(gx)
      const tx = smooth(gx - x0)
      const c0 = x0 % cellsX
      const c1 = (x0 + 1) % cellsX
      const o = (y * w + x) * 4
      for (let ch = 0; ch < 3; ch += 1) {
        const k = channels === 1 ? 0 : ch
        let v: number
        if (scale === 1 && !options.seamless) v = grid[(y0 * cellsX + x0) * channels + k]
        else {
          const a = grid[(r0 + c0) * channels + k]
          const b = grid[(r0 + c1) * channels + k]
          const c = grid[(r1 + c0) * channels + k]
          const d = grid[(r1 + c1) * channels + k]
          v = (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty
        }
        const grey = 128 + (v - 0.5) * 2 * amp * 127
        if (options.base) {
          const baseValue = ch === 0 ? options.base.r : ch === 1 ? options.base.g : options.base.b
          // Overlay-ish: push the base toward the grain by the opacity.
          out[o + ch] = baseValue + (grey - 128) * (alpha / 255) * 2
        } else out[o + ch] = grey
      }
      out[o + 3] = options.base ? 255 : alpha
    }
  }
  return out
}

export type PatternKind = 'dots' | 'grid' | 'stripes' | 'diagonal' | 'checks' | 'waves' | 'cross'

export const PATTERN_KINDS: { value: PatternKind; label: string }[] = [
  { value: 'dots', label: 'Dots' },
  { value: 'grid', label: 'Grid' },
  { value: 'stripes', label: 'Stripes' },
  { value: 'diagonal', label: 'Diagonal' },
  { value: 'checks', label: 'Checks' },
  { value: 'waves', label: 'Waves' },
  { value: 'cross', label: 'Cross' },
]

export type PatternOptions = {
  kind: PatternKind
  size: number
  foreground: string
  /** A colour, or 'transparent'. */
  background: string
  thickness: number
}

const n2 = (v: number) => String(Math.round(v * 100) / 100)

/** The shapes inside one tile, without the svg wrapper. */
export function patternShapes(options: PatternOptions): string {
  const s = Math.max(2, options.size)
  const t = Math.max(0.5, Math.min(s / 2, options.thickness))
  const fg = options.foreground
  switch (options.kind) {
    case 'dots':
      return `<circle cx="${n2(s / 2)}" cy="${n2(s / 2)}" r="${n2(t)}" fill="${fg}"/>`
    case 'grid':
      return `<path d="M0 0H${n2(s)}M0 0V${n2(s)}" stroke="${fg}" stroke-width="${n2(t * 2)}" fill="none"/>`
    case 'stripes':
      return `<rect x="0" y="0" width="${n2(t)}" height="${n2(s)}" fill="${fg}"/>`
    case 'diagonal':
      // Three strokes so the line continues across tile corners without gaps.
      return `<path d="M${n2(-s / 2)} ${n2(s / 2)}L${n2(s / 2)} ${n2(-s / 2)}M0 ${n2(s)}L${n2(s)} 0M${n2(s / 2)} ${n2(s * 1.5)}L${n2(s * 1.5)} ${n2(s / 2)}" stroke="${fg}" stroke-width="${n2(t)}" fill="none"/>`
    case 'checks':
      return `<rect width="${n2(s / 2)}" height="${n2(s / 2)}" fill="${fg}"/><rect x="${n2(s / 2)}" y="${n2(s / 2)}" width="${n2(s / 2)}" height="${n2(s / 2)}" fill="${fg}"/>`
    case 'waves': {
      const a = s / 4
      return `<path d="M0 ${n2(s / 2)}Q${n2(s / 4)} ${n2(s / 2 - a)} ${n2(s / 2)} ${n2(s / 2)}T${n2(s)} ${n2(s / 2)}" stroke="${fg}" stroke-width="${n2(t)}" fill="none" stroke-linecap="square"/>`
    }
    case 'cross': {
      const arm = s * 0.22
      return `<path d="M${n2(s / 2 - arm)} ${n2(s / 2)}H${n2(s / 2 + arm)}M${n2(s / 2)} ${n2(s / 2 - arm)}V${n2(s / 2 + arm)}" stroke="${fg}" stroke-width="${n2(t)}" fill="none"/>`
    }
  }
}

/** One repeatable tile as a standalone SVG. */
export function patternTileSvg(options: PatternOptions): string {
  const s = Math.max(2, options.size)
  const bg =
    options.background === 'transparent'
      ? ''
      : `<rect width="${n2(s)}" height="${n2(s)}" fill="${options.background}"/>`
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${n2(s)}" height="${n2(s)}" viewBox="0 0 ${n2(s)} ${n2(s)}">${bg}${patternShapes(options)}</svg>`
}

/** A larger area filled with the tile, via an SVG pattern. */
export function patternFillSvg(options: PatternOptions, width: number, height: number): string {
  const s = Math.max(2, options.size)
  const bg =
    options.background === 'transparent' ? '' : `<rect width="100%" height="100%" fill="${options.background}"/>`
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><defs><pattern id="p" width="${n2(s)}" height="${n2(s)}" patternUnits="userSpaceOnUse">${patternShapes(options)}</pattern></defs>${bg}<rect width="100%" height="100%" fill="url(#p)"/></svg>`
}

/** Encodes SVG for a CSS url() with the fewest escapes that every browser accepts. */
export function svgDataUri(svg: string): string {
  // Swapping double quotes for single ones keeps the URI short, but only works
  // when the markup has no single quotes of its own.
  const hasSingle = svg.includes("'")
  const encoded = svg
    .replace(/%/g, '%25')
    .replace(/"/g, hasSingle ? '%22' : "'")
    .replace(/#/g, '%23')
    .replace(/</g, '%3C')
    .replace(/>/g, '%3E')
    .replace(/\s+/g, ' ')
  return `data:image/svg+xml,${encoded}`
}

export function patternCssSnippet(options: PatternOptions): string {
  const s = Math.max(2, options.size)
  const tile = patternTileSvg({ ...options, background: 'transparent' })
  const lines = [
    options.background === 'transparent' ? null : `background-color: ${options.background};`,
    `background-image: url("${svgDataUri(tile)}");`,
    `background-size: ${n2(s)}px ${n2(s)}px;`,
  ]
  return lines.filter(Boolean).join('\n')
}
