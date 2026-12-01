/**
 * Photo filters as pure functions on ImageData-like pixel buffers, so every
 * one of them can be tested without a canvas. Each filter returns a new
 * buffer and leaves its input alone. Alpha is kept unless the filter moves
 * pixels around (blur, pixelate).
 */
import { parseHex } from './contrast'
import { invertRgba } from './pixels'
import { pixelate as pixelateBlocks } from './picture'

export type Pixels = { data: Uint8ClampedArray; width: number; height: number }
export type Rgb = { r: number; g: number; b: number }

function clampByte(n: number): number {
  return n < 0 ? 0 : n > 255 ? 255 : Math.round(n)
}

function blank(src: Pixels): Pixels {
  return { data: new Uint8ClampedArray(src.data.length), width: src.width, height: src.height }
}

function clone(src: Pixels): Pixels {
  return { data: new Uint8ClampedArray(src.data), width: src.width, height: src.height }
}

/** Rec. 601 luma, the weighting most photo editors use for "grayscale". */
export function luma(r: number, g: number, b: number): number {
  return 0.299 * r + 0.587 * g + 0.114 * b
}

export function hexToRgb(hex: string, fallback: Rgb = { r: 0, g: 0, b: 0 }): Rgb {
  return parseHex(hex) ?? fallback
}

/** Runs `fn` over every RGB triple through a 256-entry table per channel. */
function mapChannels(src: Pixels, table: Uint8ClampedArray): Pixels {
  const out = clone(src)
  const d = out.data
  for (let i = 0; i < d.length; i += 4) {
    d[i] = table[d[i]]
    d[i + 1] = table[d[i + 1]]
    d[i + 2] = table[d[i + 2]]
  }
  return out
}

function lut(fn: (v: number) => number): Uint8ClampedArray {
  const table = new Uint8ClampedArray(256)
  for (let v = 0; v < 256; v += 1) table[v] = clampByte(fn(v))
  return table
}

// ---------- Tone and color ----------

export function grayscale(src: Pixels, amount = 1): Pixels {
  const out = clone(src)
  const d = out.data
  const k = Math.max(0, Math.min(1, amount))
  for (let i = 0; i < d.length; i += 4) {
    const y = luma(d[i], d[i + 1], d[i + 2])
    d[i] = d[i] + (y - d[i]) * k
    d[i + 1] = d[i + 1] + (y - d[i + 1]) * k
    d[i + 2] = d[i + 2] + (y - d[i + 2]) * k
  }
  return out
}

/** The classic sepia matrix, mixed with the original by `amount` (0–1). */
export function sepia(src: Pixels, amount = 1): Pixels {
  const out = clone(src)
  const d = out.data
  const k = Math.max(0, Math.min(1, amount))
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i]
    const g = d[i + 1]
    const b = d[i + 2]
    const sr = 0.393 * r + 0.769 * g + 0.189 * b
    const sg = 0.349 * r + 0.686 * g + 0.168 * b
    const sb = 0.272 * r + 0.534 * g + 0.131 * b
    d[i] = r + (sr - r) * k
    d[i + 1] = g + (sg - g) * k
    d[i + 2] = b + (sb - b) * k
  }
  return out
}

export function invert(src: Pixels): Pixels {
  return { data: invertRgba(src.data), width: src.width, height: src.height }
}

/** Maps luma onto a gradient from the shadow colour to the highlight colour. */
export function duotone(src: Pixels, shadow: Rgb, highlight: Rgb): Pixels {
  const out = clone(src)
  const d = out.data
  for (let i = 0; i < d.length; i += 4) {
    const t = luma(d[i], d[i + 1], d[i + 2]) / 255
    d[i] = shadow.r + (highlight.r - shadow.r) * t
    d[i + 1] = shadow.g + (highlight.g - shadow.g) * t
    d[i + 2] = shadow.b + (highlight.b - shadow.b) * t
  }
  return out
}

