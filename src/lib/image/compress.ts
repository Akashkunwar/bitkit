import { computeTargetSize, nextQualityBounds, scaleRect, type DrawRect, type SizeOptions } from './size'
import { stageDownscale, CANVAS_SAFE_MAX } from './limits'
import { context2d, drawSmooth, newCanvas } from './resample'
import { hasPalette, packPng } from './pngPack'
import { withDpi, withFiller } from './fileMarks'
import { isAnimated } from './animated'
import { isHeicLike } from './formatHint'
import { heifKind } from '../exifBoxes'
import { stripHeif } from '../heifStrip'
import { stripLossless } from '../exifStrip'

export type EncodeMime = 'image/jpeg' | 'image/webp' | 'image/png'

/** How a byte cap is applied. PNG has fewer colours instead of a quality, and then fewer pixels. */
export function compressPlan(mime: EncodeMime, maxBytes?: number): { qualityBisect: boolean; downscale: boolean } {
  if (!maxBytes) return { qualityBisect: false, downscale: false }
  return { qualityBisect: mime !== 'image/png', downscale: true }
}

export type CompressOptions = SizeOptions & {
  mime?: EncodeMime
  quality?: number
  /** For PNG: at most this many colours, 256 or fewer. Left out, every colour stays. */
  colours?: number
  maxBytes?: number
  /** Some forms refuse a file that is too small. Reached with quality first, then with an empty comment. */
  minBytes?: number
  /** Dots per inch to write into the file. */
  dpi?: number
  background?: string
  /** Hand back the original picture, minus its tags, when encoding it again would only make it bigger. */
  neverGrow?: boolean
  /** False keeps the pixel size, and the file may then stay over the limit. */
  cutPixels?: boolean
}

export type CompressResult = {
  /** Its type is the format really produced, which can differ from the one asked for. */
  blob: Blob
  width: number
  height: number
  quality: number
  withinLimit: boolean
  /** Set when the original was kept: how big the encoded version would have been. */
  keptOver?: number
  /** The size before pixels were given up to meet the limit. */
  cutFrom?: { width: number; height: number }
  /** For a PNG with fewer colours than the original: how many it was allowed. */
  colours?: number
  /** The format asked for, when this browser cannot make it. */
  instead?: EncodeMime
  /** Only the first picture of an animation was kept. */
  stopped?: boolean
  /** Bytes of empty comment, added to reach the smallest size. */
  filler?: number
  /** Still smaller than the smallest size asked for. */
  tooSmall?: boolean
  /** The format has no place for the dots per inch. */
  noDpi?: boolean
  /** Which part of the original this shows, and where. */
  rect?: DrawRect
}

/** Lowest quality used just to stay under the original's size. Below this, damage is easy to see. */
const LOWEST_MATCH_QUALITY = 0.5
const LOWEST_QUALITY = 0.32

type BitmapLike = ImageBitmap | HTMLImageElement | OffscreenCanvas | HTMLCanvasElement

async function decodeNative(file: Blob): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(file, { imageOrientation: 'from-image' })
    } catch {
      try {
        return await createImageBitmap(file)
      } catch {
        // fall through to <img>
      }
    }
  }
  return loadHtmlImage(file)
}

/** Phones and chat apps often save a HEIC photo under a .jpg name, so the bytes are checked too. */
async function isHeic(file: Blob): Promise<boolean> {
  return isHeicLike(file) || heifKind(new Uint8Array(await file.slice(0, 256).arrayBuffer())) === 'HEIC'
}

export async function decodeImage(file: Blob): Promise<ImageBitmap | HTMLImageElement> {
  try {
    return await decodeNative(file)
  } catch (err) {
    if (!(await isHeic(file))) throw err instanceof Error ? err : new Error('Could not decode this image.')
    try {
      const { decodeHeic } = await import('../heic')
      return await decodeHeic(file)
    } catch (heicErr) {
      const detail = heicErr instanceof Error ? heicErr.message : ''
      throw new Error(detail ? `Could not decode this HEIC file. ${detail}` : 'Could not decode this HEIC file.')
    }
  }
}

function loadHtmlImage(file: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      resolve(img)
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('Could not decode this image in the browser.'))
    }
    img.src = url
  })
}

