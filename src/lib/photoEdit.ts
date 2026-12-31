import { CANVAS_SAFE_MAX } from './image/limits'
import { computeTargetSize } from './image/size'
import { canvasPixels, nextFrame, pixelsToCanvas } from './imagePixels'
import { applyFilter, type FilterKind, type FilterParams } from './photoFilters'

/**
 * Photo editor: one description of an edit, and one function that draws it. The preview and the download use the same
 * function at different sizes, so what is on the screen is what is saved.
 */

export type Box = { x: number; y: number; width: number; height: number }
export type Size = { width: number; height: number }
export type Turn = 0 | 90 | 180 | 270
export type TextPlace = 'top' | 'middle' | 'bottom'
export type TextLook = 'plain' | 'shadow' | 'band'

export type PhotoEdit = {
  /** In pixels of the turned picture. Null keeps all of it. */
  crop: Box | null
  turn: Turn
  /** Mirrored as seen on the screen, after the turn. */
  flipX: boolean
  flipY: boolean
  /** Each from -100 to 100, 0 for no change. */
  brightness: number
  contrast: number
  saturation: number
  filter: { kind: FilterKind; params: FilterParams } | null
  text: string
  textColor: string
  /** Letter height as a percentage of the picture's shorter side. */
  textSize: number
  textPlace: TextPlace
  textLook: TextLook
  /** Border width as a percentage of the finished picture's shorter side. 0 for none. */
  border: number
  borderColor: string
  circle: boolean
  size: string
  /** Colour behind see-through parts. Null leaves them see-through. */
  fill: string | null
}

export const NO_EDIT: PhotoEdit = {
  crop: null,
  turn: 0,
  flipX: false,
  flipY: false,
  brightness: 0,
  contrast: 0,
  saturation: 0,
  filter: null,
  text: '',
  textColor: '#ffffff',
  textSize: 8,
  textPlace: 'bottom',
  textLook: 'shadow',
  border: 0,
  borderColor: '#ffffff',
  circle: false,
  size: 'same',
  fill: null,
}

export const PHOTO_SIZES: { id: string; en: string; hi: string; width: number; height: number }[] = [
  { id: 'square', en: 'Square', hi: 'चौकोर', width: 1080, height: 1080 },
  { id: 'story', en: 'Story', hi: 'स्टोरी', width: 1080, height: 1920 },
  { id: 'landscape', en: 'Landscape', hi: 'आड़ी', width: 1920, height: 1080 },
  { id: 'link', en: 'Link preview', hi: 'लिंक की झलक', width: 1200, height: 630 },
]

export function turnedSize(full: Size, turn: Turn): Size {
  return turn % 180 ? { width: full.height, height: full.width } : { width: full.width, height: full.height }
}

/** A quarter turn to the right. The crop and the mirroring turn with the picture. */
export function turnRight(edit: PhotoEdit, full: Size): PhotoEdit {
  const { height } = turnedSize(full, edit.turn)
  const { crop } = edit
  return {
    ...edit,
    turn: ((edit.turn + 90) % 360) as Turn,
    flipX: edit.flipY,
    flipY: edit.flipX,
    crop: crop && { x: height - crop.y - crop.height, y: crop.x, width: crop.height, height: crop.width },
  }
}

export function mirror(edit: PhotoEdit, full: Size, axis: 'x' | 'y'): PhotoEdit {
  const { width, height } = turnedSize(full, edit.turn)
  const { crop } = edit
  if (axis === 'x') return { ...edit, flipX: !edit.flipX, crop: crop && { ...crop, x: width - crop.x - crop.width } }
  return { ...edit, flipY: !edit.flipY, crop: crop && { ...crop, y: height - crop.y - crop.height } }
}

