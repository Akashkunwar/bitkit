/** Pictures and signatures on their way onto a PDF page. */
import { clearPaper, hasClearParts, inkBox } from './signatureInk'

export type Picture = { dataUrl: string; width: number; height: number }

/** Sharp enough for a full printed page, and still quick on a phone. */
const LARGEST = 2400
const LARGEST_SIGNATURE = 900

async function draw(file: Blob, largest: number): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(file)
  try {
    // An image element turns photos the right way up by itself.
    const image = new Image()
    image.src = url
    await image.decode()
    const [w, h] = [image.naturalWidth || 600, image.naturalHeight || 600]
    const scale = Math.min(1, largest / Math.max(w, h))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(w * scale))
    canvas.height = Math.max(1, Math.round(h * scale))
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new Error('Canvas is unavailable.')
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
    return canvas
  } finally {
    URL.revokeObjectURL(url)
  }
}

const pixelsOf = (canvas: HTMLCanvasElement) =>
  canvas.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, canvas.width, canvas.height)

/** Any picture the browser can open. See-through parts stay see-through. */
export async function readPicture(file: Blob): Promise<Picture> {
  const canvas = await draw(file, LARGEST)
  const clear = file.type !== 'image/jpeg' && hasAnyClear(canvas)
  const dataUrl = clear ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.92)
  return { dataUrl, width: canvas.width, height: canvas.height }
}

function hasAnyClear(canvas: HTMLCanvasElement): boolean {
  const { data } = pixelsOf(canvas)
  for (let i = 3; i < data.length; i += 4) if (data[i] < 255) return true
  return false
}

/** The canvas without the empty space around the ink. Null when nothing is drawn on it. */
export function trimmed(canvas: HTMLCanvasElement): Picture | null {
  const box = inkBox(pixelsOf(canvas))
  if (!box) return null
  const out = document.createElement('canvas')
  out.width = box.w
  out.height = box.h
  out.getContext('2d')!.drawImage(canvas, box.x, box.y, box.w, box.h, 0, 0, box.w, box.h)
  return { dataUrl: out.toDataURL('image/png'), width: box.w, height: box.h }
}

/** A photo or scan of a signature. Null when no ink stands out from the paper. */
export async function readSignature(file: Blob, removePaper: boolean): Promise<Picture | null> {
  const canvas = await draw(file, LARGEST_SIGNATURE)
  const pixels = pixelsOf(canvas)
  if (removePaper && !hasClearParts(pixels)) {
    if (!clearPaper(pixels)) return null
    canvas.getContext('2d')!.putImageData(pixels, 0, 0)
  }
  return trimmed(canvas)
}
