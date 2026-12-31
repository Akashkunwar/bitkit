/**
 * Pictures inside documents, as data: addresses.
 *
 * A Word file, a slide or a book holds its pictures as they were put in. This
 * tells what kind each one is and how large, and turns the kinds a PDF or a
 * Word file cannot hold into PNG.
 */
import type { DocBlock, ImageBlock } from './docBlocks'
import { base64ToBytes, bytesToBase64 } from './encode'

export type PictureKind = 'png' | 'jpeg' | 'gif' | 'webp' | 'bmp' | 'svg' | 'avif'

const MIME: Record<PictureKind, string> = {
  png: 'image/png',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  bmp: 'image/bmp',
  svg: 'image/svg+xml',
  avif: 'image/avif',
}

const ascii = (bytes: Uint8Array, from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to))

/** From the bytes, since names and types are often wrong. Null for old drawings such as EMF and WMF, which no browser can show. */
export function pictureKind(bytes: Uint8Array): PictureKind | null {
  if (bytes[0] === 0x89 && ascii(bytes, 1, 4) === 'PNG') return 'png'
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return 'jpeg'
  if (ascii(bytes, 0, 3) === 'GIF') return 'gif'
  if (ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 12) === 'WEBP') return 'webp'
  if (ascii(bytes, 0, 2) === 'BM' && bytes.length > 26) return 'bmp'
  if (ascii(bytes, 4, 8) === 'ftyp' && /avi[fs]/.test(ascii(bytes, 8, 32))) return 'avif'
  const start = new TextDecoder().decode(bytes.subarray(0, 4096))
  return /^[\s\uFEFF]*(?:<\?xml|<!--|<!DOCTYPE svg|<svg|<\w+:svg)/i.test(start) && /<(?:\w+:)?svg[\s>]/i.test(start)
    ? 'svg'
    : null
}

/** In CSS pixels as the picture itself says, or null when it does not. */
export function pictureSize(bytes: Uint8Array): { width: number; height: number } | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const size = (width: number, height: number) => (width > 0 && height > 0 ? { width, height } : null)
  try {
    switch (pictureKind(bytes)) {
      case 'png':
        return size(view.getUint32(16), view.getUint32(20))
      case 'gif':
        return size(view.getUint16(6, true), view.getUint16(8, true))
      case 'bmp':
        return size(view.getInt32(18, true), Math.abs(view.getInt32(22, true)))
      case 'jpeg': {
        let at = 2
        while (at + 9 < bytes.length) {
          if (bytes[at] !== 0xff) {
            at += 1
            continue
          }
          const marker = bytes[at + 1]
          // The frame header: C0 to CF, but for the tables and the arithmetic coding marker among them.
          if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
            return size(view.getUint16(at + 7), view.getUint16(at + 5))
          }
          const bare = marker === 0xff || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)
          at += bare ? (marker === 0xff ? 1 : 2) : 2 + view.getUint16(at + 2)
        }
        return null
      }
      case 'webp': {
        const chunk = ascii(bytes, 12, 16)
        if (chunk === 'VP8X') {
          const wide = (at: number) => 1 + (bytes[at] | (bytes[at + 1] << 8) | (bytes[at + 2] << 16))
          return size(wide(24), wide(27))
        }
        if (chunk === 'VP8L') {
          const bits = view.getUint32(21, true)
          return size((bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1)
        }
        return size(view.getUint16(26, true) & 0x3fff, view.getUint16(28, true) & 0x3fff)
      }
      case 'svg': {
        const tag = /<(?:\w+:)?svg\b[^>]*>/i.exec(new TextDecoder().decode(bytes.subarray(0, 20_000)))?.[0] ?? ''
        const length = (name: string) =>
          parseFloat(new RegExp(`\\s${name}\\s*=\\s*["']([\\d.]+)(?:px)?["']`).exec(tag)?.[1] ?? '')
        const box = /viewBox\s*=\s*["']([^"']+)["']/i
          .exec(tag)?.[1]
          .trim()
          .split(/[\s,]+/)
          .map(Number)
        return size(length('width'), length('height')) ?? (box ? size(box[2], box[3]) : null)
      }
      default:
        return null
    }
  } catch {
    return null
  }
}

/** Null when no browser can show it. */
export function pictureAddress(bytes: Uint8Array): string | null {
  const kind = pictureKind(bytes)
  return kind ? `data:${MIME[kind]};base64,${bytesToBase64(bytes)}` : null
}

