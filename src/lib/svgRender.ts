/** Opens SVG files and draws them at an exact size as PNG, JPG or WebP. */
import { CANVAS_SAFE_MAX } from './image/limits'
import { encodeCanvas, type OutMime } from './imagePixels'
import { parseSvg } from './svgOptimize'

export type SvgSource = {
  /** Well-formed text with a size and a view box, so every browser draws it the same. */
  text: string
  width: number
  height: number
  /** Pictures and fonts kept at another address. A picture of the SVG cannot show them. */
  linked: boolean
}

const UNITS: Record<string, number> = {
  px: 1,
  pt: 4 / 3,
  pc: 16,
  mm: 96 / 25.4,
  cm: 96 / 2.54,
  in: 96,
  em: 16,
  rem: 16,
}

/** "24", "1.5in" or "210mm" in pixels. Null for a percentage or nothing. */
export function svgLength(text: string | null): number | null {
  const parts = /^\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)\s*([a-z]*)\s*$/i.exec(text ?? '')
  const unit = parts && (parts[2] ? UNITS[parts[2].toLowerCase()] : 1)
  const value = parts && unit ? Number(parts[1]) * unit : 0
  return value > 0 && Number.isFinite(value) ? value : null
}

export function readSvg(text: string): SvgSource {
  let source = text.replace(/^\uFEFF/, '').trim()
  // An SVG copied out of a web page often lacks these.
  const start = source.search(/<svg[\s>]/)
  if (start < 0) throw new Error('The file does not start with an <svg> element.')
  const tag = source.slice(start, source.indexOf('>', start) + 1)
  let fixed = tag
  if (!/\sxmlns\s*=/.test(fixed)) fixed = fixed.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"')
  if (/xlink:/.test(source) && !/xmlns:xlink/.test(source))
    fixed = fixed.replace('<svg', '<svg xmlns:xlink="http://www.w3.org/1999/xlink"')
  source = source.replace(tag, () => fixed)
  const doc = parseSvg(source)
  const root = doc.documentElement
  const box = (root.getAttribute('viewBox') ?? '')
    .trim()
    .split(/[\s,]+/)
    .map(Number)
  const hasBox = box.length === 4 && box.every(Number.isFinite) && box[2] > 0 && box[3] > 0
  let width = svgLength(root.getAttribute('width'))
  let height = svgLength(root.getAttribute('height'))
  if (hasBox) {
    if (width && !height) height = (width * box[3]) / box[2]
    else if (height && !width) width = (height * box[2]) / box[3]
    else if (!width || !height) [width, height] = [box[2], box[3]]
  } else {
    // 300 by 150 is what browsers take when a file says nothing.
    width ??= 300
    height ??= 150
    root.setAttribute('viewBox', `0 0 ${width} ${height}`)
  }
  root.setAttribute('width', String(width))
  root.setAttribute('height', String(height))
  const linked = [...root.getElementsByTagName('*')].some(
    (el) =>
      (/^(image|use|feImage)$/.test(el.localName) &&
        /^(?!data:|#)\S/i.test((el.getAttribute('href') ?? el.getAttribute('xlink:href') ?? '').trim())) ||
      (el.localName === 'style' && /@import|url\(\s*['"]?(?!data:|#)[a-z./]/i.test(el.textContent ?? '')),
  )
  return { text: new XMLSerializer().serializeToString(doc), width: width!, height: height!, linked }
}

/** Reads a file, also the compressed kind that ends in .svgz. */
export async function openSvg(file: Blob): Promise<SvgSource> {
  const head = new Uint8Array(await file.slice(0, 2).arrayBuffer())
  if (head[0] === 0x1f && head[1] === 0x8b)
    return readSvg(await new Response(file.stream().pipeThrough(new DecompressionStream('gzip'))).text())
  return readSvg(await file.text())
}

export type SizeBy = 'width' | 'height'
export const LARGEST_SIDE = CANVAS_SAFE_MAX

/** Both sides in whole pixels. Neither is ever longer than the largest picture a browser can draw. */
export function sizeFor(source: { width: number; height: number }, by: SizeBy, pixels: number) {
  const wanted = pixels / source[by]
  const scale = Math.min(wanted, LARGEST_SIDE / Math.max(source.width, source.height))
  return {
    width: Math.max(1, Math.round(source.width * scale)),
    height: Math.max(1, Math.round(source.height * scale)),
    /** The other side would have been too long. */
    limited: scale < wanted * 0.9999,
  }
}

/** "16, 32 64px" as numbers, each once, in the order they were typed. */
export function readSizes(text: string): { sizes: number[]; wrong: string[] } {
  const sizes: number[] = []
  const wrong: string[] = []
  for (const part of text.split(/[\s,;、،]+/).filter(Boolean)) {
    const digits = part.replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x966))
    const value = /^\d+(px)?$/i.test(digits) ? parseInt(digits, 10) : 0
    if (value < 1 || value > LARGEST_SIDE) wrong.push(part)
    else if (!sizes.includes(value)) sizes.push(value)
  }
  return { sizes, wrong }
}

async function loadPicture(text: string): Promise<HTMLImageElement> {
  const image = new Image()
  // Chrome locks a canvas that shows HTML inside an SVG, unless the SVG is in the address itself.
  const inline = /<foreignObject/i.test(text)
  const url = inline
    ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`
    : URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' }))
  try {
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve()
      image.onerror = () => reject(new Error('This SVG could not be drawn.'))
      image.src = url
    })
    // Safari says it is loaded before the pictures inside are.
    await image.decode?.().catch(() => undefined)
    return image
  } finally {
    if (!inline) URL.revokeObjectURL(url)
  }
}

export async function drawSvg(
  source: SvgSource,
  width: number,
  height: number,
  background: string | null,
): Promise<HTMLCanvasElement> {
  const doc = parseSvg(source.text)
  doc.documentElement.setAttribute('width', String(width))
  doc.documentElement.setAttribute('height', String(height))
  const image = await loadPicture(new XMLSerializer().serializeToString(doc))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas is unavailable.')
  // A canvas too large for the browser stays empty without any error, so one pixel is tried first.
  ctx.fillStyle = '#000000'
  ctx.fillRect(width - 1, height - 1, 1, 1)
  if (ctx.getImageData(width - 1, height - 1, 1, 1).data[3] === 0) throw new Error(TOO_LARGE)
  ctx.clearRect(0, 0, width, height)
  if (background) {
    ctx.fillStyle = background
    ctx.fillRect(0, 0, width, height)
  }
  ctx.drawImage(image, 0, 0, width, height)
  return canvas
}
export const TOO_LARGE = 'too-large'
export const NO_WEBP = 'no-webp'

export async function svgToPicture(
  source: SvgSource,
  width: number,
  height: number,
  mime: OutMime,
  background: string | null,
): Promise<Blob> {
  const canvas = await drawSvg(source, width, height, mime === 'image/jpeg' ? (background ?? '#ffffff') : background)
  const blob = await encodeCanvas(canvas, mime, 0.92)
  canvas.width = canvas.height = 0
  // Safari gives a PNG when it is asked for a WebP.
  if (blob.type !== mime) throw new Error(NO_WEBP)
  return blob
}