function sourceSize(source: BitmapLike): { width: number; height: number } {
  if ('naturalWidth' in source && source.naturalWidth) {
    return { width: source.naturalWidth, height: source.naturalHeight }
  }
  return { width: source.width, height: source.height }
}

type Canvas = HTMLCanvasElement | OffscreenCanvas

async function canvasToBlob(canvas: Canvas, mime: EncodeMime, quality: number): Promise<Blob> {
  if ('convertToBlob' in canvas) return canvas.convertToBlob({ type: mime, quality })
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Encoding failed.'))), mime, quality)
  })
}

/** The browser's own PNG encoder is the way out when it will not show us the pixels. */
async function toPng(canvas: Canvas, colours?: number): Promise<{ blob: Blob; colours?: number }> {
  try {
    const { width, height } = canvas
    const { data } = context2d(canvas).getImageData(0, 0, width, height)
    const png = packPng({ data, width, height }, colours)
    return { blob: asBlob(png, 'image/png'), colours: hasPalette(png) ? colours : undefined }
  } catch {
    return { blob: await canvasToBlob(canvas, 'image/png', 1) }
  }
}

const asBlob = (bytes: Uint8Array, type: string) => new Blob([bytes.slice().buffer as ArrayBuffer], { type })

/** Safari has no WebP encoder: it hands back a PNG and says nothing. */
async function canMake(mime: EncodeMime): Promise<boolean> {
  if (mime !== 'image/webp') return true
  const probe = newCanvas(1, 1)
  context2d(probe).fillRect(0, 0, 1, 1)
  return (await canvasToBlob(probe, mime, 0.8)).type === mime
}

function seeThrough(canvas: Canvas): boolean {
  try {
    const { data } = context2d(canvas).getImageData(0, 0, canvas.width, canvas.height)
    for (let i = 3; i < data.length; i += 4) if (data[i] < 255) return true
    return false
  } catch {
    return true
  }
}

function paint(source: BitmapLike, rect: DrawRect, background?: string): Canvas {
  const canvas = newCanvas(rect.width, rect.height)
  const ctx = context2d(canvas)
  if (background) {
    ctx.fillStyle = background
    ctx.fillRect(0, 0, rect.width, rect.height)
  }
  drawSmooth(
    ctx,
    source as CanvasImageSource,
    { x: rect.sx, y: rect.sy, width: rect.sw, height: rect.sh },
    { x: rect.dx, y: rect.dy, width: rect.dw, height: rect.dh },
  )
  return canvas
}

function safeRect(source: { width: number; height: number }, options: SizeOptions): DrawRect {
  const rect = computeTargetSize(source.width, source.height, options)
  const staged = stageDownscale(rect.width, rect.height, CANVAS_SAFE_MAX)
  return staged.width === rect.width && staged.height === rect.height
    ? rect
    : scaleRect(rect, staged.width / rect.width)
}

/** The original without its tags, when it already meets every limit that was asked for. */
async function reusableOriginal(bytes: Uint8Array, resized: boolean, maxBytes?: number): Promise<Blob | null> {
  if (resized) return null
  let clean: { bytes: Uint8Array; mime: string } | null = stripLossless(bytes)
  if (!clean && heifKind(bytes) === 'AVIF') {
    const same = stripHeif(bytes)
    if (same) clean = { bytes: same, mime: 'image/avif' }
    else {
      // One built in a way we cannot clean is only reused when there is nothing to clean.
      const { readMetadata } = await import('../exif')
      const meta = await readMetadata(new Blob([bytes as Uint8Array<ArrayBuffer>]))
      if (!meta.tagCount && !meta.extraBytes && meta.gpsState === 'none') clean = { bytes, mime: 'image/avif' }
    }
  }
  if (!clean || (maxBytes && clean.bytes.length > maxBytes)) return null
  return asBlob(clean.bytes, clean.mime)
}

/** `decoded` spares a second decode when somebody else had to do it. It is closed here. */
export async function compressImage(
  file: Blob,
  options: CompressOptions = {},
  decoded?: ImageBitmap,
): Promise<CompressResult> {
  const source = decoded ?? (await decodeImage(file))
  try {
    const bytes = new Uint8Array(await file.arrayBuffer())
    const made = await smallest(file, bytes, source, options)
    if (made.keptOver === undefined && isAnimated(bytes)) made.stopped = true
    return await finish(made, options)
  } finally {
    if ('close' in source) source.close()
  }
}

