/**
 * Keyed transparency on ImageData-like buffers. Colour distance is measured
 * in OKLab (Björn Ottosson), scaled ×100 so a tolerance of 10 means roughly
 * "ten just-noticeable steps". Everything here is pure and canvas-free.
 */
import type { Rgb } from './contrast'

export type Pixels = { data: Uint8ClampedArray; width: number; height: number }
export type Rect = { x: number; y: number; w: number; h: number }
export type Lab = [number, number, number]

const LINEAR = (() => {
  const table = new Float32Array(256)
  for (let i = 0; i < 256; i += 1) {
    const s = i / 255
    table[i] = s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  return table
})()

/** sRGB bytes to OKLab. L is 0–1; a and b are roughly −0.4 to 0.4. */
export function rgbToOklab(r: number, g: number, b: number): Lab {
  const lr = LINEAR[r & 255]
  const lg = LINEAR[g & 255]
  const lb = LINEAR[b & 255]
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb)
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb)
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb)
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ]
}

/** OKLab ΔE ×100 between two sRGB colours. */
export function deltaE(a: Rgb, b: Rgb): number {
  const p = rgbToOklab(a.r, a.g, a.b)
  const q = rgbToOklab(b.r, b.g, b.b)
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) * 100
}

/** 0 at or under `tolerance`, rising to 1 across `softness` more. */
export function rampAlpha(distance: number, tolerance: number, softness: number): number {
  if (distance <= tolerance) return 0
  if (softness <= 0) return 1
  return Math.min(1, (distance - tolerance) / softness)
}

function median(values: number[]): number {
  if (!values.length) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const mid = sorted.length >> 1
  return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2)
}

/**
 * The background colour, guessed from a `band`-pixel border: the per-channel
 * median, so a logo touching one edge does not pull the guess.
 */
export function borderColor(src: Pixels, band = 2): Rgb {
  const { width: w, height: h, data } = src
  const rs: number[] = []
  const gs: number[] = []
  const bs: number[] = []
  const t = Math.max(1, Math.min(band, Math.floor(Math.min(w, h) / 2) || 1))
  // Sample at most ~4000 points so a huge photo stays quick.
  const step = Math.max(1, Math.floor((2 * (w + h) * t) / 4000))
  let n = 0
  const take = (x: number, y: number) => {
    n += 1
    if (n % step) return
    const i = (y * w + x) * 4
    rs.push(data[i])
    gs.push(data[i + 1])
    bs.push(data[i + 2])
  }
  for (let y = 0; y < h; y += 1) {
    if (y < t || y >= h - t) {
      for (let x = 0; x < w; x += 1) take(x, y)
    } else {
      for (let x = 0; x < Math.min(t, w); x += 1) take(x, y)
      for (let x = Math.max(t, w - t); x < w; x += 1) take(x, y)
    }
  }
  return { r: median(rs), g: median(gs), b: median(bs) }
}

export type Mode = 'white' | 'solid' | 'chroma' | 'ink'
export type Screen = 'green' | 'blue'
export type InkColor = 'keep' | 'black' | 'blue' | 'custom'

export type KeyOptions = {
  mode: Mode
  /** The colour to remove for white/solid; the screen colour for chroma. */
  key: Rgb
  screen: Screen
  /** OKLab ΔE×100 for colour modes, luma 0–255 for ink. */
  tolerance: number
  softness: number
  /** Pixels to shrink the kept area by, 0–3. */
  erode: number
  /** Blur radius on the alpha edge, in pixels. */
  feather: number
  /** Remove the key colour that bleeds into semi-transparent edges. */
  defringe: boolean
  /** Chroma only: 0–100, how hard to pull leftover screen colour out of the subject. */
  spill: number
  inkColor: InkColor
  inkCustom: Rgb
}

export const INK_BLUE: Rgb = { r: 22, g: 49, b: 140 }

/** Alpha mask 0–1 per pixel for the colour modes: 0 = keyed out. */
export function colorMask(src: Pixels, key: Rgb, tolerance: number, softness: number): Float32Array {
  const [kl, ka, kb] = rgbToOklab(key.r, key.g, key.b)
  const d = src.data
  const mask = new Float32Array(src.width * src.height)
  // Images repeat colours a lot; cache the last few distances by packed RGB.
  const cache = new Map<number, number>()
  for (let p = 0, i = 0; p < mask.length; p += 1, i += 4) {
    const packed = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2]
    let dist = cache.get(packed)
    if (dist === undefined) {
      const [l, a, b] = rgbToOklab(d[i], d[i + 1], d[i + 2])
      dist = Math.hypot(l - kl, a - ka, b - kb) * 100
      if (cache.size > 65536) cache.clear()
      cache.set(packed, dist)
    }
    mask[p] = rampAlpha(dist, tolerance, softness) * (d[i + 3] / 255)
  }
  return mask
}