/** Rounds each channel to `levels` evenly spaced values (2–32). */
export function posterize(src: Pixels, levels: number): Pixels {
  const n = Math.max(2, Math.min(256, Math.round(levels)))
  const step = 255 / (n - 1)
  return mapChannels(
    src,
    lut((v) => Math.round(v / step) * step),
  )
}

/** Pure black and white: luma at or above `level` turns white. `invert` swaps them. */
export function threshold(src: Pixels, level: number, invertResult = false): Pixels {
  const out = clone(src)
  const d = out.data
  for (let i = 0; i < d.length; i += 4) {
    let on = luma(d[i], d[i + 1], d[i + 2]) >= level
    if (invertResult) on = !on
    const v = on ? 255 : 0
    d[i] = v
    d[i + 1] = v
    d[i + 2] = v
  }
  return out
}

/**
 * Colorize: takes the tint's hue and saturation while keeping each pixel's
 * own luma, then mixes that with the original by `strength` (0–1).
 */
export function tint(src: Pixels, color: Rgb, strength: number): Pixels {
  const out = clone(src)
  const d = out.data
  const k = Math.max(0, Math.min(1, strength))
  const colorLuma = luma(color.r, color.g, color.b)
  for (let i = 0; i < d.length; i += 4) {
    const shift = luma(d[i], d[i + 1], d[i + 2]) - colorLuma
    d[i] = d[i] + (color.r + shift - d[i]) * k
    d[i + 1] = d[i + 1] + (color.g + shift - d[i + 1]) * k
    d[i + 2] = d[i + 2] + (color.b + shift - d[i + 2]) * k
  }
  return out
}

/** Brightness and contrast, each −100 to 100. Zero leaves the picture alone. */
export function brightnessContrast(src: Pixels, brightness: number, contrast: number): Pixels {
  const c = Math.max(-100, Math.min(100, contrast)) * 2.55
  const factor = (259 * (c + 255)) / (255 * (259 - c))
  const shift = Math.max(-100, Math.min(100, brightness)) * 2.55
  return mapChannels(
    src,
    lut((v) => (v - 128) * factor + 128 + shift),
  )
}

/** Saturation −100 (gray) to 100 (double). */
export function saturation(src: Pixels, amount: number): Pixels {
  const out = clone(src)
  const d = out.data
  const k = 1 + Math.max(-100, Math.min(100, amount)) / 100
  for (let i = 0; i < d.length; i += 4) {
    const y = luma(d[i], d[i + 1], d[i + 2])
    d[i] = y + (d[i] - y) * k
    d[i + 1] = y + (d[i + 1] - y) * k
    d[i + 2] = y + (d[i + 2] - y) * k
  }
  return out
}

/** Rotates hue by `degrees` with the same luma-preserving matrix as CSS hue-rotate(). */
export function hueShift(src: Pixels, degrees: number): Pixels {
  const a = (degrees * Math.PI) / 180
  const cos = Math.cos(a)
  const sin = Math.sin(a)
  const m = [
    0.213 + cos * 0.787 - sin * 0.213,
    0.715 - cos * 0.715 - sin * 0.715,
    0.072 - cos * 0.072 + sin * 0.928,
    0.213 - cos * 0.213 + sin * 0.143,
    0.715 + cos * 0.285 + sin * 0.14,
    0.072 - cos * 0.072 - sin * 0.283,
    0.213 - cos * 0.213 - sin * 0.787,
    0.715 - cos * 0.715 + sin * 0.715,
    0.072 + cos * 0.928 + sin * 0.072,
  ]
  const out = clone(src)
  const d = out.data
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i]
    const g = d[i + 1]
    const b = d[i + 2]
    d[i] = m[0] * r + m[1] * g + m[2] * b
    d[i + 1] = m[3] * r + m[4] * g + m[5] * b
    d[i + 2] = m[6] * r + m[7] * g + m[8] * b
  }
  return out
}

