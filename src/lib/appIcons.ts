/**
 * App icon sets: the file lists, sizes and text files that iOS, Android and
 * the web expect, plus a small PNG encoder for icons that must have no alpha
 * channel (App Store icons). Rendering the pixels lives with the tool.
 */

import { crc32 } from './zip'

// ---------------------------------------------------------------- iOS

export type IosIcon = { idiom: 'iphone' | 'ipad' | 'ios-marketing'; size: number; scale: 1 | 2 | 3 }

/** Every slot in a classic Xcode AppIcon.appiconset, 20 pt to 1024 pt. */
export const IOS_ICONS: IosIcon[] = [
  { idiom: 'iphone', size: 20, scale: 2 },
  { idiom: 'iphone', size: 20, scale: 3 },
  { idiom: 'iphone', size: 29, scale: 2 },
  { idiom: 'iphone', size: 29, scale: 3 },
  { idiom: 'iphone', size: 40, scale: 2 },
  { idiom: 'iphone', size: 40, scale: 3 },
  { idiom: 'iphone', size: 60, scale: 2 },
  { idiom: 'iphone', size: 60, scale: 3 },
  { idiom: 'ipad', size: 20, scale: 1 },
  { idiom: 'ipad', size: 20, scale: 2 },
  { idiom: 'ipad', size: 29, scale: 1 },
  { idiom: 'ipad', size: 29, scale: 2 },
  { idiom: 'ipad', size: 40, scale: 1 },
  { idiom: 'ipad', size: 40, scale: 2 },
  { idiom: 'ipad', size: 76, scale: 1 },
  { idiom: 'ipad', size: 76, scale: 2 },
  { idiom: 'ipad', size: 83.5, scale: 2 },
  { idiom: 'ios-marketing', size: 1024, scale: 1 },
]

export function iosPixels(icon: IosIcon): number {
  return Math.round(icon.size * icon.scale)
}

/** One file per pixel size; slots that share a size share the file. */
export function iosFileName(pixels: number): string {
  return `icon-${pixels}.png`
}

export function iosPixelSizes(): number[] {
  return [...new Set(IOS_ICONS.map(iosPixels))].sort((a, b) => a - b)
}

export function iosContentsJson(): string {
  const images = IOS_ICONS.map((icon) => ({
    size: `${icon.size}x${icon.size}`,
    idiom: icon.idiom,
    filename: iosFileName(iosPixels(icon)),
    scale: `${icon.scale}x`,
  }))
  return `${JSON.stringify({ images, info: { version: 1, author: 'xcode' } }, null, 2)}\n`
}

// ---------------------------------------------------------------- Android

export const ANDROID_DENSITIES: { id: string; scale: number }[] = [
  { id: 'mdpi', scale: 1 },
  { id: 'hdpi', scale: 1.5 },
  { id: 'xhdpi', scale: 2 },
  { id: 'xxhdpi', scale: 3 },
  { id: 'xxxhdpi', scale: 4 },
]

/** Legacy launcher icons are 48 dp; adaptive layers are 108 dp. */
export const LAUNCHER_DP = 48
export const ADAPTIVE_DP = 108
/** Anything outside this centred 66 dp circle may be cut by a launcher mask. */
export const ADAPTIVE_SAFE_DP = 66
/** Maskable web icons keep their content inside a centred circle of 80% width. */
export const MASKABLE_SAFE = 0.8

export function androidPixels(dp: number, scale: number): number {
  return Math.round(dp * scale)
}

export function adaptiveIconXml(): string {
  return [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">',
    '    <background android:drawable="@mipmap/ic_launcher_background" />',
    '    <foreground android:drawable="@mipmap/ic_launcher_foreground" />',
    '</adaptive-icon>',
    '',
  ].join('\n')
}

// ---------------------------------------------------------------- Web

/** What a web app calls itself, for the manifest and the browser's own bars. */
export type AppDetails = { name: string; shortName: string; theme: string; background: string }