/** Whole pixels inside the picture, at least 1 by 1. The whole picture comes back as null. */
export function fitCrop(box: Box, within: Size): Box | null {
  const width = Math.min(within.width, Math.max(1, Math.round(box.width)))
  const height = Math.min(within.height, Math.max(1, Math.round(box.height)))
  if (width === within.width && height === within.height) return null
  return {
    x: Math.min(within.width - width, Math.max(0, Math.round(box.x))),
    y: Math.min(within.height - height, Math.max(0, Math.round(box.y))),
    width,
    height,
  }
}

/** The largest box of this shape, on the same centre as the present crop where there is room. */
export function cropToShape(crop: Box | null, within: Size, shape: number): Box | null {
  const now = crop ?? { x: 0, y: 0, ...within }
  const width = Math.min(within.width, within.height * shape)
  const height = width / shape
  return fitCrop({ x: now.x + (now.width - width) / 2, y: now.y + (now.height - height) / 2, width, height }, within)
}

/** The box between two corners. With a shape it stays inside the picture and keeps that shape. */
export function boxBetween(from: { x: number; y: number }, to: { x: number; y: number }, within: Size, shape?: number) {
  const right = to.x >= from.x
  const down = to.y >= from.y
  let width = Math.min(Math.abs(to.x - from.x), right ? within.width - from.x : from.x)
  let height = Math.min(Math.abs(to.y - from.y), down ? within.height - from.y : from.y)
  if (shape) {
    width = Math.min(Math.max(width, height * shape), right ? within.width - from.x : from.x)
    height = Math.min(width / shape, down ? within.height - from.y : from.y)
    width = height * shape
  }
  return { x: right ? from.x : from.x - width, y: down ? from.y : from.y - height, width, height }
}

/** The size that is saved: a picture too large for a canvas is made smaller, sides in proportion. */
export function savedSize(out: Size, max = CANVAS_SAFE_MAX): Size {
  const scale = Math.min(1, max / Math.max(out.width, out.height))
  return {
    width: Math.max(1, Math.round(out.width * scale)),
    height: Math.max(1, Math.round(out.height * scale)),
  }
}

export type PhotoLayout = {
  /** The finished picture. */
  out: Size
  /** Where the photo sits inside its border. */
  photo: Box
  /** The part of the turned picture that is drawn there. */
  cut: Box
}

export function photoLayout(edit: PhotoEdit, full: Size): PhotoLayout {
  const turned = turnedSize(full, edit.turn)
  const crop = edit.crop ?? { x: 0, y: 0, ...turned }
  const preset = PHOTO_SIZES.find((size) => size.id === edit.size)
  const shorter = Math.min(crop.width, crop.height)
  const share = Math.max(0, Math.min(40, edit.border)) / 100
  let edge: number
  let photo: Size
  let out: Size
  if (preset) {
    out = { width: preset.width, height: preset.height }
    edge = Math.round(Math.min(out.width, out.height) * share)
    photo = { width: out.width - edge * 2, height: out.height - edge * 2 }
  } else {
    // The border goes around the photo, so nothing of it is covered.
    edge = Math.round((shorter * share) / (1 - 2 * share))
    photo = edit.circle ? { width: shorter, height: shorter } : { width: crop.width, height: crop.height }
    out = { width: photo.width + edge * 2, height: photo.height + edge * 2 }
  }
  const at = { x: edge, y: edge }
  if (edit.circle && photo.width !== photo.height) {
    const side = Math.min(photo.width, photo.height)
    at.x += (photo.width - side) / 2
    at.y += (photo.height - side) / 2
    photo = { width: side, height: side }
  }
  const rect = computeTargetSize(crop.width, crop.height, { ...photo, fit: 'cover' })
  return {
    out,
    photo: { ...at, ...photo },
    cut: { x: crop.x + rect.sx, y: crop.y + rect.sy, width: rect.sw, height: rect.sh },
  }
}

