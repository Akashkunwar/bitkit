import type { CompressOptions, EncodeMime } from '../../lib/image/compress'
import { typedBytes } from '../../lib/image/formPresets'
import { toPixels, type FitMode, type LengthUnit } from '../../lib/image/size'
import { typedNumber } from '../../lib/typedNumber'

export const AIMS = ['quality', 'limit'] as const
export type Aim = (typeof AIMS)[number]
export const SIZINGS = ['same', 'exact', 'percent'] as const
export type Sizing = (typeof SIZINGS)[number]
export const FORMATS = ['same', 'image/jpeg', 'image/webp', 'image/png'] as const
export type Format = (typeof FORMATS)[number]
export const UNITS = ['px', 'mm', 'cm', 'in'] as const

/** Everything chosen beside the pictures, with numbers still as they were typed. */
export type Setup = {
  aim: Aim
  /** 10 to 100, for JPEG and WebP. */
  quality: number
  /** For PNG: 2 to 256, or 0 for every colour. */
  colours: number
  most: string
  least: string
  sizing: Sizing
  width: string
  height: string
  unit: LengthUnit
  dpi: string
  percent: string
  fit: FitMode
  /** 'transparent' or a colour. */
  pad: string
  format: Format
}

export const STRENGTHS = {
  small: { quality: 60, colours: 64 },
  balanced: { quality: 78, colours: 256 },
  best: { quality: 90, colours: 0 },
}
export type Strength = keyof typeof STRENGTHS

export const strengthOf = ({ quality, colours, format }: Pick<Setup, 'quality' | 'colours' | 'format'>): Strength =>
  format === 'image/png'
    ? colours === 0
      ? 'best'
      : colours <= 96
        ? 'small'
        : 'balanced'
    : quality < 70
      ? 'small'
      : quality < 85
        ? 'balanced'
        : 'best'

/** "Same as the original" for what a browser can write, and the closest match for the rest. */
export function formatFor(file: Blob, format: Format): EncodeMime {
  if (format !== 'same') return format
  if (/png|gif|svg/.test(file.type)) return 'image/png'
  return /webp|avif/.test(file.type) ? 'image/webp' : 'image/jpeg'
}

export const LARGEST_SIDE = 16_000
export type SetupProblem = 'width' | 'height' | 'percent' | 'dpi' | 'most' | 'least' | 'order' | 'nosize'

const within = (text: string, low: number, high: number) => {
  const value = typedNumber(text)
  return value >= low && value <= high
}

const dpiOf = (setup: Setup) => typedNumber(setup.dpi) || 300
const side = (text: string, setup: Setup) =>
  text.trim() ? toPixels(typedNumber(text), setup.unit, dpiOf(setup)) : undefined

/** What has to be put right before anything can run. */
export function problemsIn(setup: Setup): SetupProblem[] {
  const out: SetupProblem[] = []
  if (setup.sizing === 'exact') {
    if (setup.dpi.trim() && !within(setup.dpi, 10, 2400)) out.push('dpi')
    for (const name of ['width', 'height'] as const) {
      const typed = setup[name].trim()
      const pixels = side(typed, setup)
      if (typed && !(typedNumber(typed) > 0 && pixels! <= LARGEST_SIDE)) out.push(name)
    }
    if (!setup.width.trim() && !setup.height.trim()) out.push('nosize')
  }
  if (setup.sizing === 'percent' && !within(setup.percent, 1, 400)) out.push('percent')
  if (setup.aim === 'limit') {
    const [most, least] = [typedBytes(setup.most, 'most'), typedBytes(setup.least, 'least')]
    if (setup.most.trim() && !most) out.push('most')
    if (setup.least.trim() && !least) out.push('least')
    if (most && least && least > most) out.push('order')
  }
  return out
}

export type Extra = { mime?: EncodeMime; neverGrow?: boolean; cutPixels?: boolean }

export function optionsFor(setup: Setup, file: Blob, extra: Extra = {}): CompressOptions {
  const mime = extra.mime ?? formatFor(file, setup.format)
  const exact = setup.sizing === 'exact'
  const limit = setup.aim === 'limit'
  const both = exact && !!setup.width.trim() && !!setup.height.trim()
  const padded = exact && setup.fit === 'pad' && setup.pad !== 'transparent'
  return {
    mime,
    width: exact ? side(setup.width, setup) : undefined,
    height: exact ? side(setup.height, setup) : undefined,
    percent: setup.sizing === 'percent' ? typedNumber(setup.percent) : undefined,
    fit: setup.fit,
    dpi: exact && setup.dpi.trim() ? typedNumber(setup.dpi) : undefined,
    quality: limit ? undefined : setup.quality / 100,
    colours: limit ? undefined : setup.colours || undefined,
    maxBytes: (limit && typedBytes(setup.most, 'most')) || undefined,
    minBytes: (limit && typedBytes(setup.least, 'least')) || undefined,
    background: padded ? setup.pad : mime === 'image/jpeg' ? '#ffffff' : undefined,
    // A form that asks for a JPEG has no use for the original PNG, however small it is.
    neverGrow: extra.neverGrow ?? (setup.format === 'same' || formatFor(file, 'same') === mime),
    // A PNG photo would lose nearly all its pixels, and a form that names a size wants that size.
    cutPixels: extra.cutPixels ?? (mime !== 'image/png' && !both),
  }
}

/** The same for the same choices, so a result can tell that it is out of date. */
export function signatureOf(setup: Setup): string {
  const options = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'].map((type) =>
    optionsFor(setup, new Blob([], { type })),
  )
  return JSON.stringify(options)
}
