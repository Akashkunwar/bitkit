import { decodeImage } from '../../lib/image/compress'
import { fontStack } from '../../lib/canvasPaint'
import { captionsAt, placeImage, type Beat, type Caption, type GifFit, type Size } from '../../lib/gifMaker'
import { fitText } from '../../lib/socialImage'
import { parseColour } from '../../lib/colourText'
import { relativeLuminance } from '../../lib/contrast'

export type Look = {
  fit: GifFit
  background: string
  transparent: boolean
  /** Letter size in hundredths of the shorter side. */
  captionSize: number
  captionColor: string
  captionEdge: boolean
}

export type Picture = Size & { image: CanvasImageSource }

function drawWords(ctx: CanvasRenderingContext2D, size: Size, look: Look, captions: Caption[], frame: number): void {
  const { width, height } = size
  const pad = Math.min(width, height) * 0.04
  const most = (Math.min(width, height) * look.captionSize) / 100
  const font = (px: number) => `700 ${px}px ${fontStack('sans')}`
  for (const { place, text } of captionsAt(captions, frame)) {
    // Letters with marks above and below need more room between the lines.
    const lineHeight = /[\u0900-\u0dff]/.test(text) ? 1.4 : 1.2
    const fit = fitText(
      text,
      width - pad * 2,
      height * 0.6,
      (words, px) => {
        ctx.font = font(px)
        return ctx.measureText(words).width
      },
      { max: Math.max(4, most), min: Math.max(4, most / 4), lineHeight },
    )
    const step = fit.size * lineHeight
    let y =
      place === 'top' ? pad : place === 'bottom' ? height - pad - fit.height : Math.max(pad, (height - fit.height) / 2)
    ctx.font = font(fit.size)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.lineJoin = 'round'
    ctx.lineWidth = fit.size / 5
    const colour = parseColour(look.captionColor)
    ctx.strokeStyle = colour && relativeLuminance(colour) < 0.3 ? '#ffffff' : '#000000'
    ctx.fillStyle = look.captionColor
    for (const line of fit.lines) {
      if (look.captionEdge) ctx.strokeText(line, width / 2, y + step / 2)
      ctx.fillText(line, width / 2, y + step / 2)
      y += step
    }
  }
}

function drawFrame(
  ctx: CanvasRenderingContext2D,
  size: Size,
  look: Look,
  captions: Caption[],
  frame: number,
  picture: Picture | null,
): void {
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'source-over'
  ctx.clearRect(0, 0, size.width, size.height)
  if (!look.transparent) {
    ctx.fillStyle = look.background
    ctx.fillRect(0, 0, size.width, size.height)
  }
  if (picture) {
    const at = placeImage(picture, size, look.fit)
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(picture.image, at.x, at.y, at.width, at.height)
  }
  drawWords(ctx, size, look, captions, frame)
}

/** Paints one moment. `spare` is a second canvas, needed while one frame fades into another. */
export function paintBeat(
  ctx: CanvasRenderingContext2D,
  spare: HTMLCanvasElement,
  size: Size,
  look: Look,
  captions: Caption[],
  beat: Beat,
  pictures: [now: Picture | null, next: Picture | null],
): void {
  drawFrame(ctx, size, look, captions, beat.at, pictures[0])
  if (!beat.mix) return
  if (spare.width !== size.width || spare.height !== size.height) {
    spare.width = size.width
    spare.height = size.height
  }
  const other = spare.getContext('2d')
  if (!other) return
  drawFrame(other, size, look, captions, beat.to, pictures[1])
  if (look.transparent) {
    // Take away part of this frame, then add the same part of the next.
    ctx.globalCompositeOperation = 'destination-in'
    ctx.globalAlpha = 1 - beat.mix
    ctx.fillStyle = '#000000'
    ctx.fillRect(0, 0, size.width, size.height)
    ctx.globalCompositeOperation = 'lighter'
  }
  ctx.globalAlpha = beat.mix
  ctx.drawImage(spare, 0, 0)
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'source-over'
}

/** Full-size pictures kept open at once. A fade needs two. */
const OPEN = 3

/** Draws moments at full size from the files. Call `close` when done. */
export function painter(files: File[], size: Size, look: Look, captions: Caption[]) {
  const canvas = document.createElement('canvas')
  canvas.width = size.width
  canvas.height = size.height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  const spare = document.createElement('canvas')
  const open = new Map<number, Picture>()
  const shut = (at: number) => {
    const image = open.get(at)?.image
    if (image instanceof ImageBitmap) image.close()
    open.delete(at)
  }
  const pictureAt = async (at: number): Promise<Picture> => {
    let picture = open.get(at)
    if (!picture) {
      const image = await decodeImage(files[at])
      const natural = image instanceof HTMLImageElement
      picture = {
        image,
        width: natural ? image.naturalWidth : image.width,
        height: natural ? image.naturalHeight : image.height,
      }
    }
    open.delete(at)
    open.set(at, picture)
    if (open.size > OPEN) shut([...open.keys()][0])
    return picture
  }
  return {
    async draw(beat: Beat): Promise<Uint8ClampedArray> {
      if (!ctx) throw new Error('')
      const now = await pictureAt(beat.at)
      paintBeat(ctx, spare, size, look, captions, beat, [now, beat.mix ? await pictureAt(beat.to) : null])
      return ctx.getImageData(0, 0, size.width, size.height).data
    },
    close() {
      for (const at of [...open.keys()]) shut(at)
      canvas.width = canvas.height = spare.width = spare.height = 0
    },
  }
}
