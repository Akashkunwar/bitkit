/**
 * Shared canvas painting for the social and mockup tools: backgrounds that
 * are transparent, a flat colour, or a linear gradient; system font stacks;
 * and a cheap blur that works where `ctx.filter` does not (older Safari).
 *
 * The geometry (`gradientLine`) is pure and tested; the painters take a 2D
 * context and draw.
 */

export type FillKind = 'none' | 'solid' | 'gradient'

export type Fill = {
  kind: FillKind
  color: string
  /** Two or three colours, spread evenly along the gradient line. */
  stops: string[]
  /** CSS angle: 0 points up, 90 points right. */
  angle: number
}

export const DEFAULT_FILL: Fill = {
  kind: 'gradient',
  color: '#1c5e41',
  stops: ['#6366f1', '#d946ef'],
  angle: 135,
}

export type FontStackId = 'sans' | 'serif' | 'mono' | 'rounded' | 'condensed'

export const FONT_STACKS: { id: FontStackId; label: string; css: string }[] = [
  {
    id: 'sans',
    label: 'Sans',
    css: "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif",
  },
  { id: 'serif', label: 'Serif', css: "Georgia, Cambria, 'Times New Roman', Times, serif" },
  { id: 'mono', label: 'Mono', css: "ui-monospace, 'SF Mono', Menlo, Consolas, 'Liberation Mono', monospace" },
  {
    id: 'rounded',
    label: 'Rounded',
    css: "ui-rounded, 'SF Pro Rounded', 'Hiragino Maru Gothic ProN', Nunito, 'Arial Rounded MT Bold', system-ui, sans-serif",
  },
  {
    id: 'condensed',
    label: 'Condensed',
    css: "'Arial Narrow', 'Roboto Condensed', 'Avenir Next Condensed', 'Helvetica Neue', sans-serif-condensed, Impact, sans-serif",
  },
]

export const EMOJI_STACK = "'Apple Color Emoji', 'Segoe UI Emoji', 'Noto Color Emoji', 'Twemoji Mozilla', sans-serif"

export function fontStack(id: string): string {
  return (FONT_STACKS.find((f) => f.id === id) ?? FONT_STACKS[0]).css
}

/**
 * End points of a CSS-style linear gradient across a `w`×`h` box. CSS sizes
 * the line so the corner colours match the first and last stops exactly.
 */
export function gradientLine(angle: number, w: number, h: number): { x0: number; y0: number; x1: number; y1: number } {
  const rad = (angle * Math.PI) / 180
  const dx = Math.sin(rad)
  const dy = -Math.cos(rad)
  const half = (Math.abs(w * dx) + Math.abs(h * dy)) / 2
  const cx = w / 2
  const cy = h / 2
  const round = (n: number) => Math.round(n * 1000) / 1000 || 0
  return {
    x0: round(cx - dx * half),
    y0: round(cy - dy * half),
    x1: round(cx + dx * half),
    y1: round(cy + dy * half),
  }
}

/** A CSS background for swatches and previews. */
export function fillCss(fill: Fill): string {
  if (fill.kind === 'none') return 'transparent'
  if (fill.kind === 'solid' || fill.stops.length < 2) return fill.kind === 'solid' ? fill.color : (fill.stops[0] ?? '')
  return `linear-gradient(${fill.angle}deg, ${fill.stops.join(', ')})`
}

/** Paints `fill` over the rectangle. A 'none' fill paints nothing. */
export function paintFill(ctx: CanvasRenderingContext2D, fill: Fill, x: number, y: number, w: number, h: number): void {
  if (fill.kind === 'none') return
  if (fill.kind === 'solid' || fill.stops.length < 2) {
    ctx.fillStyle = fill.kind === 'solid' ? fill.color : (fill.stops[0] ?? fill.color)
    ctx.fillRect(x, y, w, h)
    return
  }
  const line = gradientLine(fill.angle, w, h)
  const gradient = ctx.createLinearGradient(x + line.x0, y + line.y0, x + line.x1, y + line.y1)
  fill.stops.forEach((stop, i) => gradient.addColorStop(i / (fill.stops.length - 1), stop))
  ctx.fillStyle = gradient
  ctx.fillRect(x, y, w, h)
}

export type Sized = { width: number; height: number }

/** Natural size of anything drawImage accepts that this app produces. */
export function sourceSize(image: ImageBitmap | HTMLImageElement | HTMLCanvasElement): Sized {
  if ('naturalWidth' in image && image.naturalWidth) return { width: image.naturalWidth, height: image.naturalHeight }
  return { width: image.width, height: image.height }
}

/**
 * Blur by shrinking then stretching: a few passes through a tiny canvas look
 * like a strong gaussian blur, cost almost nothing, and work in every browser.
 * `amount` 0–1 sets how small the intermediate gets.
 */
export function drawSoftBlur(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  crop: { sx: number; sy: number; sw: number; sh: number },
  dest: { x: number; y: number; w: number; h: number },
  amount: number,
): void {
  const strength = Math.max(0, Math.min(1, amount))
  if (strength <= 0.01) {
    ctx.drawImage(source, crop.sx, crop.sy, crop.sw, crop.sh, dest.x, dest.y, dest.w, dest.h)
    return
  }
  const divisor = 4 + strength * 44
  const tw = Math.max(2, Math.round(dest.w / divisor))
  const th = Math.max(2, Math.round(dest.h / divisor))
  const small = document.createElement('canvas')
  small.width = tw
  small.height = th
  const sctx = small.getContext('2d')
  if (!sctx) {
    ctx.drawImage(source, crop.sx, crop.sy, crop.sw, crop.sh, dest.x, dest.y, dest.w, dest.h)
    return
  }
  sctx.imageSmoothingQuality = 'high'
  sctx.drawImage(source, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, tw, th)
  // A second, mid-sized pass hides the blockiness of a single upscale.
  const mid = document.createElement('canvas')
  mid.width = tw * 4
  mid.height = th * 4
  const mctx = mid.getContext('2d')
  ctx.save()
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  if (mctx) {
    mctx.imageSmoothingQuality = 'high'
    mctx.drawImage(small, 0, 0, mid.width, mid.height)
    ctx.drawImage(mid, dest.x, dest.y, dest.w, dest.h)
  } else {
    ctx.drawImage(small, dest.x, dest.y, dest.w, dest.h)
  }
  ctx.restore()
}

export function canvasToBlob(canvas: HTMLCanvasElement, type = 'image/png', quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('The browser could not encode this image.'))),
      type,
      quality,
    )
  })
}

/** True when the browser can put an image on the clipboard. */
export function canCopyImages(): boolean {
  return typeof navigator !== 'undefined' && !!navigator.clipboard?.write && typeof ClipboardItem !== 'undefined'
}
