/** `pad` is contain with the rest of the asked size filled in. */
export type FitMode = 'contain' | 'cover' | 'stretch' | 'pad'

export type SizeOptions = {
  width?: number
  height?: number
  maxWidth?: number
  maxHeight?: number
  /** Share of the original size, in percent. An exact width or height wins over it. */
  percent?: number
  fit?: FitMode
}

/** The part of the original that is used (s), and where it lands in the new picture (d). */
export type DrawRect = {
  width: number
  height: number
  sx: number
  sy: number
  sw: number
  sh: number
  dx: number
  dy: number
  dw: number
  dh: number
}

function round(n: number): number {
  return Math.max(1, Math.round(n))
}

/** The whole new picture is covered. */
const filling = (width: number, height: number, part: Pick<DrawRect, 'sx' | 'sy' | 'sw' | 'sh'>): DrawRect => ({
  width: round(width),
  height: round(height),
  ...part,
  dx: 0,
  dy: 0,
  dw: round(width),
  dh: round(height),
})

export function computeTargetSize(srcW: number, srcH: number, opts: SizeOptions): DrawRect {
  const fit = opts.fit ?? 'contain'
  const hasExact = Boolean(opts.width || opts.height)
  const whole = { sx: 0, sy: 0, sw: srcW, sh: srcH }

  if (hasExact) {
    const targetW = opts.width || (opts.height! * srcW) / srcH
    const targetH = opts.height || (opts.width! * srcH) / srcW

    if (fit === 'stretch') return filling(targetW, targetH, whole)

    if (fit === 'cover') {
      const scale = Math.max(targetW / srcW, targetH / srcH)
      const sw = targetW / scale
      const sh = targetH / scale
      return filling(targetW, targetH, { sx: (srcW - sw) / 2, sy: (srcH - sh) / 2, sw, sh })
    }

    const scale = Math.min(targetW / srcW, targetH / srcH)
    if (fit === 'pad') {
      const [width, height, dw, dh] = [round(targetW), round(targetH), round(srcW * scale), round(srcH * scale)]
      return { width, height, ...whole, dx: Math.round((width - dw) / 2), dy: Math.round((height - dh) / 2), dw, dh }
    }
    return filling(srcW * scale, srcH * scale, whole)
  }

  const scale = opts.percent
    ? opts.percent / 100
    : Math.min(1, (opts.maxWidth ?? srcW) / srcW, (opts.maxHeight ?? srcH) / srcH)
  return filling(srcW * scale, srcH * scale, whole)
}

/** The same picture at a share of its size. */
export function scaleRect(rect: DrawRect, scale: number): DrawRect {
  const [width, height] = [round(rect.width * scale), round(rect.height * scale)]
  const [across, down] = [width / rect.width, height / rect.height]
  return {
    ...rect,
    width,
    height,
    dx: Math.round(rect.dx * across),
    dy: Math.round(rect.dy * down),
    dw: round(rect.dw * across),
    dh: round(rect.dh * down),
  }
}

export type LengthUnit = 'px' | 'mm' | 'cm' | 'in'

const PER_INCH: Record<Exclude<LengthUnit, 'px'>, number> = { mm: 25.4, cm: 2.54, in: 1 }

/** A length on paper as pixels: 3.5 cm at 200 dots per inch is 276. */
export function toPixels(value: number, unit: LengthUnit, dpi: number): number {
  return Math.max(1, Math.round(unit === 'px' ? value : (value / PER_INCH[unit]) * dpi))
}

export function nextQualityBounds(
  low: number,
  high: number,
  quality: number,
  size: number,
  maxBytes: number,
): { low: number; high: number; quality: number } {
  if (size > maxBytes) {
    return { low, high: quality, quality: (low + quality) / 2 }
  }
  return { low: quality, high, quality: (quality + high) / 2 }
}
