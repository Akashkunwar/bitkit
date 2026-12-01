import { drawSoftBlur, fontStack, paintFill, type Fill, type FontStackId } from '../../lib/canvasPaint'
import { coverCrop, type Guide, type SocialSize } from '../../lib/socialSizes'
import { cornerBox, fitText, layoutTemplate, lineX, type Align, type Box, type TemplateId } from '../../lib/socialImage'

export type TextStyle = {
  text: string
  /** Size in hundredths of the shorter side of the text area. */
  size: number
  weight: number
  color: string
  lineHeight: number
  align: 'auto' | Align
}

export type SocialDesign = {
  template: TemplateId
  font: FontStackId
  background: Fill
  bgMode: 'fill' | 'image'
  blur: number
  darken: number
  focusX: number
  focusY: number
  accent: string
  heading: TextStyle
  sub: TextStyle
  label: TextStyle
  labelPlace: 'above' | 'below'
  logoCorner: 'tl' | 'tr' | 'bl' | 'br'
  /** Logo width as a fraction of the shorter canvas side. */
  logoSize: number
}

export type Picture = { source: CanvasImageSource; width: number; height: number } | null

export type DrawResult = { headingSize: number; overflow: boolean }

/** The area text should stay inside: the platform's tightest safe guide, or the whole canvas. */
export function textArea(size: SocialSize): Box {
  const safe = size.guides.filter((g) => g.role === 'safe' && g.kind === 'rect')
  const tightest = safe.sort((a, b) => a.w * a.h - b.w * b.h)[0]
  if (!tightest) return { x: 0, y: 0, w: size.width, h: size.height }
  return { x: tightest.x, y: tightest.y, w: tightest.w, h: tightest.h }
}

function drawCover(
  ctx: CanvasRenderingContext2D,
  picture: NonNullable<Picture>,
  box: Box,
  design: SocialDesign,
  blurred: boolean,
) {
  const crop = coverCrop(picture.width, picture.height, box.w, box.h, design.focusX, design.focusY)
  ctx.save()
  ctx.beginPath()
  ctx.rect(box.x, box.y, box.w, box.h)
  ctx.clip()
  if (blurred && design.blur > 0) drawSoftBlur(ctx, picture.source, crop, box, design.blur)
  else {
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(picture.source, crop.sx, crop.sy, crop.sw, crop.sh, box.x, box.y, box.w, box.h)
  }
  if (design.darken > 0) {
    ctx.fillStyle = `rgba(0, 0, 0, ${design.darken})`
    ctx.fillRect(box.x, box.y, box.w, box.h)
  }
  ctx.restore()
}

function hexAlpha(hex: string, alpha: number): string {
  const m = hex.replace('#', '')
  const full = m.length === 3 ? [...m].map((c) => c + c).join('') : m
  const n = (i: number) => parseInt(full.slice(i, i + 2), 16) || 0
  return `rgba(${n(0)}, ${n(2)}, ${n(4)}, ${alpha})`
}