async function smallest(
  file: Blob,
  bytes: Uint8Array,
  source: BitmapLike,
  options: CompressOptions,
): Promise<CompressResult> {
  let mime: EncodeMime = options.mime ?? (options.maxBytes ? 'image/jpeg' : 'image/png')
  const native = sourceSize(source)
  const rect = safeRect(native, options)
  const resized = rect.width !== native.width || rect.height !== native.height
  const enlarged = rect.width * rect.height > native.width * native.height
  const original = options.neverGrow ? await reusableOriginal(bytes, resized, options.maxBytes) : null

  let canvas = paint(source, rect, mime === 'image/jpeg' ? (options.background ?? '#ffffff') : options.background)
  let instead: EncodeMime | undefined
  if (!(await canMake(mime))) {
    instead = mime
    mime = seeThrough(canvas) ? 'image/png' : 'image/jpeg'
    if (mime === 'image/jpeg') canvas = paint(source, rect, '#ffffff')
  }

  const job: Job = { source, rect, canvas, mime, options }
  const result: CompressResult = { ...(await encode(job, original?.size)), instead }
  if (original && result.blob.size >= original.size) {
    return { blob: original, ...native, quality: 1, withinLimit: true, keptOver: result.blob.size, rect }
  }
  if (!options.neverGrow || result.blob.size < file.size || enlarged || mime === 'image/png') return result
  const maxBytes = Math.min(options.maxBytes ?? Infinity, file.size - 1)
  const smaller = await encode({ ...job, options: { ...options, maxBytes } }, undefined, true)
  return smaller.withinLimit ? { ...smaller, instead } : result
}

/** The smallest size a form accepts, and the print size. Neither touches a pixel. */
async function finish(result: CompressResult, options: CompressOptions): Promise<CompressResult> {
  const { dpi, minBytes = 0 } = options
  if (!dpi && result.blob.size >= minBytes) return result
  const type = result.blob.type
  let bytes = new Uint8Array(await result.blob.arrayBuffer()) as Uint8Array
  let { filler, tooSmall, noDpi } = result
  if (dpi) {
    const marked = withDpi(bytes, dpi)
    if (marked) bytes = marked
    else noDpi = true
  }
  if (bytes.length < minBytes) {
    const before = bytes.length
    const filled = withFiller(bytes, minBytes)
    if (filled) {
      bytes = filled
      filler = bytes.length - before
    } else tooSmall = true
  }
  const withinLimit = result.withinLimit && bytes.length <= (options.maxBytes ?? Infinity)
  return { ...result, blob: asBlob(bytes, type), filler, tooSmall, noDpi, withinLimit }
}

type Job = { source: BitmapLike; rect: DrawRect; canvas: Canvas; mime: EncodeMime; options: CompressOptions }

const encode = (job: Job, stopAt?: number, qualityOnly = false): Promise<CompressResult> =>
  job.mime === 'image/png' ? encodePng(job, stopAt) : encodeLossy(job, stopAt, qualityOnly)

/** How much smaller each side should be for the file to shrink from `size` to `limit`. */
const cutBy = (limit: number, size: number) => Math.min(0.92, Math.sqrt(limit / size) * 0.96)

/** Gives up pixels, always starting from the original, until the file fits. */
async function cutUntilItFits(
  job: Job,
  size: number,
  limit: number,
  encodeAt: (canvas: Canvas) => Promise<Blob>,
): Promise<{ blob: Blob; rect: DrawRect }> {
  const { source, mime, options } = job
  const background = mime === 'image/jpeg' ? (options.background ?? '#ffffff') : options.background
  let scale = 1
  let rect = job.rect
  let blob: Blob | null = null
  for (let round = 0; round < 24; round += 1) {
    scale *= cutBy(limit, blob?.size ?? size)
    rect = scaleRect(job.rect, scale)
    blob = await encodeAt(paint(source, rect, background))
    if (blob.size <= limit || (rect.width === 1 && rect.height === 1)) break
  }
  return { blob: blob!, rect }
}

const FEWER_COLOURS = [256, 128, 64, 32, 16]
/** With pixels going as well, this many colours keep a small picture recognisable. */
const COLOURS_WHEN_CUT = 64