export function toneSteps(edit: PhotoEdit): { kind: FilterKind; params: FilterParams }[] {
  const steps: { kind: FilterKind; params: FilterParams }[] = []
  if (edit.brightness || edit.contrast)
    steps.push({ kind: 'brightness', params: { brightness: edit.brightness, contrast: edit.contrast } })
  if (edit.saturation) steps.push({ kind: 'saturation', params: { amount: edit.saturation } })
  if (edit.filter) steps.push(edit.filter)
  return steps
}

/** Whole letters, so that a Hindi matra stays with its consonant. */
function letters(word: string): string[] {
  if (!('Segmenter' in Intl)) return [...word]
  return Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(word), (part) => part.segment)
}

/** Breaks lines that are too wide between words, and a word that is too wide on its own between letters. */
export function wrapLines(text: string, width: number, measure: (line: string) => number): string[] {
  const lines: string[] = []
  for (const given of text.split('\n')) {
    let line = ''
    for (const word of given.split(/\s+/).filter(Boolean)) {
      const longer = line ? `${line} ${word}` : word
      if (measure(longer) <= width) {
        line = longer
        continue
      }
      if (line) lines.push(line)
      line = ''
      for (const letter of letters(word)) {
        if (line && measure(line + letter) > width) {
          lines.push(line)
          line = ''
        }
        line += letter
      }
    }
    lines.push(line)
  }
  return lines
}

/** From one line to the next, for letters one high. */
const LINE_STEP = 1.3

/** The lines of a text. A long one gets smaller letters, or its first lines would be off the picture. */
export function fitText(
  text: string,
  width: number,
  tall: number,
  height: number,
  measure: (line: string, height: number) => number,
): { lines: string[]; height: number } {
  for (;;) {
    const lines = wrapLines(text, width, (line) => measure(line, height))
    const block = lines.length * height * LINE_STEP
    if (block <= tall || height <= 1) return { lines, height }
    // Smaller letters also make fewer lines, so half the way there is usually enough.
    height = Math.max(1, height * Math.min(0.96, Math.sqrt(tall / block)))
  }
}

function context(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('Canvas is unavailable in this browser.')
  return ctx
}

function newCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width))
  canvas.height = Math.max(1, Math.round(height))
  return canvas
}

/** Draws one part of the turned and mirrored picture over the whole canvas. */
export function drawTurned(
  canvas: HTMLCanvasElement,
  source: HTMLCanvasElement,
  edit: Pick<PhotoEdit, 'turn' | 'flipX' | 'flipY'>,
  full: Size,
  cut: Box,
): void {
  const ctx = context(canvas)
  const turned = turnedSize(full, edit.turn)
  ctx.save()
  ctx.imageSmoothingQuality = 'high'
  ctx.scale(canvas.width / cut.width, canvas.height / cut.height)
  ctx.translate(turned.width / 2 - cut.x, turned.height / 2 - cut.y)
  ctx.scale(edit.flipX ? -1 : 1, edit.flipY ? -1 : 1)
  ctx.rotate((edit.turn * Math.PI) / 180)
  ctx.drawImage(source, -full.width / 2, -full.height / 2, full.width, full.height)
  ctx.restore()
}