/** Gamma above 1 lifts the mid-tones, below 1 darkens them. */
export function gamma(src: Pixels, value: number): Pixels {
  const g = Math.max(0.05, value)
  return mapChannels(
    src,
    lut((v) => 255 * (v / 255) ** (1 / g)),
  )
}

/** Inverts every channel value above `level`, the darkroom over-exposure look. */
export function solarize(src: Pixels, level = 128): Pixels {
  return mapChannels(
    src,
    lut((v) => (v > level ? 255 - v : v)),
  )
}

// ---------- Neighbourhood filters ----------

function lumaPlane(src: Pixels): Float32Array {
  const plane = new Float32Array(src.width * src.height)
  const d = src.data
  for (let p = 0, i = 0; p < plane.length; p += 1, i += 4) plane[p] = luma(d[i], d[i + 1], d[i + 2])
  return plane
}

/** Gray relief: a 3×3 directional kernel on luma around mid-gray, scaled by `strength`. */
export function emboss(src: Pixels, strength = 1): Pixels {
  const { width: w, height: h } = src
  const y = lumaPlane(src)
  const out = clone(src)
  const d = out.data
  const at = (x: number, yy: number) => y[Math.max(0, Math.min(h - 1, yy)) * w + Math.max(0, Math.min(w - 1, x))]
  for (let py = 0; py < h; py += 1) {
    for (let px = 0; px < w; px += 1) {
      const v =
        -2 * at(px - 1, py - 1) -
        at(px, py - 1) -
        at(px - 1, py) +
        at(px + 1, py) +
        at(px, py + 1) +
        2 * at(px + 1, py + 1)
      const g = clampByte(128 + v * strength)
      const i = (py * w + px) * 4
      d[i] = g
      d[i + 1] = g
      d[i + 2] = g
    }
  }
  return out
}

/** Sobel gradient magnitude on luma. White edges on black, or dark lines on white when inverted. */
export function edges(src: Pixels, invertResult = false, strength = 1): Pixels {
  const { width: w, height: h } = src
  const y = lumaPlane(src)
  const out = clone(src)
  const d = out.data
  const at = (x: number, yy: number) => y[Math.max(0, Math.min(h - 1, yy)) * w + Math.max(0, Math.min(w - 1, x))]
  for (let py = 0; py < h; py += 1) {
    for (let px = 0; px < w; px += 1) {
      const tl = at(px - 1, py - 1)
      const tc = at(px, py - 1)
      const tr = at(px + 1, py - 1)
      const ml = at(px - 1, py)
      const mr = at(px + 1, py)
      const bl = at(px - 1, py + 1)
      const bc = at(px, py + 1)
      const br = at(px + 1, py + 1)
      const gx = -tl - 2 * ml - bl + tr + 2 * mr + br
      const gy = -tl - 2 * tc - tr + bl + 2 * bc + br
      let m = clampByte(Math.hypot(gx, gy) * strength)
      if (invertResult) m = 255 - m
      const i = (py * w + px) * 4
      d[i] = m
      d[i + 1] = m
      d[i + 2] = m
    }
  }
  return out
}

/** Box sizes whose three passes approximate a Gaussian with this sigma (Kovesi / Ivan Kutskir). */
export function boxesForGauss(sigma: number, n = 3): number[] {
  const ideal = Math.sqrt((12 * sigma * sigma) / n + 1)
  let wl = Math.floor(ideal)
  if (wl % 2 === 0) wl -= 1
  const wu = wl + 2
  const mIdeal = (12 * sigma * sigma - n * wl * wl - 4 * n * wl - 3 * n) / (-4 * wl - 4)
  const m = Math.round(mIdeal)
  const sizes: number[] = []
  for (let i = 0; i < n; i += 1) sizes.push(i < m ? wl : wu)
  return sizes
}

