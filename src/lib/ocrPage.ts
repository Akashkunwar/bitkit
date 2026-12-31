/** Reads a page that may lie on its side, stand on its head or lean, which the engine itself cannot do. */
import { encodeCanvas } from './imagePixels'
import { readPicture, type OcrOptions, type OcrReading } from './ocr'
import { findTilt, greyOf } from './pageTilt'

/** How a page has to be turned to stand upright: quarter turns clockwise, then back by its tilt in degrees. */
export type Upright = { turn: number; tilt: number }

export type PageReading = OcrReading & Upright & { width: number; height: number }

/** A lean this small moves the corners by less than their margin, so the page keeps its size. */
const KEEPS_SIZE = 1

export function uprightSize(width: number, height: number, { turn, tilt }: Upright): { width: number; height: number } {
  const [w, h] = turn % 2 ? [height, width] : [width, height]
  if (Math.abs(tilt) <= KEEPS_SIZE) return { width: w, height: h }
  const angle = (Math.abs(tilt) * Math.PI) / 180
  return {
    width: w * Math.cos(angle) + h * Math.sin(angle),
    height: h * Math.cos(angle) + w * Math.sin(angle),
  }
}

function newCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width))
  canvas.height = Math.max(1, Math.round(height))
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('Canvas is unavailable.')
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.imageSmoothingQuality = 'high'
  return [canvas, ctx]
}

/** The same picture upright, on white, at `scale` times its size. */
export function uprightCanvas(source: HTMLCanvasElement, upright: Upright, scale = 1): HTMLCanvasElement {
  const size = uprightSize(source.width, source.height, upright)
  const [canvas, ctx] = newCanvas(size.width * scale, size.height * scale)
  ctx.translate(canvas.width / 2, canvas.height / 2)
  ctx.rotate(((upright.turn * 90 - upright.tilt) * Math.PI) / 180)
  ctx.drawImage(
    source,
    (-source.width * scale) / 2,
    (-source.height * scale) / 2,
    source.width * scale,
    source.height * scale,
  )
  return canvas
}

function lookAt(source: HTMLCanvasElement) {
  const small = uprightCanvas(source, { turn: 0, tilt: 0 }, Math.min(1, 1000 / Math.max(source.width, source.height)))
  const { width, height } = small
  const { data } = small.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, width, height)
  small.width = 0
  return findTilt(greyOf(data, width, height))
}

/** Text is easiest to read at about 300 dots an inch. Small screenshots are enlarged. */
const readingScale = (width: number, height: number) => (Math.max(width, height) < 1500 ? 2 : 1)

/** How much of the page made sense: long, certain words count most. */
const sense = ({ words }: OcrReading) =>
  words.reduce((sum, { text, confidence }) => sum + ([...text].length > 1 ? text.length * confidence : 0), 0)

const certain = ({ words, confidence }: OcrReading) => words.length > 2 && confidence >= 65

export type PageOptions = OcrOptions & {
  /** Turn pages that lie on their side or stand on their head. */
  autoTurn: boolean
  /** Put pages that lean straight. */
  straighten: boolean
}

export async function readPage(
  source: HTMLCanvasElement,
  { autoTurn, straighten, ...options }: PageOptions,
): Promise<PageReading> {
  const look = autoTurn || straighten ? lookAt(source) : null
  const lean = straighten && look ? look.degrees : 0

  const read = async (turn: number, { share = 1, tilt = lean } = {}): Promise<PageReading> => {
    const upright = { turn, tilt }
    const { width, height } = uprightSize(source.width, source.height, upright)
    const scale = readingScale(source.width, source.height) * share
    const canvas = uprightCanvas(source, upright, scale)
    const picture = await encodeCanvas(canvas, 'image/png')
    canvas.width = 0
    const { text, confidence, words, sideways } = await readPicture(picture, options)
    return {
      ...upright,
      sideways,
      text,
      confidence,
      words: words.map((word) => ({
        ...word,
        x: word.x / scale,
        y: word.y / scale,
        width: word.width / scale,
        height: word.height / scale,
      })),
      width,
      height,
    }
  }

  const found = await readUpright()
  // A picture has edges that look like lines. Without words there is no reason to touch it.
  if (found.words.length < 3) return found.turn || found.tilt ? read(0, { tilt: 0 }) : found
  if (!found.tilt || certain(found)) return found
  const level = await read(found.turn, { tilt: 0 })
  return sense(level) > sense(found) ? level : found

  async function readUpright(): Promise<PageReading> {
    if (!autoTurn || !look) return read(0)
    // Which way up it is takes a few looks, on a smaller copy.
    const share = Math.min(
      1,
      1500 / (Math.max(source.width, source.height) * readingScale(source.width, source.height)),
    )
    const upright = look.sideways ? null : await read(0)
    if (upright && certain(upright) && !upright.sideways) return upright
    // The lines say whether the page lies on its side, but the edges of a photo can look like lines as well. The engine
    // knows better: it reads lines that run down the page, and says so.
    const likely = upright?.sideways || look.sideways ? [1, 3, 0, 2] : [2, 1, 3, 0]
    let best = { turn: 0, sense: 0 }
    for (const turn of likely) {
      const reading = await read(turn, { share })
      if (reading.sideways) continue
      if (sense(reading) > best.sense) best = { turn, sense: sense(reading) }
      if (certain(reading) && reading.confidence >= 80) break
    }
    if (upright && (!best.sense || best.turn === 0)) return upright
    const found = await read(best.turn)
    return !upright || upright.sideways || sense(found) > sense(upright) * 1.2 ? found : upright
  }
}