async function encodePng({ source, rect, canvas, mime, options }: Job, stopAt?: number): Promise<CompressResult> {
  const { maxBytes, colours: asked } = options
  const size = { width: rect.width, height: rect.height }
  const made = ({ blob, colours }: { blob: Blob; colours?: number }): CompressResult => ({
    blob,
    ...size,
    quality: 1,
    colours,
    rect,
    withinLimit: !maxBytes || blob.size <= maxBytes,
  })
  const whole = made(await toPng(canvas, asked))
  let best = whole
  if (best.withinLimit || !maxBytes || (stopAt !== undefined && best.blob.size >= stopAt && asked)) return best

  // Fewer colours go first: a photo loses far less that way than by losing pixels.
  for (const colours of FEWER_COLOURS) {
    if (asked && colours >= asked) continue
    const next = made(await toPng(canvas, colours))
    if (next.withinLimit) return next
    // Over the limit either way, so the one that looks best of the smaller ones is kept.
    if (best === whole && next.blob.size < whole.blob.size) best = next
    if (next.blob.size * 0.3 > maxBytes) break
  }
  if (options.cutPixels === false) return best

  const colours = Math.min(asked ?? COLOURS_WHEN_CUT, COLOURS_WHEN_CUT)
  const cut = await cutUntilItFits(
    { source, rect, canvas, mime, options },
    best.blob.size,
    maxBytes,
    async (small) => (await toPng(small, colours)).blob,
  )
  return {
    ...made({ blob: cut.blob, colours }),
    width: cut.rect.width,
    height: cut.rect.height,
    rect: cut.rect,
    cutFrom: size,
  }
}

/**
 * Encodes once, then trades quality and finally pixels for bytes. `stopAt`
 * ends the search early once the first encode is no smaller than it.
 */
async function encodeLossy(job: Job, stopAt?: number, qualityOnly = false): Promise<CompressResult> {
  const { rect, canvas, mime, options } = job
  const { maxBytes, minBytes = 0 } = options
  const size = { width: rect.width, height: rect.height }
  let quality = options.quality ?? (maxBytes ? 0.95 : 0.92)
  let blob = await canvasToBlob(canvas, mime, quality)
  const done = (): CompressResult => ({
    blob,
    ...size,
    quality,
    rect,
    withinLimit: !maxBytes || blob.size <= maxBytes,
  })
  if (stopAt !== undefined && blob.size >= stopAt) return done()

  // Room is left up to the smallest size a form takes, so the picture can have it.
  if (blob.size < minBytes && quality < 1) {
    const full = await canvasToBlob(canvas, mime, 1)
    if (full.size <= (maxBytes ?? Infinity)) {
      blob = full
      quality = 1
    } else {
      let [low, high] = [quality, 1]
      for (let i = 0; i < 6; i += 1) {
        const middle = (low + high) / 2
        const next = await canvasToBlob(canvas, mime, middle)
        if (next.size > maxBytes!) high = middle
        else {
          low = middle
          blob = next
          quality = middle
        }
      }
    }
    return done()
  }
  if (!maxBytes || blob.size <= maxBytes) return done()

  let low = qualityOnly ? LOWEST_MATCH_QUALITY : LOWEST_QUALITY
  let high = quality
  let best: { blob: Blob; quality: number } | null = null
  for (let i = 0; i < 8; i += 1) {
    const next = nextQualityBounds(low, high, quality, blob.size, maxBytes)
    low = next.low
    high = next.high
    quality = next.quality
    blob = await canvasToBlob(canvas, mime, quality)
    if (blob.size <= maxBytes && (!best || quality > best.quality)) best = { blob, quality }
  }
  if (best) {
    blob = best.blob
    quality = best.quality
  }
  if (blob.size <= maxBytes || qualityOnly || options.cutPixels === false) return done()

  quality = Math.max(0.45, quality)
  const cut = await cutUntilItFits(job, blob.size, maxBytes, (small) => canvasToBlob(small, mime, quality))
  return {
    blob: cut.blob,
    width: cut.rect.width,
    height: cut.rect.height,
    quality,
    rect: cut.rect,
    cutFrom: size,
    withinLimit: cut.blob.size <= maxBytes,
  }
}