function drawText(ctx: CanvasRenderingContext2D, edit: PhotoEdit, photo: Box): void {
  if (!edit.text.trim()) return
  const chosen = Math.max(1, (Math.min(photo.width, photo.height) * edit.textSize) / 100)
  // A circle is narrower away from its middle.
  const room = photo.width * (edit.circle ? (edit.textPlace === 'middle' ? 0.88 : 0.66) : 0.92)
  ctx.save()
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  let measured = ''
  const gap = photo.height * (edit.circle ? 0.12 : 0.04)
  const { lines, height } = fitText(edit.text.trim(), room, photo.height - gap * 2, chosen, (line, size) => {
    const font = `700 ${size}px system-ui, sans-serif`
    if (measured !== font) ctx.font = measured = font
    return ctx.measureText(line).width
  })
  ctx.font = `700 ${height}px system-ui, sans-serif`
  const step = height * LINE_STEP
  const block = step * lines.length
  const top =
    edit.textPlace === 'top'
      ? photo.y + gap
      : edit.textPlace === 'middle'
        ? photo.y + (photo.height - block) / 2
        : photo.y + photo.height - gap - block
  if (edit.textLook === 'band') {
    const [r, g, b] = [1, 3, 5].map((at) => parseInt(edit.textColor.slice(at, at + 2), 16) || 0)
    // Dark letters get a light band and light letters a dark one.
    ctx.fillStyle = r * 0.299 + g * 0.587 + b * 0.114 > 140 ? 'rgba(0, 0, 0, 0.6)' : 'rgba(255, 255, 255, 0.75)'
    ctx.fillRect(photo.x, top - height * 0.25, photo.width, block + height * 0.5)
  }
  if (edit.textLook === 'shadow') {
    ctx.shadowColor = 'rgba(0, 0, 0, 0.65)'
    ctx.shadowBlur = height * 0.25
    ctx.shadowOffsetY = height * 0.05
  }
  ctx.fillStyle = edit.textColor
  lines.forEach((line, index) => ctx.fillText(line, photo.x + photo.width / 2, top + step * (index + 0.5)))
  ctx.restore()
}

/**
 * Draws the edit. `source` may be a smaller copy of the picture; `full` is always the real size, and `max` the longest
 * side of the result. Gives up and returns null once `stopped` says a newer edit is waiting.
 */
export async function renderPhoto(
  source: HTMLCanvasElement,
  full: Size,
  edit: PhotoEdit,
  max = CANVAS_SAFE_MAX,
  stopped: () => boolean = () => false,
): Promise<HTMLCanvasElement | null> {
  const { out, photo, cut } = photoLayout(edit, full)
  const scale = Math.min(1, max / Math.max(out.width, out.height))
  const picture = newCanvas(photo.width * scale, photo.height * scale)
  drawTurned(picture, source, edit, full, cut)

  const steps = toneSteps(edit)
  if (steps.length) {
    let pixels = canvasPixels(picture)
    for (const step of steps) {
      await nextFrame()
      if (stopped()) return null
      pixels = applyFilter(pixels, step.kind, step.params, scale)
    }
    pixelsToCanvas(pixels, picture)
  }

  const canvas = newCanvas(out.width * scale, out.height * scale)
  const ctx = context(canvas)
  const box: Box = {
    x: Math.round(photo.x * scale),
    y: Math.round(photo.y * scale),
    width: picture.width,
    height: picture.height,
  }
  const round = (radius: number) => {
    ctx.beginPath()
    ctx.arc(box.x + box.width / 2, box.y + box.height / 2, Math.max(0, radius), 0, Math.PI * 2)
  }
  const edge = Math.min(photo.x, photo.y) * scale
  if (edit.border > 0 && edge > 0) {
    ctx.fillStyle = edit.borderColor
    if (edit.circle) {
      round(box.width / 2 + edge)
      ctx.fill()
    } else ctx.fillRect(0, 0, canvas.width, canvas.height)
    // The border is around the photo, not behind its see-through parts. The circle keeps a pixel, or a thin line shows.
    ctx.globalCompositeOperation = 'destination-out'
    if (edit.circle) {
      round(box.width / 2 - 1)
      ctx.fill()
    } else ctx.fillRect(box.x, box.y, box.width, box.height)
  }
  if (edit.fill) {
    ctx.globalCompositeOperation = 'destination-over'
    ctx.fillStyle = edit.fill
    ctx.fillRect(0, 0, canvas.width, canvas.height)
  }
  ctx.globalCompositeOperation = 'source-over'
  ctx.save()
  if (edit.circle) {
    round(box.width / 2)
    ctx.clip()
  }
  ctx.drawImage(picture, box.x, box.y)
  drawText(ctx, edit, box)
  ctx.restore()
  return canvas
}
