import { ADAPTIVE_DP, ADAPTIVE_SAFE_DP, MASKABLE_SAFE, ROUNDED_RADIUS, type IconShape } from '../../lib/appIcons'
import { EMOJI_STACK, fontStack, paintFill, type Fill, type FontStackId } from '../../lib/canvasPaint'

export type IconSource = {
  mode: 'image' | 'letters' | 'emoji'
  image: { source: CanvasImageSource; width: number; height: number } | null
  text: string
  imageFit: 'contain' | 'cover'
  background: Fill
  foreground: string
  font: FontStackId
  weight: number
  /** 0–0.4 of the side, on each edge. */
  padding: number
  shape: IconShape
}

/**
 * - tile: background and artwork, cut to the chosen shape (web, legacy Android)
 * - square: full bleed, opaque, no mask (iOS and apple-touch: the OS rounds it)
 * - round: cut to a circle (Android round launcher)
 * - foreground / background: the two adaptive icon layers, 108 dp
 * - maskable: full bleed with the artwork inside the 80% safe circle
 */
export type Variant = 'tile' | 'square' | 'round' | 'foreground' | 'background' | 'maskable'

const FALLBACK_BG: Fill = { kind: 'solid', color: '#ffffff', stops: [], angle: 0 }

function contentScale(variant: Variant): number {
  if (variant === 'maskable') return MASKABLE_SAFE
  if (variant === 'foreground') return ADAPTIVE_SAFE_DP / ADAPTIVE_DP
  return 1
}

function shapePath(ctx: CanvasRenderingContext2D, shape: IconShape, size: number) {
  ctx.beginPath()
  if (shape === 'circle') ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2)
  else if (shape === 'rounded') ctx.roundRect(0, 0, size, size, size * ROUNDED_RADIUS)
  else ctx.rect(0, 0, size, size)
}

function drawArtwork(ctx: CanvasRenderingContext2D, spec: IconSource, size: number, scale: number) {
  const pad = Math.max(0, Math.min(0.4, spec.padding))
  const box = size * scale * (1 - pad * 2)
  const cx = size / 2
  const cy = size / 2
  if (spec.mode === 'image') {
    const img = spec.image
    if (!img) return
    const ratio =
      spec.imageFit === 'cover'
        ? Math.max(box / img.width, box / img.height)
        : Math.min(box / img.width, box / img.height)
    const w = img.width * ratio
    const h = img.height * ratio
    ctx.save()
    if (spec.imageFit === 'cover') {
      ctx.beginPath()
      ctx.rect(cx - box / 2, cy - box / 2, box, box)
      ctx.clip()
    }
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(img.source, cx - w / 2, cy - h / 2, w, h)
    ctx.restore()
    return
  }
  const value = spec.mode === 'emoji' ? spec.text.trim() : [...spec.text.trim()].slice(0, 3).join('')
  if (!value) return
  const family = spec.mode === 'emoji' ? EMOJI_STACK : fontStack(spec.font)
  const weight = spec.mode === 'emoji' ? 400 : spec.weight
  ctx.font = `${weight} 100px ${family}`
  const m = ctx.measureText(value)
  const ascent = m.actualBoundingBoxAscent || 72
  const descent = m.actualBoundingBoxDescent || 0
  const width = Math.max(1, m.actualBoundingBoxLeft + m.actualBoundingBoxRight || m.width)
  const height = Math.max(1, ascent + descent)
  const heightShare = spec.mode === 'emoji' ? 0.92 : 0.72
  const fontSize = 100 * Math.min(box / width, (box * heightShare) / height)
  const k = fontSize / 100
  ctx.font = `${weight} ${fontSize}px ${family}`
  ctx.fillStyle = spec.foreground
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  const left = m.actualBoundingBoxLeft ?? 0
  ctx.fillText(value, cx - (width / 2 - left) * k, cy + ((ascent - descent) / 2) * k)
}

/** Draws one icon at `size` pixels. */
export function renderIcon(spec: IconSource, size: number, variant: Variant): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) return canvas
  const opaque = variant === 'square' || variant === 'maskable' || variant === 'background'
  if (variant !== 'foreground') {
    const fill = opaque && spec.background.kind === 'none' ? FALLBACK_BG : spec.background
    paintFill(ctx, fill, 0, 0, size, size)
  }
  if (variant !== 'background') drawArtwork(ctx, spec, size, contentScale(variant))
  const mask: IconShape | null = variant === 'tile' ? spec.shape : variant === 'round' ? 'circle' : null
  if (mask && mask !== 'square') {
    ctx.globalCompositeOperation = 'destination-in'
    shapePath(ctx, mask, size)
    ctx.fillStyle = '#000000'
    ctx.fill()
    ctx.globalCompositeOperation = 'source-over'
  }
  return canvas
}

/** The adaptive layers composed and masked as a launcher would show them. */
export function renderAdaptivePreview(spec: IconSource, size: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) return canvas
  // Launchers show the middle 72 of 108 dp.
  const full = Math.round((size * ADAPTIVE_DP) / 72)
  const offset = (full - size) / 2
  ctx.save()
  ctx.beginPath()
  ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2)
  ctx.clip()
  ctx.drawImage(renderIcon(spec, full, 'background'), -offset, -offset)
  ctx.drawImage(renderIcon(spec, full, 'foreground'), -offset, -offset)
  ctx.restore()
  return canvas
}
