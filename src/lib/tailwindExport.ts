/** Colour scales written for Tailwind v4 and v3, plain CSS, SCSS and shadcn/ui. */
import { contrastRatio, parseHex, type Rgb } from './contrast'
import {
  buildThemeBlock,
  cssValue as value,
  fitSrgb,
  oklchString,
  oklchToHex,
  scaleOf,
  themeNames,
  type Oklch,
  type ThemeColor,
  type ThemeExtras,
} from './tailwind'

export const THEME_FORMATS = ['v4', 'v3', 'css', 'scss', 'shadcn', 'shadcn3'] as const
export type ThemeFormat = (typeof THEME_FORMATS)[number]

export const THEME_FILES: Record<ThemeFormat, { name: string; type: string }> = {
  v4: { name: 'theme.css', type: 'text/css' },
  v3: { name: 'tailwind.config.js', type: 'text/javascript' },
  css: { name: 'colours.css', type: 'text/css' },
  scss: { name: '_colours.scss', type: 'text/x-scss' },
  shadcn: { name: 'shadcn-theme.css', type: 'text/css' },
  shadcn3: { name: 'shadcn-theme-v3.css', type: 'text/css' },
}

const quote = (text: string) => `'${text.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`

/** "Inter, 'Segoe UI', sans-serif" as separate names. A comma inside quotes stays. */
export function fontNames(stack: string): string[] {
  const names = value(stack).match(/"[^"]*"|'[^']*'|[^,]+/g) ?? []
  return names.map((name) => name.trim().replace(/^(['"])(.*)\1$/, '$2')).filter(Boolean)
}

function config(colors: ThemeColor[], extras: ThemeExtras): string {
  const names = themeNames(colors)
  const lines = ['/** @type {import("tailwindcss").Config} */', 'export default {', '  theme: {', '    extend: {']
  lines.push('      colors: {')
  colors.forEach((color, index) => {
    lines.push(`        ${/^[a-z][a-z0-9]*$/.test(names[index]) ? names[index] : quote(names[index])}: {`)
    for (const { step, hex } of scaleOf(color)) lines.push(`          ${step}: '${hex}',`)
    lines.push('        },')
  })
  lines.push('      },')
  const fonts = [
    ['sans', fontNames(extras.fontSans)],
    ['mono', fontNames(extras.fontMono)],
  ] as const
  if (fonts.some(([, list]) => list.length)) {
    lines.push('      fontFamily: {')
    for (const [name, list] of fonts) if (list.length) lines.push(`        ${name}: [${list.map(quote).join(', ')}],`)
    lines.push('      },')
  }
  if (value(extras.radius)) lines.push(`      borderRadius: { lg: ${quote(value(extras.radius))} },`)
  lines.push('    },', '  },', '}')
  return lines.join('\n')
}

const cssHex = (colors: ThemeColor[]) =>
  [
    ':root {',
    themeNames(colors)
      .map((name, index) =>
        scaleOf(colors[index])
          .map(({ step, hex }) => `  --${name}-${step}: ${hex};`)
          .join('\n'),
      )
      .join('\n\n'),
    '}',
  ].join('\n')

const scss = (colors: ThemeColor[]) =>
  themeNames(colors)
    .map((name, index) => {
      const scale = scaleOf(colors[index])
      return [
        ...scale.map(({ step, hex }) => `$${name}-${step}: ${hex};`),
        '',
        `$${name}: (`,
        ...scale.map(({ step }) => `  ${step}: $${name}-${step},`),
        ');',
      ].join('\n')
    })
    .join('\n\n')

const WHITE: Oklch = { l: 1, c: 0, h: 0 }
const BLACK: Oklch = { l: 0, c: 0, h: 0 }
const rgbOf = (colour: Oklch) => parseHex(oklchToHex(fitSrgb(colour))) as Rgb
const ratio = (a: Oklch, b: Oklch) => contrastRatio(rgbOf(a), rgbOf(b))

/** The first of these that can be read on `back`, or else the clearest one. */
function readable(back: Oklch, choices: Oklch[]): Oklch {
  const good = choices.find((choice) => ratio(choice, back) >= 4.5)
  return good ?? [...choices].sort((a, b) => ratio(b, back) - ratio(a, back))[0]
}

type Tokens = [name: string, colour: Oklch][]

/**
 * The names shadcn/ui reads. The first colour becomes `primary`, exactly as it
 * was given. The second, if there is one, tints what is hovered. The greys take
 * a trace of the first colour's hue.
 */
export function shadcnTokens(colors: ThemeColor[]): { light: Tokens; dark: Tokens } {
  const first = scaleOf(colors[0])
  const second = colors[1] ? scaleOf(colors[1]) : null
  const at = (scale: typeof first, step: number) => scale.find((item) => item.step === step)!.value
  const main = (first.find((item) => item.exact) ?? first.find((item) => item.step === 600)!).value
  const hue = main.h
  const tint = Math.min(0.012, main.c / 8)
  const grey = (l: number): Oklch => fitSrgb({ l, c: tint, h: hue })
  const other = (index: number) => scaleOf(colors[index % colors.length])

  const make = (dark: boolean): Tokens => {
    const back = dark ? grey(0.15) : WHITE
    const ink = dark ? grey(0.985) : grey(0.17)
    const raised = dark ? grey(0.205) : WHITE
    const quiet = dark ? grey(0.27) : grey(0.965)
    // On a dark page the brand colour itself is kept when it stands out, else a lighter step takes over.
    const primary =
      !dark || ratio(main, raised) >= 3
        ? main
        : ([500, 400, 300, 200].map((step) => at(first, step)).find((colour) => ratio(colour, raised) >= 3) ??
          at(first, 200))
    const onPrimary = readable(primary, [at(first, 50), WHITE, at(first, 950), BLACK])
    const accent = second ? at(second, dark ? 900 : 100) : quiet
    const onAccent = second ? readable(accent, dark ? [at(second, 100), WHITE] : [at(second, 900), BLACK]) : ink
    const danger: Oklch = fitSrgb(dark ? { l: 0.704, c: 0.191, h: 22.2 } : { l: 0.55, c: 0.22, h: 27.3 })
    const line = dark ? grey(0.3) : grey(0.915)
    const chart = (dark ? [400, 300, 500, 200, 600] : [600, 400, 700, 300, 800]).map((step, index) =>
      at(other(index), step),
    )
    return [
      ['background', back],
      ['foreground', ink],
      ['card', raised],
      ['card-foreground', ink],
      ['popover', raised],
      ['popover-foreground', ink],
      ['primary', primary],
      ['primary-foreground', onPrimary],
      ['secondary', quiet],
      ['secondary-foreground', ink],
      ['muted', quiet],
      ['muted-foreground', dark ? grey(0.72) : grey(0.5)],
      ['accent', accent],
      ['accent-foreground', onAccent],
      ['destructive', danger],
      ['destructive-foreground', readable(danger, [WHITE, BLACK])],
      ['border', line],
      ['input', line],
      ['ring', primary],
      ...chart.map((colour, index): Tokens[number] => [`chart-${index + 1}`, colour]),
      ['sidebar', dark ? raised : grey(0.985)],
      ['sidebar-foreground', ink],
      ['sidebar-primary', primary],
      ['sidebar-primary-foreground', onPrimary],
      ['sidebar-accent', accent],
      ['sidebar-accent-foreground', onAccent],
      ['sidebar-border', line],
      ['sidebar-ring', primary],
    ]
  }
  return { light: make(false), dark: make(true) }
}

/** "154.5 54.1% 23.9%", with as many decimals as it takes to give the same hex back. */
export function hslNumbers(hex: string): string {
  const { r, g, b } = parseHex(hex) as Rgb
  const [red, green, blue] = [r / 255, g / 255, b / 255]
  const high = Math.max(red, green, blue)
  const low = Math.min(red, green, blue)
  const span = high - low
  const l = (high + low) / 2
  const s = span === 0 ? 0 : span / (1 - Math.abs(2 * l - 1))
  let h = 0
  if (span) {
    if (high === red) h = ((green - blue) / span + 6) % 6
    else if (high === green) h = (blue - red) / span + 2
    else h = (red - green) / span + 4
  }
  const back = (hue: number, sat: number, light: number) => {
    const part = (n: number) => {
      const k = (n + hue / 30) % 12
      return Math.round(255 * (light - sat * Math.min(light, 1 - light) * Math.max(-1, Math.min(k - 3, 9 - k, 1))))
    }
    return part(0) === r && part(8) === g && part(4) === b
  }
  for (const digits of [1, 2, 3]) {
    const [hue, sat, light] = [h * 60, s * 100, l * 100].map((n) => Number(n.toFixed(digits)))
    if (digits === 3 || back(hue, sat / 100, light / 100)) return `${hue} ${sat}% ${light}%`
  }
  return ''
}

function shadcn(colors: ThemeColor[], extras: ThemeExtras, hsl: boolean): string {
  const { light, dark } = shadcnTokens(colors)
  const write = (tokens: Tokens, pad: string) =>
    tokens.map(([name, colour]) => {
      const text = hsl ? hslNumbers(oklchToHex(fitSrgb(colour))) : oklchString(colour)
      return `${pad}--${name}: ${text};`
    })
  const radius = value(extras.radius)
  const pad = hsl ? '    ' : '  '
  const block = (name: string, lines: string[]) =>
    hsl ? [`  ${name} {`, ...lines, '  }'] : [`${name} {`, ...lines, '}']
  const body = [
    ...block(':root', [...(radius ? [`${pad}--radius: ${radius};`] : []), ...write(light, pad)]),
    '',
    ...block('.dark', write(dark, pad)),
  ]
  return (hsl ? ['@layer base {', ...body, '}'] : body).join('\n')
}

export function exportTheme(format: ThemeFormat, colors: ThemeColor[], extras: ThemeExtras): string {
  switch (format) {
    case 'v4':
      return buildThemeBlock(colors, extras)
    case 'v3':
      return config(colors, extras)
    case 'css':
      return cssHex(colors)
    case 'scss':
      return scss(colors)
    case 'shadcn':
      return shadcn(colors, extras, false)
    case 'shadcn3':
      return shadcn(colors, extras, true)
  }
}