/** One horizontal then vertical running-sum box pass over 4 interleaved channels, edges clamped. */
function boxPass(src: Float32Array, dst: Float32Array, w: number, h: number, r: number, horizontal: boolean): void {
  const len = horizontal ? w : h
  const lines = horizontal ? h : w
  const stride = horizontal ? 4 : w * 4
  const lineStep = horizontal ? w * 4 : 4
  const norm = 1 / (r + r + 1)
  for (let line = 0; line < lines; line += 1) {
    const base = line * lineStep
    for (let c = 0; c < 4; c += 1) {
      const first = src[base + c]
      const last = src[base + (len - 1) * stride + c]
      let acc = r * first
      for (let k = 0; k < r; k += 1) acc += src[base + Math.min(k, len - 1) * stride + c]
      for (let k = 0; k < len; k += 1) {
        const add = k + r < len ? src[base + (k + r) * stride + c] : last
        acc += add
        dst[base + k * stride + c] = acc * norm
        const drop = k - r >= 0 ? src[base + (k - r) * stride + c] : first
        acc -= drop
      }
    }
  }
}

/** Gaussian blur by three box passes. `radius` is the Gaussian sigma in pixels. */
export function gaussianBlur(src: Pixels, radius: number): Pixels {
  if (radius <= 0.25) return clone(src)
  const { width: w, height: h } = src
  const a = Float32Array.from(src.data)
  const b = new Float32Array(a.length)
  for (const size of boxesForGauss(radius, 3)) {
    const r = (size - 1) / 2
    boxPass(a, b, w, h, r, true)
    boxPass(b, a, w, h, r, false)
  }
  // Each size runs a → b → a, so the result is back in `a`.
  const out = blank(src)
  out.data.set(a)
  return out
}

/** Unsharp mask: original + amount × (original − blurred). Amount 0–3, radius is the blur sigma. */
export function unsharp(src: Pixels, radius: number, amount: number): Pixels {
  const blurred = gaussianBlur(src, Math.max(0.5, radius))
  const out = clone(src)
  const d = out.data
  const s = src.data
  const bl = blurred.data
  for (let i = 0; i < d.length; i += 4) {
    d[i] = s[i] + (s[i] - bl[i]) * amount
    d[i + 1] = s[i + 1] + (s[i + 1] - bl[i + 1]) * amount
    d[i + 2] = s[i + 2] + (s[i + 2] - bl[i + 2]) * amount
  }
  return out
}

/** Pencil sketch: grayscale, invert, blur, then colour-dodge the blur onto the gray. */
export function sketch(src: Pixels, radius: number): Pixels {
  const gray = grayscale(src)
  const blurredInverse = gaussianBlur(invert(gray), Math.max(0.5, radius))
  const out = clone(src)
  const d = out.data
  const g = gray.data
  const bi = blurredInverse.data
  for (let i = 0; i < d.length; i += 4) {
    const top = bi[i]
    const v = top >= 255 ? 255 : Math.min(255, (g[i] * 255) / (255 - top))
    d[i] = v
    d[i + 1] = v
    d[i + 2] = v
  }
  return out
}

export function pixelate(src: Pixels, block: number): Pixels {
  if (block < 2) return clone(src)
  return { data: pixelateBlocks(src.data, src.width, src.height, block), width: src.width, height: src.height }
}

// ---------- Overlays ----------

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge1 <= edge0) return x < edge0 ? 0 : 1
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

/**
 * Darkens toward the corners. `amount` 0–1 is how dark the corners get,
 * `radius` 0–1 is where the fall-off starts (0 = centre, 1 = corner).
 */
export function vignette(src: Pixels, amount: number, radius: number): Pixels {
  const { width: w, height: h } = src
  const out = clone(src)
  const d = out.data
  const cx = (w - 1) / 2
  const cy = (h - 1) / 2
  const k = Math.max(0, Math.min(1, amount))
  const start = Math.max(0, Math.min(0.99, radius))
  for (let y = 0; y < h; y += 1) {
    const dy = cy ? (y - cy) / cy : 0
    for (let x = 0; x < w; x += 1) {
      const dx = cx ? (x - cx) / cx : 0
      const dist = Math.sqrt(dx * dx + dy * dy) / Math.SQRT2
      const f = 1 - k * smoothstep(start, 1, dist)
      const i = (y * w + x) * 4
      d[i] *= f
      d[i + 1] *= f
      d[i + 2] *= f
    }
  }
  return out
}

