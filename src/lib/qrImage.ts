import { splitLetters } from './textCount'

/** Turning a QR drawing into files, and pictures into logos. */

function sizeOf(svg: string): { width: number; height: number } {
  const box = /viewBox="0 0 ([0-9.]+) ([0-9.]+)"/.exec(svg)
  return box ? { width: Number(box[1]), height: Number(box[2]) } : { width: 1, height: 1 }
}

const escapeXml = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Letters as wide as M count for more than half their height. A rough measure keeps the text inside on any font. */
const LETTER = 0.62

/** A line of text under the code, such as "Table 4". Long text gets smaller, then shorter. */
export function withCaption(svg: string, caption: string, ink: string, paper: string | null): string {
  // XML has no way to write control characters.
  // eslint-disable-next-line no-control-regex
  const text = caption.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim()
  if (!text) return svg
  const { width, height } = sizeOf(svg)
  const room = width * 0.92
  let letters = splitLetters(text)
  const largest = width * 0.1
  const smallest = width * 0.05
  const size = Math.max(smallest, Math.min(largest, room / (letters.length * LETTER)))
  const most = Math.floor(room / (size * LETTER))
  if (letters.length > most) letters = [...letters.slice(0, most - 1), '…']
  const strip = largest * 1.6
  const total = height + strip
  const back = paper ? `<rect y="${n(height)}" width="${n(width)}" height="${n(strip)}" fill="${paper}"/>` : ''
  const label = `<text x="${n(width / 2)}" y="${n(height + strip * 0.36)}" dominant-baseline="middle" text-anchor="middle" font-family="system-ui, -apple-system, 'Segoe UI', Roboto, 'Noto Sans', 'Noto Sans Devanagari', sans-serif" font-weight="600" font-size="${n(size)}" fill="${ink}">${escapeXml(letters.join(''))}</text>`
  return svg
    .replace(/viewBox="[^"]*"/, `viewBox="0 0 ${n(width)} ${n(total)}"`)
    .replace(/<\/svg>$/, `${back}${label}</svg>`)
}

const n = (value: number) => String(Math.round(value * 100) / 100)

export const svgBlob = (svg: string) => new Blob([svg], { type: 'image/svg+xml' })

/** For an `<img>`. Two drawings in the page itself would share the id of their colours. */
export const svgUrl = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`

/** `size` is the width in pixels. */
export function svgToPng(svg: string, size: number): Promise<Blob> {
  const { width, height } = sizeOf(svg)
  const tall = Math.round((size * height) / width)
  return new Promise((resolve, reject) => {
    // Firefox draws nothing when a drawing does not say how large it is.
    const url = URL.createObjectURL(svgBlob(svg.replace('<svg ', `<svg width="${size}" height="${tall}" `)))
    const image = new Image()
    const finish = (blob: Blob | null) => {
      URL.revokeObjectURL(url)
      if (blob) resolve(blob)
      else reject(new Error('Could not draw the QR code.'))
    }
    image.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = size
      canvas.height = tall
      const ctx = canvas.getContext('2d')
      if (!ctx) return finish(null)
      ctx.drawImage(image, 0, 0, size, tall)
      canvas.toBlob(finish, 'image/png')
    }
    image.onerror = () => finish(null)
    image.src = url
  })
}

/** A logo saved with a design must stay small. */
const LOGO_SIDE = 480
export const isLogo = (value: string) =>
  value === '' || (value.length < 2_000_000 && /^data:image\/(png|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(value))

/** Logos exported on a solid black field read as a black block. Lift that field so the mark sits on the pad. */
function liftDarkBackdrop({ data, width, height }: ImageData): void {
  const black = (x: number, y: number) => {
    const i = (y * width + x) * 4
    return data[i] < 28 && data[i + 1] < 28 && data[i + 2] < 28 && data[i + 3] > 200
  }
  if (!black(0, 0) || !black(width - 1, 0) || !black(0, height - 1) || !black(width - 1, height - 1)) return
  for (let i = 0; i < data.length; i += 4) {
    const max = Math.max(data[i], data[i + 1], data[i + 2])
    if (max < 42) data[i + 3] = 0
    else if (max < 70) data[i + 3] = Math.round(((max - 42) / 28) * data[i + 3])
  }
}

/** Reads a picture for the middle of a code, or null when it cannot be opened. */
export async function readLogo(file: File): Promise<{ url: string; aspect: number } | null> {
  const source = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = source
    await image.decode()
    // A drawing without a size of its own counts as a square.
    const width = image.naturalWidth || LOGO_SIDE
    const height = image.naturalHeight || LOGO_SIDE
    const scale = Math.min(1, LOGO_SIDE / Math.max(width, height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(width * scale))
    canvas.height = Math.max(1, Math.round(height * scale))
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height)
    liftDarkBackdrop(pixels)
    ctx.putImageData(pixels, 0, 0)
    return { url: canvas.toDataURL('image/png'), aspect: width / height }
  } catch {
    return null
  } finally {
    URL.revokeObjectURL(source)
  }
}
