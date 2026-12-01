/**
 * Small layout calculations: viewport units, grid snapping, the golden ratio,
 * and spacing scales. px↔rem and clamp() live in the converter.
 */

export const PHI = (1 + Math.sqrt(5)) / 2

export type ViewportUnit = 'vw' | 'vh' | 'vmin' | 'vmax' | 'svh' | 'lvh' | 'dvh'

export const VIEWPORT_UNITS: ViewportUnit[] = ['vw', 'vh', 'vmin', 'vmax', 'svh', 'lvh', 'dvh']

export type Viewport = {
  width: number
  height: number
  /** Height taken by browser toolbars when they are showing (mobile). */
  toolbars: number
  /** Whether the toolbars are showing now; this decides dvh. */
  toolbarsShown: boolean
}

export const VIEWPORT_PRESETS: { label: string; width: number; height: number; toolbars: number }[] = [
  { label: 'Small phone', width: 360, height: 780, toolbars: 112 },
  { label: 'Phone', width: 390, height: 844, toolbars: 112 },
  { label: 'Large phone', width: 430, height: 932, toolbars: 112 },
  { label: 'Tablet', width: 820, height: 1180, toolbars: 74 },
  { label: 'Laptop', width: 1366, height: 768, toolbars: 0 },
  { label: 'Desktop 1080p', width: 1920, height: 1080, toolbars: 0 },
  { label: 'Desktop 1440p', width: 2560, height: 1440, toolbars: 0 },
]

/** How many CSS pixels one unit is for this viewport. `vh` and `lvh` use the large viewport. */
export function unitSize(unit: ViewportUnit, vp: Viewport): number {
  const large = vp.height
  const small = Math.max(0, vp.height - vp.toolbars)
  switch (unit) {
    case 'vw':
      return vp.width / 100
    case 'vh':
    case 'lvh':
      return large / 100
    case 'svh':
      return small / 100
    case 'dvh':
      return (vp.toolbarsShown ? small : large) / 100
    case 'vmin':
      return Math.min(vp.width, large) / 100
    case 'vmax':
      return Math.max(vp.width, large) / 100
  }
}

export function toPx(value: number, unit: ViewportUnit, vp: Viewport): number {
  return value * unitSize(unit, vp)
}

export function fromPx(px: number, unit: ViewportUnit, vp: Viewport): number {
  const size = unitSize(unit, vp)
  return size ? px / size : 0
}

export function round(value: number, places = 2): number {
  const f = 10 ** places
  return Math.round(value * f) / f
}

export type Snap = { down: number; up: number; nearest: number; onGrid: boolean }

export function snapToGrid(value: number, base: number): Snap {
  if (!(base > 0)) throw new Error('The grid base must be above zero.')
  const down = Math.floor(value / base + 1e-9) * base
  const up = Math.ceil(value / base - 1e-9) * base
  const nearest = value - down < up - value ? down : up
  return { down: round(down, 4), up: round(up, 4), nearest: round(nearest, 4), onGrid: down === up }
}

export function gridScale(base: number, count: number): number[] {
  return Array.from({ length: Math.max(0, count) }, (_, i) => round(base * (i + 1), 4))
}

export function goldenSplit(length: number): { a: number; b: number } {
  const a = length / PHI
  return { a, b: length - a }
}

/** Sizes from `below` steps under the base to `above` steps over it, by `ratio` each step. */
export function typeScale(base: number, ratio: number, below: number, above: number): { step: number; size: number }[] {
  const out: { step: number; size: number }[] = []
  for (let step = above; step >= -below; step -= 1) out.push({ step, size: base * ratio ** step })
  return out
}

export const TYPE_RATIOS: { label: string; value: number }[] = [
  { label: 'Minor second 1.067', value: 1.067 },
  { label: 'Major second 1.125', value: 1.125 },
  { label: 'Minor third 1.2', value: 1.2 },
  { label: 'Major third 1.25', value: 1.25 },
  { label: 'Perfect fourth 1.333', value: 4 / 3 },
  { label: 'Perfect fifth 1.5', value: 1.5 },
  { label: 'Golden ratio 1.618', value: PHI },
]

export type SpacingOptions = {
  base: number
  mode: 'linear' | 'ratio'
  /** Pixels added per step (linear), or the multiplier per step (ratio). */
  step: number
  count: number
  names: 'tshirt' | 'numeric'
  unit: 'px' | 'rem'
  rootSize: number
}

export type SpacingToken = { name: string; px: number; value: string }

const TSHIRT = ['3xs', '2xs', 'xs', 'sm', 'md', 'lg', 'xl', '2xl', '3xl', '4xl', '5xl', '6xl', '7xl', '8xl']

/** T-shirt names starting at xs (seven steps run xs to 3xl); past 12 steps they reach down to 2xs and 3xs. */
export function tshirtNames(count: number): string[] {
  const n = Math.max(1, Math.min(TSHIRT.length, count))
  const start = Math.max(0, Math.min(2, TSHIRT.length - n))
  return TSHIRT.slice(start, start + n)
}

export function spacingScale(options: SpacingOptions): SpacingToken[] {
  const count = Math.max(1, Math.min(14, Math.round(options.count)))
  const names = options.names === 'tshirt' ? tshirtNames(count) : Array.from({ length: count }, (_, i) => String(i + 1))
  return names.map((name, i) => {
    const px = options.mode === 'linear' ? options.base + options.step * i : options.base * options.step ** i
    const rounded = round(px, 2)
    const value = options.unit === 'rem' ? `${round(rounded / (options.rootSize || 16), 4)}rem` : `${rounded}px`
    return { name, px: rounded, value }
  })
}

export function spacingCss(tokens: SpacingToken[], prefix = 'space'): string {
  return `:root {\n${tokens.map((t) => `  --${prefix}-${t.name}: ${t.value};`).join('\n')}\n}`
}

export function spacingTailwind(tokens: SpacingToken[]): string {
  const key = (name: string) => (/^[a-z_$][\w$]*$/i.test(name) ? name : `'${name}'`)
  return `// tailwind.config.js\nexport default {\n  theme: {\n    extend: {\n      spacing: {\n${tokens.map((t) => `        ${key(t.name)}: '${t.value}',`).join('\n')}\n      },\n    },\n  },\n}`
}

export function spacingJson(tokens: SpacingToken[]): string {
  return JSON.stringify(Object.fromEntries(tokens.map((t) => [t.name, t.value])), null, 2)
}