/** Small fast seeded PRNG so the same seed always gives the same grain. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Monochrome film grain. `amount` 0–100 is the noise strength; the same seed repeats exactly. */
export function grain(src: Pixels, amount: number, seed = 1): Pixels {
  const out = clone(src)
  const d = out.data
  const rand = mulberry32(seed)
  const strength = Math.max(0, amount) * 1.2
  for (let i = 0; i < d.length; i += 4) {
    // Sum of two uniforms: a triangular distribution, closer to film than flat noise.
    const n = (rand() + rand() - 1) * strength
    d[i] += n
    d[i + 1] += n
    d[i + 2] += n
  }
  return out
}

// ---------- Filter catalogue and stacks ----------

export type FilterKind =
  | 'grayscale'
  | 'sepia'
  | 'invert'
  | 'duotone'
  | 'posterize'
  | 'threshold'
  | 'tint'
  | 'brightness'
  | 'saturation'
  | 'hue'
  | 'gamma'
  | 'solarize'
  | 'emboss'
  | 'edges'
  | 'sketch'
  | 'vignette'
  | 'grain'
  | 'blur'
  | 'sharpen'
  | 'pixelate'

export type ParamValue = number | string | boolean
export type FilterParams = Record<string, ParamValue>

export type ParamSpec =
  | {
      key: string
      label: string
      type: 'range'
      min: number
      max: number
      step?: number
      suffix?: string
      default: number
      /** Measured in pixels, so it shrinks with the preview. */
      spatial?: boolean
    }
  | { key: string; label: string; type: 'color'; default: string }
  | { key: string; label: string; type: 'toggle'; default: boolean }

export type FilterDef = { kind: FilterKind; label: string; group: 'Tone' | 'Color' | 'Effect'; params: ParamSpec[] }