/**
 * Chroma key: distance in the OKLab a/b plane only, so a shadow on the screen
 * (darker, same hue) still keys out. Lightness is ignored on purpose.
 */
export function chromaMask(src: Pixels, key: Rgb, tolerance: number, softness: number): Float32Array {
  const [, ka, kb] = rgbToOklab(key.r, key.g, key.b)
  const d = src.data
  const mask = new Float32Array(src.width * src.height)
  for (let p = 0, i = 0; p < mask.length; p += 1, i += 4) {
    const [, a, b] = rgbToOklab(d[i], d[i + 1], d[i + 2])
    const dist = Math.hypot(a - ka, b - kb) * 100
    mask[p] = rampAlpha(dist, tolerance, softness) * (d[i + 3] / 255)
  }
  return mask
}

/** Ink mask: dark is opaque. Pixels lighter than `level` fade out over `softness` luma steps. */
export function inkMask(src: Pixels, level: number, softness: number): Float32Array {
  const d = src.data
  const mask = new Float32Array(src.width * src.height)
  const soft = Math.max(1, softness)
  for (let p = 0, i = 0; p < mask.length; p += 1, i += 4) {
    const y = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]
    const a = Math.max(0, Math.min(1, (level - y) / soft + 0.5))
    mask[p] = a * (d[i + 3] / 255)
  }
  return mask
}

/** Min filter over a 3×3 neighbourhood, `times` times: shrinks the opaque area by that many pixels. */
export function erodeMask(mask: Float32Array, width: number, height: number, times: number): Float32Array {
  let current = mask
  for (let t = 0; t < Math.round(times); t += 1) {
    const next = new Float32Array(current.length)
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        let m = current[y * width + x]
        for (let dy = -1; dy <= 1 && m > 0; dy += 1) {
          const yy = y + dy
          if (yy < 0 || yy >= height) continue
          for (let dx = -1; dx <= 1; dx += 1) {
            const xx = x + dx
            if (xx < 0 || xx >= width) continue
            const v = current[yy * width + xx]
            if (v < m) m = v
          }
        }
        next[y * width + x] = m
      }
    }
    current = next
  }
  return current
}

/** Box blur on the mask (two passes) to soften a hard edge. */
export function featherMask(mask: Float32Array, width: number, height: number, radius: number): Float32Array {
  const r = Math.round(radius)
  if (r < 1) return mask
  const tmp = new Float32Array(mask.length)
  const out = new Float32Array(mask.length)
  const norm = 1 / (2 * r + 1)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let sum = 0
      for (let k = -r; k <= r; k += 1) sum += mask[y * width + Math.max(0, Math.min(width - 1, x + k))]
      tmp[y * width + x] = sum * norm
    }
  }
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let sum = 0
      for (let k = -r; k <= r; k += 1) sum += tmp[Math.max(0, Math.min(height - 1, y + k)) * width + x]
      out[y * width + x] = sum * norm
    }
  }
  return out
}

/**
 * Un-mixes the key colour from a semi-transparent pixel. A pixel seen as
 * `observed = a·fg + (1−a)·key` gives back `fg`. Opaque pixels are unchanged.
 */
export function decontaminate(observed: number, key: number, alpha: number): number {
  if (alpha >= 0.999) return observed
  if (alpha <= 0.02) return observed
  const fg = (observed - (1 - alpha) * key) / alpha
  return fg < 0 ? 0 : fg > 255 ? 255 : fg
}

/** Pulls the screen channel down to the larger of the other two, scaled by `amount` 0–1. */
export function suppressSpill(
  r: number,
  g: number,
  b: number,
  screen: Screen,
  amount: number,
): [number, number, number] {
  if (screen === 'green') {
    const limit = Math.max(r, b)
    return g > limit ? [r, g - (g - limit) * amount, b] : [r, g, b]
  }
  const limit = Math.max(r, g)
  return b > limit ? [r, g, b - (b - limit) * amount] : [r, g, b]
}