export function addressBytes(address: string): Uint8Array | null {
  const comma = address.indexOf(',')
  if (!address.startsWith('data:') || comma < 0) return null
  try {
    const body = address.slice(comma + 1)
    if (/;\s*base64\s*$/i.test(address.slice(0, comma)))
      return base64ToBytes(body.includes('%') ? decodeURIComponent(body) : body)
    return new TextEncoder().encode(decodeURIComponent(body))
  } catch {
    return null
  }
}

/** A picture for the page of a document. Sizes that are left out come from the picture itself. */
export function imageBlock(bytes: Uint8Array, alt = '', width?: number, height?: number): ImageBlock | null {
  const src = pictureAddress(bytes)
  if (!src) return null
  const own = pictureSize(bytes) ?? { width: 320, height: 240 }
  const known = (value?: number): value is number => value !== undefined && Number.isFinite(value) && value > 0
  const wide = known(width) ? width : known(height) ? (height * own.width) / own.height : own.width
  const high = known(height) ? height : (wide * own.height) / own.width
  return { kind: 'image', src, alt: alt.replace(/\s+/g, ' ').trim(), width: wide, height: high }
}

async function loadPicture(src: string): Promise<HTMLImageElement | null> {
  const image = new Image()
  image.src = src
  try {
    await image.decode()
    return image
  } catch {
    return null
  }
}

const EMPTY_CUT: Cut = { left: 0, top: 0, right: 0, bottom: 0 }

/** Shares of the picture that are cut off at each side. Negative means empty room around it. */
export type Cut = { left: number; top: number; right: number; bottom: number }

/** Draws the part that is left, turned clockwise, at the size of the picture itself. */
async function redraw(
  src: string,
  width: number,
  height: number,
  cut: Cut = EMPTY_CUT,
  turn: 0 | 90 | 180 | 270 = 0,
): Promise<string | null> {
  const image = await loadPicture(src)
  if (!image) return null
  const own = { width: image.naturalWidth || width, height: image.naturalHeight || height }
  // A drawing has no pixels of its own, so it is drawn at three times the size it is shown.
  const drawing = src.startsWith(`data:${MIME.svg}`)
  const shown = { width: 1 - cut.left - cut.right, height: 1 - cut.top - cut.bottom }
  const scale = drawing ? Math.min(3, 3000 / Math.max(width, height)) * (width / (own.width * shown.width)) : 1
  const wide = Math.max(1, Math.round(own.width * shown.width * scale))
  const high = Math.max(1, Math.round(own.height * shown.height * scale))
  const canvas = document.createElement('canvas')
  const aside = turn % 180 !== 0
  canvas.width = aside ? high : wide
  canvas.height = aside ? wide : high
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  const photo = /^data:image\/jpeg/.test(src)
  if (photo) {
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
  }
  ctx.translate(canvas.width / 2, canvas.height / 2)
  ctx.rotate((turn * Math.PI) / 180)
  ctx.drawImage(
    image,
    -wide / 2 - cut.left * own.width * scale,
    -high / 2 - cut.top * own.height * scale,
    own.width * scale,
    own.height * scale,
  )
  return canvas.toDataURL(photo ? 'image/jpeg' : 'image/png', 0.92)
}

/**
 * Cuts a picture as its document shows it, so that what the writer cropped away
 * does not come back. `width` and `height` of the block are those of the part that is left.
 */
export async function cutPicture(image: ImageBlock, cut: Cut, turn: 0 | 90 | 180 | 270 = 0): Promise<ImageBlock> {
  const sides = Object.values(cut)
  const some = sides.some((side) => Math.abs(side) > 0.001)
  if ((!some && !turn) || cut.left + cut.right > 0.98 || cut.top + cut.bottom > 0.98) return image
  const src = await redraw(image.src, image.width, image.height, cut, turn)
  if (!src) return image
  return turn % 180 ? { ...image, src, width: image.height, height: image.width } : { ...image, src }
}

/**
 * The same blocks with every picture as PNG or JPEG, which is all a PDF or an
 * older Word can hold. A picture that cannot be opened leaves its description.
 */
export async function drawablePictures(blocks: DocBlock[]): Promise<DocBlock[]> {
  const out: DocBlock[] = []
  for (const block of blocks) {
    if (block.kind !== 'image' || /^data:image\/(?:png|jpeg);/.test(block.src)) {
      out.push(block)
      continue
    }
    const src = await redraw(block.src, block.width, block.height)
    if (src) out.push({ ...block, src })
    else if (block.alt) out.push({ kind: 'p', runs: [{ text: `[${block.alt}]`, italic: true }] })
  }
  return out
}