export function manifestIcons(app?: AppDetails): string {
  const icons = [
    { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
    { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
    { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ]
  if (!app) return `${JSON.stringify({ icons }, null, 2)}\n`
  const name = app.name.trim() || app.shortName.trim() || 'My app'
  const details = {
    name,
    short_name: app.shortName.trim() || name,
    start_url: '/',
    display: 'standalone',
    theme_color: app.theme,
    background_color: app.background,
    icons,
  }
  return `${JSON.stringify(details, null, 2)}\n`
}

export function headLinks(withSvg: boolean, theme?: string): string {
  return [
    '<link rel="icon" href="/favicon.ico" sizes="48x48">',
    ...(withSvg ? ['<link rel="icon" href="/favicon.svg" type="image/svg+xml">'] : []),
    '<link rel="apple-touch-icon" href="/apple-touch-icon.png">',
    '<link rel="manifest" href="/manifest.webmanifest">',
    ...(theme ? [`<meta name="theme-color" content="${escapeXml(theme)}">`] : []),
  ].join('\n')
}

export type IconShape = 'square' | 'rounded' | 'circle'

/** Corner radius for a rounded tile, as a fraction of its side. */
export const ROUNDED_RADIUS = 0.2237

function escapeXml(text: string): string {
  return text.replace(
    /[<>&"']/g,
    (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c] ?? c,
  )
}

/**
 * A scalable favicon for a letter or emoji source. Font size follows the
 * character count the way the PNG renderer does, so the two look alike.
 */
export function textIconSvg(options: {
  text: string
  background: { kind: 'none' | 'solid' | 'gradient'; color: string; stops: string[]; angle: number }
  foreground: string
  fontFamily: string
  fontWeight: number
  shape: IconShape
  padding: number
  emoji: boolean
}): string {
  const text = escapeXml(options.text)
  const count = [...options.text].length || 1
  const inner = 100 * (1 - 2 * Math.max(0, Math.min(0.4, options.padding)))
  const size = Math.round(inner * (options.emoji ? 0.82 : count === 1 ? 0.78 : count === 2 ? 0.56 : 0.4))
  const radius = options.shape === 'circle' ? 50 : options.shape === 'rounded' ? Math.round(100 * ROUNDED_RADIUS) : 0
  const bg = options.background
  let defs = ''
  let fill = 'none'
  if (bg.kind === 'solid') fill = bg.color
  if (bg.kind === 'gradient' && bg.stops.length > 1) {
    const stops = bg.stops
      .map((c, i) => `<stop offset="${Math.round((i / (bg.stops.length - 1)) * 100)}%" stop-color="${escapeXml(c)}"/>`)
      .join('')
    defs = `<defs><linearGradient id="g" gradientTransform="rotate(${bg.angle - 90} .5 .5)">${stops}</linearGradient></defs>`
    fill = 'url(#g)'
  }
  const rect = bg.kind === 'none' ? '' : `<rect width="100" height="100" rx="${radius}" fill="${escapeXml(fill)}"/>`
  const family = escapeXml(options.fontFamily)
  const ink = options.emoji ? '' : ` fill="${escapeXml(options.foreground)}"`
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${defs}${rect}<text x="50" y="50" text-anchor="middle" dominant-baseline="central" font-family="${family}" font-weight="${options.fontWeight}" font-size="${size}"${ink}>${text}</text></svg>\n`
}

/** Text that is a single emoji (with modifiers), as opposed to letters. */
export function isEmoji(text: string): boolean {
  return /^\p{Extended_Pictographic}/u.test(text.trim())
}

// ---------------------------------------------------------------- PNG without alpha

async function zlib(data: Uint8Array): Promise<Uint8Array> {
  if (typeof CompressionStream === 'undefined') throw new Error('This browser cannot compress PNG data.')
  const stream = new CompressionStream('deflate')
  const writer = stream.writable.getWriter()
  void writer.write(data.slice())
  void writer.close()
  const chunks: Uint8Array[] = []
  const reader = stream.readable.getReader()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    if (value) chunks.push(value)
  }
  const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0))
  let o = 0
  for (const c of chunks) {
    out.set(c, o)
    o += c.length
  }
  return out
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length)
  const view = new DataView(out.buffer)
  view.setUint32(0, data.length)
  for (let i = 0; i < 4; i += 1) out[4 + i] = type.charCodeAt(i)
  out.set(data, 8)
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)))
  return out
}

/**
 * Encodes RGBA pixels as an 8-bit RGB PNG (colour type 2), dropping alpha
 * after compositing each pixel over `matte`. The App Store rejects icons
 * that carry an alpha channel even when every pixel is opaque.
 */
export async function encodePngRgb(
  rgba: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number,
  matte: [number, number, number] = [255, 255, 255],
): Promise<Uint8Array> {
  const stride = width * 3 + 1
  const raw = new Uint8Array(stride * height)
  for (let y = 0; y < height; y += 1) {
    raw[y * stride] = 0
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4
      const a = rgba[i + 3] / 255
      const o = y * stride + 1 + x * 3
      raw[o] = Math.round(rgba[i] * a + matte[0] * (1 - a))
      raw[o + 1] = Math.round(rgba[i + 1] * a + matte[1] * (1 - a))
      raw[o + 2] = Math.round(rgba[i + 2] * a + matte[2] * (1 - a))
    }
  }
  const ihdr = new Uint8Array(13)
  const view = new DataView(ihdr.buffer)
  view.setUint32(0, width)
  view.setUint32(4, height)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 2 // colour type: truecolour, no alpha
  const signature = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10])
  const parts = [signature, chunk('IHDR', ihdr), chunk('IDAT', await zlib(raw)), chunk('IEND', new Uint8Array(0))]
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let o = 0
  for (const p of parts) {
    out.set(p, o)
    o += p.length
  }
  return out
}

/** Parses "#rgb" or "#rrggbb" for the matte colour. */
export function hexToRgb(hex: string): [number, number, number] {
  const m = hex.replace('#', '').trim()
  const full =
    m.length === 3
      ? m
          .split('')
          .map((c) => c + c)
          .join('')
      : m.padEnd(6, '0')
  const n = (i: number) => {
    const v = parseInt(full.slice(i, i + 2), 16)
    return Number.isFinite(v) ? v : 255
  }
  return [n(0), n(2), n(4)]
}