/** Draws the design at its exact size; the caller sets any preview scale on the context first. */
export function drawSocial(
  ctx: CanvasRenderingContext2D,
  size: SocialSize,
  design: SocialDesign,
  picture: Picture,
  logo: Picture,
): DrawResult {
  const W = size.width
  const H = size.height
  const area = textArea(size)
  const local = layoutTemplate(design.template, area.w, area.h)
  const shift = (b: Box): Box => ({ x: b.x + area.x, y: b.y + area.y, w: b.w, h: b.h })
  const textBox = shift(local.text)

  paintFill(
    ctx,
    design.background.kind === 'none' ? { ...design.background, kind: 'solid' } : design.background,
    0,
    0,
    W,
    H,
  )
  if (design.template !== 'split' && design.bgMode === 'image' && picture) {
    drawCover(ctx, picture, { x: 0, y: 0, w: W, h: H }, design, true)
  }
  if (local.picture) {
    // The split panel runs to the canvas edge on its outer sides.
    const p = shift(local.picture)
    const box = area.w >= area.h ? { x: p.x, y: 0, w: W - p.x, h: H } : { x: 0, y: 0, w: W, h: p.y + p.h }
    if (picture && design.bgMode === 'image') drawCover(ctx, picture, box, design, false)
    else {
      ctx.fillStyle = design.accent
      ctx.fillRect(box.x, box.y, box.w, box.h)
    }
  }
  if (local.band) {
    const b = shift(local.band)
    ctx.fillStyle = hexAlpha(design.accent, 0.92)
    ctx.fillRect(0, b.y, W, H - b.y)
  }
  const unit = Math.min(area.w, area.h) / 100
  const family = fontStack(design.font)
  if (local.quoteMark) {
    const q = local.quoteMark
    ctx.font = `700 ${q.size}px Georgia, 'Times New Roman', serif`
    ctx.fillStyle = design.accent
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    ctx.fillText('“', area.x + q.x - q.size * 0.05, area.y + q.y - q.size * 0.12)
  }

  const fontFor = (style: TextStyle, px: number) => `${style.weight} ${px}px ${family}`
  const measureWith = (style: TextStyle) => (text: string, px: number) => {
    ctx.font = fontFor(style, px)
    return ctx.measureText(text).width
  }
  const wrapFixed = (style: TextStyle) => {
    if (!style.text.trim()) return { size: 0, lines: [] as string[], height: 0 }
    const px = Math.max(6, style.size * unit)
    return fitText(style.text, textBox.w, Number.POSITIVE_INFINITY, measureWith(style), {
      max: px,
      min: px,
      lineHeight: style.lineHeight,
    })
  }
  const sub = wrapFixed(design.sub)
  const label = wrapFixed(design.label)
  const gap = unit * 3
  const reserved = (sub.lines.length ? sub.height + gap : 0) + (label.lines.length ? label.height + gap * 0.8 : 0)
  const maxHeading = Math.max(8, design.heading.size * unit)
  const heading = fitText(
    design.heading.text,
    textBox.w,
    Math.max(1, textBox.h - reserved),
    measureWith(design.heading),
    {
      max: maxHeading,
      min: Math.max(8, Math.round(maxHeading * 0.2)),
      lineHeight: design.heading.lineHeight,
    },
  )
  const blocks: { style: TextStyle; fit: { size: number; lines: string[]; height: number }; after: number }[] = []
  const pushLabel = () => {
    if (label.lines.length) blocks.push({ style: design.label, fit: label, after: gap * 0.8 })
  }
  if (design.labelPlace === 'above') pushLabel()
  if (heading.lines.length) blocks.push({ style: design.heading, fit: heading, after: gap })
  if (sub.lines.length) blocks.push({ style: design.sub, fit: sub, after: gap })
  if (design.labelPlace === 'below') pushLabel()
  const total = blocks.reduce((n, b, i) => n + b.fit.height + (i < blocks.length - 1 ? b.after : 0), 0)
  let y =
    local.valign === 'top'
      ? textBox.y
      : local.valign === 'bottom'
        ? textBox.y + textBox.h - total
        : textBox.y + (textBox.h - total) / 2
  ctx.textBaseline = 'middle'
  for (const block of blocks) {
    const align: Align = block.style.align === 'auto' ? local.align : block.style.align
    ctx.textAlign = align
    ctx.font = fontFor(block.style, block.fit.size)
    ctx.fillStyle = block.style.color
    const step = block.fit.size * block.style.lineHeight
    for (const line of block.fit.lines) {
      ctx.fillText(line, lineX(textBox, align), y + step / 2)
      y += step
    }
    y += block.after
  }

  if (logo) {
    const minSide = Math.min(W, H)
    const lw = minSide * design.logoSize
    const lh = (lw * logo.height) / logo.width
    const box = cornerBox(design.logoCorner, W, H, lw, lh, minSide * 0.05)
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(logo.source, box.x, box.y, box.w, box.h)
  }
  const overflow = heading.height > Math.max(1, textBox.h - reserved) + 0.5
  return { headingSize: heading.size, overflow }
}

/** Preview-only guides: never part of an export. */
export function drawGuides(ctx: CanvasRenderingContext2D, guides: Guide[], scale: number): void {
  ctx.save()
  ctx.lineWidth = Math.max(1, 2 / scale)
  ctx.setLineDash([12 / scale, 8 / scale])
  ctx.font = `600 ${Math.round(14 / scale)}px system-ui, sans-serif`
  ctx.textBaseline = 'top'
  ctx.textAlign = 'left'
  for (const g of guides) {
    const covered = g.role === 'covered'
    ctx.strokeStyle = covered ? 'rgba(239, 68, 68, 0.95)' : 'rgba(34, 211, 238, 0.95)'
    ctx.fillStyle = covered ? 'rgba(239, 68, 68, 0.22)' : 'rgba(34, 211, 238, 0.06)'
    ctx.beginPath()
    if (g.kind === 'circle') ctx.ellipse(g.x + g.w / 2, g.y + g.h / 2, g.w / 2, g.h / 2, 0, 0, Math.PI * 2)
    else ctx.rect(g.x, g.y, g.w, g.h)
    ctx.fill()
    ctx.stroke()
    const pad = 6 / scale
    const tw = ctx.measureText(g.label).width
    ctx.fillStyle = 'rgba(0, 0, 0, 0.6)'
    const lx = Math.max(0, g.x) + pad
    const ly = Math.max(0, g.y) + pad
    ctx.fillRect(lx - pad / 2, ly - pad / 2, tw + pad, 14 / scale + pad)
    ctx.fillStyle = '#ffffff'
    ctx.fillText(g.label, lx, ly)
  }
  ctx.restore()
}