export const FILTERS: FilterDef[] = [
  {
    kind: 'grayscale',
    label: 'Grayscale',
    group: 'Color',
    params: [{ key: 'amount', label: 'Amount', type: 'range', min: 0, max: 100, suffix: '%', default: 100 }],
  },
  {
    kind: 'sepia',
    label: 'Sepia',
    group: 'Color',
    params: [{ key: 'amount', label: 'Amount', type: 'range', min: 0, max: 100, suffix: '%', default: 100 }],
  },
  { kind: 'invert', label: 'Invert', group: 'Color', params: [] },
  {
    kind: 'duotone',
    label: 'Duotone',
    group: 'Color',
    params: [
      { key: 'shadow', label: 'Shadows', type: 'color', default: '#1b1f4b' },
      { key: 'highlight', label: 'Highlights', type: 'color', default: '#ffcf70' },
    ],
  },
  {
    kind: 'tint',
    label: 'Colorize',
    group: 'Color',
    params: [
      { key: 'color', label: 'Color', type: 'color', default: '#d0734a' },
      { key: 'strength', label: 'Strength', type: 'range', min: 0, max: 100, suffix: '%', default: 60 },
    ],
  },
  {
    kind: 'saturation',
    label: 'Saturation',
    group: 'Color',
    params: [{ key: 'amount', label: 'Saturation', type: 'range', min: -100, max: 100, default: 30 }],
  },
  {
    kind: 'hue',
    label: 'Hue shift',
    group: 'Color',
    params: [{ key: 'degrees', label: 'Hue', type: 'range', min: -180, max: 180, suffix: '°', default: 60 }],
  },
  {
    kind: 'brightness',
    label: 'Brightness / contrast',
    group: 'Tone',
    params: [
      { key: 'brightness', label: 'Brightness', type: 'range', min: -100, max: 100, default: 10 },
      { key: 'contrast', label: 'Contrast', type: 'range', min: -100, max: 100, default: 20 },
    ],
  },
  {
    kind: 'gamma',
    label: 'Gamma',
    group: 'Tone',
    params: [{ key: 'gamma', label: 'Gamma', type: 'range', min: 0.2, max: 3, step: 0.05, default: 1.4 }],
  },
  {
    kind: 'posterize',
    label: 'Posterize',
    group: 'Tone',
    params: [{ key: 'levels', label: 'Levels', type: 'range', min: 2, max: 16, default: 4 }],
  },
  {
    kind: 'threshold',
    label: 'Threshold',
    group: 'Tone',
    params: [
      { key: 'level', label: 'Level', type: 'range', min: 0, max: 255, default: 128 },
      { key: 'invert', label: 'White on black', type: 'toggle', default: false },
    ],
  },
  {
    kind: 'solarize',
    label: 'Solarize',
    group: 'Tone',
    params: [{ key: 'level', label: 'Level', type: 'range', min: 0, max: 255, default: 128 }],
  },
  {
    kind: 'emboss',
    label: 'Emboss',
    group: 'Effect',
    params: [{ key: 'strength', label: 'Strength', type: 'range', min: 0.2, max: 3, step: 0.1, default: 1 }],
  },
  {
    kind: 'edges',
    label: 'Edge detect',
    group: 'Effect',
    params: [
      { key: 'strength', label: 'Strength', type: 'range', min: 0.2, max: 3, step: 0.1, default: 1 },
      { key: 'invert', label: 'Dark lines on white', type: 'toggle', default: true },
    ],
  },
  {
    kind: 'sketch',
    label: 'Pencil sketch',
    group: 'Effect',
    params: [
      {
        key: 'radius',
        label: 'Line softness',
        type: 'range',
        min: 1,
        max: 40,
        suffix: 'px',
        default: 8,
        spatial: true,
      },
    ],
  },
  {
    kind: 'vignette',
    label: 'Vignette',
    group: 'Effect',
    params: [
      { key: 'amount', label: 'Amount', type: 'range', min: 0, max: 100, suffix: '%', default: 50 },
      { key: 'radius', label: 'Clear centre', type: 'range', min: 0, max: 95, suffix: '%', default: 45 },
    ],
  },
  {
    kind: 'grain',
    label: 'Film grain',
    group: 'Effect',
    params: [
      { key: 'amount', label: 'Amount', type: 'range', min: 0, max: 100, default: 25 },
      { key: 'seed', label: 'Seed', type: 'range', min: 1, max: 999, default: 7 },
    ],
  },
  {
    kind: 'blur',
    label: 'Gaussian blur',
    group: 'Effect',
    params: [
      {
        key: 'radius',
        label: 'Radius',
        type: 'range',
        min: 0,
        max: 60,
        step: 0.5,
        suffix: 'px',
        default: 4,
        spatial: true,
      },
    ],
  },
  {
    kind: 'sharpen',
    label: 'Sharpen',
    group: 'Effect',
    params: [
      { key: 'amount', label: 'Amount', type: 'range', min: 0, max: 300, suffix: '%', default: 80 },
      {
        key: 'radius',
        label: 'Radius',
        type: 'range',
        min: 0.5,
        max: 10,
        step: 0.5,
        suffix: 'px',
        default: 1.5,
        spatial: true,
      },
    ],
  },
  {
    kind: 'pixelate',
    label: 'Pixelate',
    group: 'Effect',
    params: [
      { key: 'block', label: 'Block', type: 'range', min: 2, max: 80, suffix: 'px', default: 12, spatial: true },
    ],
  },
]

export function filterDef(kind: FilterKind): FilterDef {
  const def = FILTERS.find((f) => f.kind === kind)
  if (!def) throw new Error(`Unknown filter: ${kind}`)
  return def
}

