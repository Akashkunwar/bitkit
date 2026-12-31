export type Rgb = { r: number; g: number; b: number }

export function parseHex(hex: string): Rgb | null {
  const m = hex.trim().replace('#', '')
  const full =
    m.length === 3
      ? m
          .split('')
          .map((ch) => ch + ch)
          .join('')
      : m
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return null
  return {
    r: parseInt(full.slice(0, 2), 16),
    g: parseInt(full.slice(2, 4), 16),
    b: parseInt(full.slice(4, 6), 16),
  }
}

export function rgbToHex({ r, g, b }: Rgb): string {
  const h = (n: number) => Math.round(n).toString(16).padStart(2, '0')
  return `#${h(r)}${h(g)}${h(b)}`
}

function channel(c: number): number {
  const s = c / 255
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
}

export function relativeLuminance(rgb: Rgb): number {
  return 0.2126 * channel(rgb.r) + 0.7152 * channel(rgb.g) + 0.0722 * channel(rgb.b)
}

export function contrastRatio(a: Rgb, b: Rgb): number {
  const l1 = relativeLuminance(a)
  const l2 = relativeLuminance(b)
  const lighter = Math.max(l1, l2)
  const darker = Math.min(l1, l2)
  return (lighter + 0.05) / (darker + 0.05)
}

/** Rounded down, so 4.499 is never shown as the 4.50 that would pass. */
export const ratioText = (ratio: number): string => (Math.floor(ratio * 100) / 100).toFixed(2)

export type WcagLevel = 'fail' | 'AA' | 'AAA'

export function wcagLevel(ratio: number, large: boolean): WcagLevel {
  const aaa = large ? 4.5 : 7
  const aa = large ? 3 : 4.5
  if (ratio >= aaa) return 'AAA'
  if (ratio >= aa) return 'AA'
  return 'fail'
}

/** Walk lightness toward black/white until the target ratio is met, or return null. */
export function suggestForeground(bg: Rgb, target: number): Rgb | null {
  for (const toward of [0, 255] as const) {
    let lo = 0
    let hi = 1
    let best: Rgb | null = null
    for (let i = 0; i < 18; i += 1) {
      const t = (lo + hi) / 2
      // Whole numbers, as in the hex code people copy. Rounding later can fall just short of the target.
      const fg: Rgb = {
        r: Math.round(bg.r + (toward - bg.r) * t),
        g: Math.round(bg.g + (toward - bg.g) * t),
        b: Math.round(bg.b + (toward - bg.b) * t),
      }
      if (contrastRatio(bg, fg) >= target) {
        best = fg
        hi = t
      } else lo = t
    }
    if (best && contrastRatio(bg, best) >= target) return best
  }
  return null
}

/** Icons, borders of fields, focus rings and chart lines need 3 to 1 (WCAG 2.1, 1.4.11). */
export const UI_CONTRAST = 3

/**
 * APCA lightness contrast, version 0.0.98G-4g: the published formula and its
 * constants. Positive for dark text on a light background, negative the other
 * way round. It is a draft that WCAG 2 does not use, so it is only shown beside
 * the ratio.
 */
export function apcaContrast(text: Rgb, background: Rgb): number {
  const luminance = ({ r, g, b }: Rgb) => {
    const y = 0.2126729 * (r / 255) ** 2.4 + 0.7151522 * (g / 255) ** 2.4 + 0.072175 * (b / 255) ** 2.4
    return y > 0.022 ? y : y + (0.022 - y) ** 1.414
  }
  const txt = luminance(text)
  const bg = luminance(background)
  if (Math.abs(bg - txt) < 0.0005) return 0
  const raw = bg > txt ? (bg ** 0.56 - txt ** 0.57) * 1.14 : (bg ** 0.65 - txt ** 0.62) * 1.14
  if (Math.abs(raw) < 0.1) return 0
  return (raw - Math.sign(raw) * 0.027) * 100
}
