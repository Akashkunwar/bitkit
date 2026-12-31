export const SCALE_STEPS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950] as const
export type ScaleStep = (typeof SCALE_STEPS)[number]

/** Lightness per step, loosely following Tailwind v4's default palettes. */
const LIGHTNESS: Record<ScaleStep, number> = {
  50: 0.985,
  100: 0.955,
  200: 0.9,
  300: 0.83,
  400: 0.72,
  500: 0.62,
  600: 0.53,
  700: 0.45,
  800: 0.38,
  900: 0.32,
  950: 0.24,
}

/** Chroma multiplier per step — muted at the extremes, saturated mid-scale. */
const CHROMA_MULT: Record<ScaleStep, number> = {
  50: 0.22,
  100: 0.38,
  200: 0.58,
  300: 0.78,
  400: 0.95,
  500: 1,
  600: 1,
  700: 0.9,
  800: 0.76,
  900: 0.62,
  950: 0.45,
}

export type Oklch = { l: number; c: number; h: number }

// --- sRGB <-> OKLCH conversion (via OKLab, Björn Ottosson's matrices) ---

function srgbToLinear(v: number): number {
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
}

function linearToSrgb(v: number): number {
  return v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055
}

export function hexToOklch(hex: string): Oklch {
  const m = hex.replace('#', '')
  const full =
    m.length === 3
      ? m
          .split('')
          .map((ch) => ch + ch)
          .join('')
      : m
  const r = srgbToLinear(parseInt(full.slice(0, 2), 16) / 255)
  const g = srgbToLinear(parseInt(full.slice(2, 4), 16) / 255)
  const b = srgbToLinear(parseInt(full.slice(4, 6), 16) / 255)

  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const mm = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)

  const L = 0.2104542553 * l + 0.793617785 * mm - 0.0040720468 * s
  const a = 1.9779984951 * l - 2.428592205 * mm + 0.4505937099 * s
  const bb = 0.0259040371 * l + 0.7827717662 * mm - 0.808675766 * s

  const c = Math.sqrt(a * a + bb * bb)
  let h = (Math.atan2(bb, a) * 180) / Math.PI
  if (h < 0) h += 360
  return { l: L, c, h }
}