export function screenColor(screen: Screen): Rgb {
  return screen === 'green' ? { r: 0, g: 177, b: 64 } : { r: 0, g: 71, b: 187 }
}

/** Runs the whole key and returns a new RGBA buffer with alpha applied. */
export function applyKey(src: Pixels, options: KeyOptions, scale = 1): Pixels {
  const { width: w, height: h } = src
  let mask: Float32Array
  if (options.mode === 'ink') mask = inkMask(src, options.tolerance, options.softness)
  else if (options.mode === 'chroma') mask = chromaMask(src, options.key, options.tolerance, options.softness)
  else mask = colorMask(src, options.key, options.tolerance, options.softness)

  const erode = Math.round(Math.max(0, Math.min(3, options.erode)) * scale)
  if (erode > 0) mask = erodeMask(mask, w, h, erode)
  const feather = Math.round(Math.max(0, options.feather) * scale)
  if (feather > 0) mask = featherMask(mask, w, h, feather)

  const out = new Uint8ClampedArray(src.data.length)
  const d = src.data
  const ink =
    options.inkColor === 'black'
      ? { r: 0, g: 0, b: 0 }
      : options.inkColor === 'blue'
        ? INK_BLUE
        : options.inkColor === 'custom'
          ? options.inkCustom
          : null
  const spill = Math.max(0, Math.min(100, options.spill)) / 100
  const key = options.mode === 'ink' ? { r: 255, g: 255, b: 255 } : options.key

  for (let p = 0, i = 0; p < mask.length; p += 1, i += 4) {
    const a = mask[p]
    let r = d[i]
    let g = d[i + 1]
    let b = d[i + 2]
    if (options.mode === 'ink') {
      if (ink) {
        r = ink.r
        g = ink.g
        b = ink.b
      } else if (options.defringe) {
        r = decontaminate(r, key.r, a)
        g = decontaminate(g, key.g, a)
        b = decontaminate(b, key.b, a)
      }
    } else {
      if (options.defringe) {
        r = decontaminate(r, key.r, a)
        g = decontaminate(g, key.g, a)
        b = decontaminate(b, key.b, a)
      }
      if (options.mode === 'chroma' && spill > 0) [r, g, b] = suppressSpill(r, g, b, options.screen, spill)
    }
    out[i] = r
    out[i + 1] = g
    out[i + 2] = b
    out[i + 3] = a * 255
  }
  return { data: out, width: w, height: h }
}

/** Bounding box of pixels with alpha above `minAlpha`, or null when nothing is left. */
export function alphaBounds(src: Pixels, minAlpha = 8): Rect | null {
  const { width: w, height: h, data } = src
  let x0 = w
  let y0 = h
  let x1 = -1
  let y1 = -1
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (data[(y * w + x) * 4 + 3] > minAlpha) {
        if (x < x0) x0 = x
        if (x > x1) x1 = x
        if (y < y0) y0 = y
        if (y > y1) y1 = y
      }
    }
  }
  if (x1 < 0) return null
  return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 }
}

/** Grows a rect by `pad` on every side, clamped to the picture. */
export function padRect(rect: Rect, pad: number, width: number, height: number): Rect {
  const x = Math.max(0, rect.x - pad)
  const y = Math.max(0, rect.y - pad)
  const right = Math.min(width, rect.x + rect.w + pad)
  const bottom = Math.min(height, rect.y + rect.h + pad)
  return { x, y, w: right - x, h: bottom - y }
}

export function cropPixels(src: Pixels, rect: Rect): Pixels {
  const out = new Uint8ClampedArray(rect.w * rect.h * 4)
  for (let y = 0; y < rect.h; y += 1) {
    const from = ((rect.y + y) * src.width + rect.x) * 4
    out.set(src.data.subarray(from, from + rect.w * 4), y * rect.w * 4)
  }
  return { data: out, width: rect.w, height: rect.h }
}

/** Share of pixels that ended up fully or partly transparent, 0–1. */
export function clearedShare(src: Pixels): number {
  let cleared = 0
  const total = src.width * src.height
  for (let i = 3; i < src.data.length; i += 4) if (src.data[i] < 250) cleared += 1
  return total ? cleared / total : 0
}

export function keyedName(name: string): string {
  return `${name.replace(/\.[^.]+$/, '') || 'image'}-transparent.png`
}
