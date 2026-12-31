import { drawSoftBlur, fontStack, paintFill } from '../../lib/canvasPaint'
import { coverCrop, type Guide, type SocialSize } from '../../lib/socialSizes'
import type { SocialDesign, TextStyle } from '../../lib/socialDesign'
import { cornerBox, fitText, layoutTemplate, lineX, type Align, type Box } from '../../lib/socialImage'

export type Picture = { source: CanvasImageSource; width: number; height: number } | null

export type DrawResult = { headingSize: number; overflow: boolean }

/** The area text should stay inside: the platform's tightest safe guide, or the whole canvas. */
export function textArea(size: SocialSize): Box {
  const safe = size.guides.filter((g) => g.role === 'safe' && g.kind === 'rect')
  const tightest = safe.sort((a, b) => a.w * a.h - b.w * b.h)[0]
  if (!tightest) return { x: 0, y: 0, w: size.width, h: size.height }
  return { x: tightest.x, y: tightest.y, w: tightest.w, h: tightest.h }
}

/**
 * A hundredth of the text area's shorter side. On a very wide banner that side
 * alone would make the small text unreadable.
 */
const unitOf = (area: Box) => Math.max(Math.min(area.w, area.h), 0.4 * Math.max(area.w, area.h)) / 100

/** The logo stands in a corner of the text area, as the corner of a story or a profile photo is covered or cut off. */
export function logoBox(
  size: SocialSize,
  { logoCorner, logoSize }: Pick<SocialDesign, 'logoCorner' | 'logoSize'>,
  logo: { width: number; height: number },
): Box {
  const area = textArea(size)
  const margin = Math.min(area.w, area.h) * 0.05
  const wide = unitOf(area) * 100 * logoSize
  // A tall logo gets narrower, so that it never leaves the area.
  const scale = Math.min(wide / logo.width, (area.h - margin * 2) / logo.height, (area.w - margin * 2) / logo.width)
  const box = cornerBox(logoCorner, area.w, area.h, logo.width * scale, logo.height * scale, margin)
  return { ...box, x: box.x + area.x, y: box.y + area.y }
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
  const unit = unitOf(area)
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
    const box = logoBox(size, design, logo)
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(logo.source, box.x, box.y, box.w, box.h)
  }
  const overflow = heading.height > Math.max(1, textBox.h - reserved) + 0.5
  return { headingSize: heading.size, overflow }
}

const GUIDE_COLOURS: Record<Guide['role'], [line: string, inside: string]> = {
  covered: ['rgba(239, 68, 68, 0.95)', 'rgba(239, 68, 68, 0.22)'],
  safe: ['rgba(34, 211, 238, 0.95)', 'rgba(34, 211, 238, 0.06)'],
  crop: ['rgba(250, 204, 21, 0.95)', 'rgba(250, 204, 21, 0)'],
}

type Corner = { x: number; y: number }

/**
 * Where the name of each guide goes, so that none covers another: at its top, or
 * at its foot for a crop, and otherwise above the guide or further down in it.
 */
export function namePlaces(
  guides: Guide[],
  widths: number[],
  high: number,
  pad: number,
  edge: { width: number; height: number },
): Corner[] {
  const taken: (Corner & { w: number })[] = []
  const step = high + pad
  return guides.map((g, i) => {
    const x = Math.max(pad, Math.min(Math.max(0, g.x) + pad, edge.width - widths[i] - pad))
    // Two guides can begin at the same place, so the crop writes its name at its foot.
    const first = g.role === 'crop' ? g.y + g.h - high - pad * 1.5 : Math.max(0, g.y) + pad
    const outside = [1, 2, 3].map((n) => g.y - n * step)
    const inside = [1, 2, 3].map((n) => first + (g.role === 'crop' ? -n : n) * step)
    const free = (y: number) =>
      y >= 0 &&
      y + high <= edge.height &&
      taken.every((one) => Math.abs(one.y - y) >= step || one.x + one.w + pad <= x || x + widths[i] + pad <= one.x)
    const y = [first, ...outside, ...inside].find(free) ?? first
    taken.push({ x, y, w: widths[i] })
    return { x, y }
  })
}

/** Preview-only guides: never part of an export. */
export function drawGuides(ctx: CanvasRenderingContext2D, guides: Guide[], scale: number, language: string): void {
  // `scale` is how large the picture stands on the page, so the names stay readable on a phone.
  ctx.save()
  ctx.lineWidth = Math.max(1, 2 / scale)
  ctx.setLineDash([12 / scale, 8 / scale])
  ctx.font = `600 ${11 / scale}px system-ui, sans-serif`
  ctx.textBaseline = 'top'
  ctx.textAlign = 'left'
  const nameOf = (g: Guide) => (language === 'hi' ? (g.hi ?? g.label) : g.label)
  const widths = guides.map((g) => ctx.measureText(nameOf(g)).width)
  const pad = 5 / scale
  const high = 13 / scale
  const zoom = ctx.getTransform().a
  const places = namePlaces(guides, widths, high, pad, {
    width: ctx.canvas.width / zoom,
    height: ctx.canvas.height / zoom,
  })
  for (const g of guides) {
    const [line, inside] = GUIDE_COLOURS[g.role]
    ctx.strokeStyle = line
    ctx.fillStyle = inside
    ctx.beginPath()
    if (g.kind === 'circle') ctx.ellipse(g.x + g.w / 2, g.y + g.h / 2, g.w / 2, g.h / 2, 0, 0, Math.PI * 2)
    else ctx.rect(g.x, g.y, g.w, g.h)
    ctx.fill()
    ctx.stroke()
  }
  // The names come last, so no guide is drawn over them.
  guides.forEach((g, i) => {
    const { x, y } = places[i]
    ctx.fillStyle = 'rgba(0, 0, 0, 0.6)'
    ctx.fillRect(x - pad / 2, y - pad / 2, widths[i] + pad, high + pad)
    ctx.fillStyle = '#ffffff'
    ctx.fillText(nameOf(g), x, y)
  })
  ctx.restore()
}
