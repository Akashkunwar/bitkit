import { drawSoftBlur } from '../../lib/canvasPaint'
import { containRect, coverCrop } from '../../lib/socialSizes'

export type Source = { source: CanvasImageSource; width: number; height: number }

export type FitOptions = {
  mode: 'cover' | 'contain'
  focusX: number
  focusY: number
  zoom: number
  fill: 'blur' | 'solid'
  color: string
  blur: number
  /** Space around a contained picture, as a fraction of the shorter output side. */
  margin: number
}

/** Draws `src` into a `w`×`h` output scaled by `scale` (for previews). */
export function drawFit(canvas: HTMLCanvasElement, src: Source, w: number, h: number, o: FitOptions, scale = 1) {
  canvas.width = Math.max(1, Math.round(w * scale))
  canvas.height = Math.max(1, Math.round(h * scale))
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.setTransform(scale, 0, 0, scale, 0, 0)
  ctx.imageSmoothingQuality = 'high'
  if (o.mode === 'cover') {
    const c = coverCrop(src.width, src.height, w, h, o.focusX, o.focusY, o.zoom)
    ctx.drawImage(src.source, c.sx, c.sy, c.sw, c.sh, 0, 0, w, h)
    return
  }
  if (o.fill === 'blur') {
    const c = coverCrop(src.width, src.height, w, h, 0.5, 0.5)
    drawSoftBlur(ctx, src.source, c, { x: 0, y: 0, w, h }, Math.max(0.2, o.blur))
    ctx.fillStyle = 'rgba(0, 0, 0, 0.18)'
    ctx.fillRect(0, 0, w, h)
  } else {
    ctx.fillStyle = o.color
    ctx.fillRect(0, 0, w, h)
  }
  const r = containRect(src.width, src.height, w, h, Math.min(w, h) * o.margin)
  ctx.drawImage(src.source, r.x, r.y, r.w, r.h)
}

export type AvatarOptions = {
  shape: 'circle' | 'square'
  zoom: number
  focusX: number
  focusY: number
  /** Ring width as a fraction of the side. */
  ring: number
  ringGradient: boolean
  ringColor: string
  ringColor2: string
  /** Gap between ring and photo, as a fraction of the side. */
  gap: number
  background: string
}

export function drawAvatar(canvas: HTMLCanvasElement, src: Source, size: number, o: AvatarOptions) {
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.clearRect(0, 0, size, size)
  const ring = size * o.ring
  const gap = ring > 0 ? size * o.gap : 0
  const inset = ring + gap
  const inner = size - inset * 2
  const path = (x: number, w: number) => {
    ctx.beginPath()
    if (o.shape === 'circle') ctx.arc(size / 2, size / 2, w / 2, 0, Math.PI * 2)
    else ctx.rect(x, x, w, w)
  }
  if (ring > 0) {
    let stroke: string | CanvasGradient = o.ringColor
    if (o.ringGradient) {
      const g = ctx.createLinearGradient(0, size, size, 0)
      g.addColorStop(0, o.ringColor)
      g.addColorStop(1, o.ringColor2)
      stroke = g
    }
    ctx.fillStyle = stroke
    path(0, size)
    ctx.fill()
    // The gap shows the background colour, like the white ring in story avatars.
    ctx.fillStyle = o.background
    path(ring, size - ring * 2)
    ctx.fill()
  }
  ctx.save()
  path(inset, inner)
  ctx.clip()
  ctx.fillStyle = o.background
  ctx.fillRect(inset, inset, inner, inner)
  const c = coverCrop(src.width, src.height, 1, 1, o.focusX, o.focusY, o.zoom)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(src.source, c.sx, c.sy, c.sw, c.sh, inset, inset, inner, inner)
  ctx.restore()
}
