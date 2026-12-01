/**
 * Dominant colours by k-means in OKLab. OKLab distances track what people
 * see far better than RGB distances, so clusters split along visible
 * differences rather than along the blue channel. Seeding is k-means++ with a
 * fixed pseudo-random seed, so the same image always gives the same palette.
 */

import { type Rgb, rgbToHex } from './contrast'
import { formatColor } from './colorPick'

export type Lab = { L: number; a: number; b: number }

export type PaletteColor = Rgb & { hex: string; share: number; lab: Lab }

export type PaletteSort = 'share' | 'hue' | 'lightness'
export type ColorFormat = 'hex' | 'rgb' | 'hsl' | 'oklch'

const toLinear = (c: number) => {
  const s = c / 255
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
}

const fromLinear = (c: number) => {
  const s = c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055
  return Math.max(0, Math.min(255, Math.round(s * 255)))
}

export function rgbToOklab({ r, g, b }: Rgb): Lab {
  const R = toLinear(r)
  const G = toLinear(g)
  const B = toLinear(b)
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B)
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B)
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B)
  return {
    L: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    a: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    b: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  }
}

export function oklabToRgb({ L, a, b }: Lab): Rgb {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  return {
    r: fromLinear(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    g: fromLinear(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    b: fromLinear(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  }
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Opaque pixels as packed OKLab triples, sampled evenly down to `max` points. */
export function samplePixels(data: Uint8ClampedArray, max = 20_000): Float32Array {
  const pixels = Math.floor(data.length / 4)
  const step = Math.max(1, Math.floor(pixels / max))
  const out: number[] = []
  for (let p = 0; p < pixels; p += step) {
    const i = p * 4
    if (data[i + 3] < 128) continue
    const lab = rgbToOklab({ r: data[i], g: data[i + 1], b: data[i + 2] })
    out.push(lab.L, lab.a, lab.b)
  }
  return Float32Array.from(out)
}

function dist2(points: Float32Array, i: number, c: Float32Array, j: number): number {
  const dL = points[i * 3] - c[j * 3]
  const da = points[i * 3 + 1] - c[j * 3 + 1]
  const db = points[i * 3 + 2] - c[j * 3 + 2]
  return dL * dL + da * da + db * db
}

export type Clusters = { centers: Lab[]; counts: number[] }

/** k-means with k-means++ seeding. Points are packed [L, a, b, L, a, b, …]. */
export function kmeans(points: Float32Array, k: number, seed = 7, iterations = 24): Clusters {
  const n = Math.floor(points.length / 3)
  if (!n) return { centers: [], counts: [] }
  const want = Math.max(1, Math.min(k, n))
  const rand = mulberry32(seed)
  const centers = new Float32Array(want * 3)
  const first = Math.floor(rand() * n)
  centers.set(points.subarray(first * 3, first * 3 + 3), 0)
  const nearest = new Float64Array(n).fill(Infinity)
  let made = 1
  for (; made < want; made += 1) {
    let total = 0
    for (let i = 0; i < n; i += 1) {
      const d = dist2(points, i, centers, made - 1)
      if (d < nearest[i]) nearest[i] = d
      total += nearest[i]
    }
    if (total <= 0) break
    let target = rand() * total
    let pick = n - 1
    for (let i = 0; i < n; i += 1) {
      target -= nearest[i]
      if (target <= 0) {
        pick = i
        break
      }
    }
    centers.set(points.subarray(pick * 3, pick * 3 + 3), made * 3)
  }
  const kk = made
  const assign = new Int32Array(n)
  const counts = new Array<number>(kk).fill(0)
  for (let iter = 0; iter < iterations; iter += 1) {
    let moved = 0
    for (let i = 0; i < n; i += 1) {
      let best = 0
      let bestD = Infinity
      for (let j = 0; j < kk; j += 1) {
        const d = dist2(points, i, centers, j)
        if (d < bestD) {
          bestD = d
          best = j
        }
      }
      if (assign[i] !== best || iter === 0) moved += 1
      assign[i] = best
    }
    const sums = new Float64Array(kk * 3)
    counts.fill(0)
    for (let i = 0; i < n; i += 1) {
      const j = assign[i]
      sums[j * 3] += points[i * 3]
      sums[j * 3 + 1] += points[i * 3 + 1]
      sums[j * 3 + 2] += points[i * 3 + 2]
      counts[j] += 1
    }
    for (let j = 0; j < kk; j += 1) {
      if (!counts[j]) continue
      centers[j * 3] = sums[j * 3] / counts[j]
      centers[j * 3 + 1] = sums[j * 3 + 1] / counts[j]
      centers[j * 3 + 2] = sums[j * 3 + 2] / counts[j]
    }
    if (!moved) break
  }
  const out: Clusters = { centers: [], counts: [] }
  for (let j = 0; j < kk; j += 1) {
    if (!counts[j]) continue
    out.centers.push({ L: centers[j * 3], a: centers[j * 3 + 1], b: centers[j * 3 + 2] })
    out.counts.push(counts[j])
  }
  return out
}

/** The `count` main colours of RGBA pixel data, largest share first. */
export function extractPalette(data: Uint8ClampedArray, count: number, seed = 7): PaletteColor[] {
  const points = samplePixels(data)
  const { centers, counts } = kmeans(points, count, seed)
  const total = counts.reduce((sum, n) => sum + n, 0) || 1
  // Two centres can round to the same sRGB colour; merge them.
  const byHex = new Map<string, PaletteColor>()
  centers.forEach((lab, i) => {
    const rgb = oklabToRgb(lab)
    const hex = rgbToHex(rgb)
    const hit = byHex.get(hex)
    if (hit) hit.share += counts[i] / total
    else byHex.set(hex, { ...rgb, hex, share: counts[i] / total, lab })
  })
  return sortPalette([...byHex.values()], 'share')
}

export function hueOf(lab: Lab): number {
  const h = (Math.atan2(lab.b, lab.a) * 180) / Math.PI
  return h < 0 ? h + 360 : h
}

export function sortPalette(colors: PaletteColor[], by: PaletteSort): PaletteColor[] {
  const list = [...colors]
  if (by === 'share') return list.sort((a, b) => b.share - a.share)
  if (by === 'lightness') return list.sort((a, b) => b.lab.L - a.lab.L)
  // Greys have no meaningful hue; they go last, light to dark.
  const chroma = (c: PaletteColor) => Math.hypot(c.lab.a, c.lab.b)
  return list.sort((a, b) => {
    const ga = chroma(a) < 0.02
    const gb = chroma(b) < 0.02
    if (ga !== gb) return ga ? 1 : -1
    if (ga && gb) return b.lab.L - a.lab.L
    return hueOf(a.lab) - hueOf(b.lab)
  })
}

export function colorString(color: Rgb, format: ColorFormat): string {
  return formatColor(color)[format]
}

export function paletteCssVars(colors: PaletteColor[], format: ColorFormat = 'hex', prefix = 'color'): string {
  const body = colors.map((c, i) => `  --${prefix}-${i + 1}: ${colorString(c, format)};`).join('\n')
  return `:root {\n${body}\n}`
}

export function paletteScss(colors: PaletteColor[], format: ColorFormat = 'hex', prefix = 'color'): string {
  return colors.map((c, i) => `$${prefix}-${i + 1}: ${colorString(c, format)};`).join('\n')
}

export function paletteTailwind(colors: PaletteColor[], format: ColorFormat = 'hex', name = 'palette'): string {
  const body = colors.map((c, i) => `          ${i + 1}: '${colorString(c, format)}',`).join('\n')
  return `// tailwind.config.js\nexport default {\n  theme: {\n    extend: {\n      colors: {\n        ${name}: {\n${body}\n        },\n      },\n    },\n  },\n}`
}

export function paletteJson(colors: PaletteColor[]): string {
  return JSON.stringify(
    colors.map((c) => {
      const f = formatColor(c)
      return { hex: f.hex, rgb: f.rgb, hsl: f.hsl, oklch: f.oklch, share: Math.round(c.share * 1000) / 1000 }
    }),
    null,
    2,
  )
}

/** GIMP / Inkscape / Krita palette file. */
export function paletteGpl(colors: PaletteColor[], name = 'Image palette'): string {
  const pad = (n: number) => String(n).padStart(3, ' ')
  const rows = colors.map((c) => `${pad(c.r)} ${pad(c.g)} ${pad(c.b)}\t${c.hex}`)
  return [`GIMP Palette`, `Name: ${name}`, `Columns: ${Math.min(colors.length, 16)}`, '#', ...rows, ''].join('\n')
}