/** The colour as sRGB channels from 0 to 1. Outside that range the screen's sRGB cannot show it. */
export function oklchToSrgb({ l: L, c, h }: Oklch): [number, number, number] {
  const hr = (h * Math.PI) / 180
  const a = c * Math.cos(hr)
  const bb = c * Math.sin(hr)

  const l = (L + 0.3963377774 * a + 0.2158037573 * bb) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * bb) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * bb) ** 3

  return [
    linearToSrgb(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    linearToSrgb(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    linearToSrgb(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ]
}

export function oklchToHex(color: Oklch): string {
  const byte = (v: number) =>
    Math.round(Math.min(1, Math.max(0, v)) * 255)
      .toString(16)
      .padStart(2, '0')
  return `#${oklchToSrgb(color).map(byte).join('')}`
}

/** Rounded for reading, but never so far that a colour people gave changes on the way back to hex. */
export function oklchString(colour: Oklch): string {
  const { l, c, h } = colour
  const hex = oklchToHex(colour)
  for (const more of [0, 1, 2]) {
    const [light, chroma, hue] = [(l * 100).toFixed(1 + more), c.toFixed(3 + more), h.toFixed(1 + more)]
    if (more === 2 || oklchToHex({ l: Number(light) / 100, c: Number(chroma), h: Number(hue) }) === hex)
      return `oklch(${light}% ${chroma} ${hue})`
  }
  return ''
}

export type ColorScale = { step: ScaleStep; value: Oklch }[]

export function buildScale(hue: number, chroma: number): ColorScale {
  return SCALE_STEPS.map((step) => ({
    step,
    value: { l: LIGHTNESS[step], c: Math.round(chroma * CHROMA_MULT[step] * 1000) / 1000, h: hue },
  }))
}

/** `base` is an exact colour as #rrggbb. It takes the place of the step nearest to it. */
export type ThemeColor = { id: string; name: string; hue: number; chroma: number; base?: string }

const inSrgb = (colour: Oklch) => oklchToSrgb(colour).every((v) => v > -0.0005 && v < 1.0005)

/** The nearest colour a normal screen can show: the same light and hue, less strong. */
export function fitSrgb(colour: Oklch): Oklch {
  if (inSrgb(colour)) return colour
  let [low, high] = [0, colour.c]
  for (let i = 0; i < 20; i += 1) {
    const c = (low + high) / 2
    if (inSrgb({ ...colour, c })) low = c
    else high = c
  }
  return { ...colour, c: low }
}

export type ScaleItem = { step: ScaleStep; value: Oklch; hex: string; exact: boolean }

/** The step whose usual lightness is closest to this colour. */
export function nearestStep(base: string): ScaleStep {
  const { l } = hexToOklch(base)
  return SCALE_STEPS.reduce((best, step) =>
    Math.abs(LIGHTNESS[step] - l) < Math.abs(LIGHTNESS[best] - l) ? step : best,
  )
}

/**
 * The eleven steps of a colour. With an exact colour, that one stands at its
 * nearest step and the others are spread evenly between it and the two ends.
 */
export function scaleOf(color: Pick<ThemeColor, 'hue' | 'chroma' | 'base'>): ScaleItem[] {
  if (!color.base)
    return buildScale(color.hue, color.chroma).map(({ step, value }) => ({
      step,
      value,
      hex: oklchToHex(fitSrgb(value)),
      exact: false,
    }))
  const base = hexToOklch(color.base)
  const pin = nearestStep(color.base)
  return SCALE_STEPS.map((step) => {
    if (step === pin) return { step, value: base, hex: color.base!.toLowerCase(), exact: true }
    const end = step < pin ? 50 : 950
    // The given colour can be beyond an end: whiter than 50 or darker than 950.
    const edge = step < pin ? Math.max(LIGHTNESS[50], base.l + 0.004) : Math.min(LIGHTNESS[950], base.l * 0.9)
    const share = (LIGHTNESS[step] - LIGHTNESS[pin]) / (LIGHTNESS[end] - LIGHTNESS[pin])
    const value = fitSrgb({
      l: Math.min(1, base.l + (edge - base.l) * share),
      c: (base.c * CHROMA_MULT[step]) / CHROMA_MULT[pin],
      h: base.h,
    })
    return { step, value, hex: oklchToHex(value), exact: false }
  })
}

/** Names that can stand in a variable, each one once. */
export function themeNames(colors: Pick<ThemeColor, 'name'>[]): string[] {
  const used = new Set<string>()
  return colors.map(({ name }, index) => {
    const plain =
      name
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || `color-${index + 1}`
    // A Sass variable and an object key cannot start with a digit.
    const word = /^\d/.test(plain) ? `c-${plain}` : plain
    let next = word
    for (let copy = 2; used.has(next); copy += 1) next = `${word}-${copy}`
    used.add(next)
    return next
  })
}

export type ThemeExtras = {
  fontSans: string
  fontMono: string
  radius: string
  spacingUnit: string
}

/** A value typed by the visitor, without the semicolon people paste along. */
export const cssValue = (text: string) => text.trim().replace(/[;\s]+$/, '')

export function buildThemeBlock(colors: ThemeColor[], extras: ThemeExtras): string {
  const lines: string[] = ['@theme {']
  const names = themeNames(colors)
  for (const [index, color] of colors.entries()) {
    for (const { step, value } of scaleOf(color))
      lines.push(`  --color-${names[index]}-${step}: ${oklchString(value)};`)
    lines.push('')
  }
  if (cssValue(extras.fontSans)) lines.push(`  --font-sans: ${cssValue(extras.fontSans)};`)
  if (cssValue(extras.fontMono)) lines.push(`  --font-mono: ${cssValue(extras.fontMono)};`)
  if (cssValue(extras.radius)) lines.push(`  --radius-lg: ${cssValue(extras.radius)};`)
  if (cssValue(extras.spacingUnit)) lines.push(`  --spacing: ${cssValue(extras.spacingUnit)};`)
  lines.push('}')
  return lines.join('\n').replace(/\n\n\}/, '\n}')
}