export function defaultParams(kind: FilterKind): FilterParams {
  const params: FilterParams = {}
  for (const spec of filterDef(kind).params) params[spec.key] = spec.default
  return params
}

export type FilterStep = { id: string; kind: FilterKind; params: FilterParams }

function num(params: FilterParams, key: string, fallback: number): number {
  const v = params[key]
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback
}

function color(params: FilterParams, key: string, fallback: string): Rgb {
  const v = params[key]
  return hexToRgb(typeof v === 'string' ? v : fallback, hexToRgb(fallback))
}

function flag(params: FilterParams, key: string): boolean {
  return params[key] === true
}

/**
 * Applies one filter. `scale` is preview size ÷ full size, so pixel-measured
 * settings (blur radius, pixel blocks) look the same on the preview as on the
 * full-resolution export.
 */
export function applyFilter(src: Pixels, kind: FilterKind, params: FilterParams, scale = 1): Pixels {
  const px = (key: string, fallback: number) => num(params, key, fallback) * scale
  switch (kind) {
    case 'grayscale':
      return grayscale(src, num(params, 'amount', 100) / 100)
    case 'sepia':
      return sepia(src, num(params, 'amount', 100) / 100)
    case 'invert':
      return invert(src)
    case 'duotone':
      return duotone(src, color(params, 'shadow', '#1b1f4b'), color(params, 'highlight', '#ffcf70'))
    case 'posterize':
      return posterize(src, num(params, 'levels', 4))
    case 'threshold':
      return threshold(src, num(params, 'level', 128), flag(params, 'invert'))
    case 'tint':
      return tint(src, color(params, 'color', '#d0734a'), num(params, 'strength', 60) / 100)
    case 'brightness':
      return brightnessContrast(src, num(params, 'brightness', 0), num(params, 'contrast', 0))
    case 'saturation':
      return saturation(src, num(params, 'amount', 0))
    case 'hue':
      return hueShift(src, num(params, 'degrees', 0))
    case 'gamma':
      return gamma(src, num(params, 'gamma', 1))
    case 'solarize':
      return solarize(src, num(params, 'level', 128))
    case 'emboss':
      return emboss(src, num(params, 'strength', 1))
    case 'edges':
      return edges(src, flag(params, 'invert'), num(params, 'strength', 1))
    case 'sketch':
      return sketch(src, px('radius', 8))
    case 'vignette':
      return vignette(src, num(params, 'amount', 50) / 100, num(params, 'radius', 45) / 100)
    case 'grain':
      return grain(src, num(params, 'amount', 25), num(params, 'seed', 7))
    case 'blur':
      return gaussianBlur(src, px('radius', 4))
    case 'sharpen':
      return unsharp(src, px('radius', 1.5), num(params, 'amount', 80) / 100)
    case 'pixelate':
      return pixelate(src, Math.max(2, Math.round(px('block', 12))))
  }
}

/** Applies a stack in order. `onStep` lets a caller yield to the UI between filters. */
export async function applyStack(
  src: Pixels,
  steps: readonly Pick<FilterStep, 'kind' | 'params'>[],
  scale = 1,
  onStep?: (done: number, total: number) => Promise<void> | void,
): Promise<Pixels> {
  let current = src
  for (let i = 0; i < steps.length; i += 1) {
    current = applyFilter(current, steps[i].kind, steps[i].params, scale)
    if (onStep) await onStep(i + 1, steps.length)
  }
  return current
}

/** Synchronous variant for tests and small previews. */
export function applyStackSync(src: Pixels, steps: readonly Pick<FilterStep, 'kind' | 'params'>[], scale = 1): Pixels {
  let current = src
  for (const step of steps) current = applyFilter(current, step.kind, step.params, scale)
  return current
}

/** `photo.jpg` + `png` → `photo-filtered.png`. */
export function filteredName(name: string, ext: string): string {
  const base = name.replace(/\.[^.]+$/, '') || 'image'
  return `${base}-filtered.${ext}`
}
