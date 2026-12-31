/** Puts a list of colours to work on a page: which is the paper, which the ink, which the buttons. */
import { flatten, type Colour } from './colourText'
import { contrastRatio, parseHex, rgbToHex, UI_CONTRAST, type Rgb } from './contrast'
import { hexToOklch, oklchToHex } from './tailwind'

export const ROLES = ['background', 'surface', 'text', 'primary', 'accent'] as const
export type Role = (typeof ROLES)[number]
export type SiteColours = Record<Role, string>

export const SAMPLE_COLOURS: SiteColours = {
  background: '#fbfaf5',
  surface: '#ffffff',
  text: '#1f2421',
  primary: '#1c5e41',
  accent: '#d97706',
}

const rgb = (hex: string): Rgb => parseHex(hex) ?? { r: 0, g: 0, b: 0 }
const ratio = (a: string, b: string) => contrastRatio(rgb(a), rgb(b))
const apart = (a: number, b: number) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b))

export const mix = (a: string, b: string, share: number): string => {
  const [x, y] = [rgb(a), rgb(b)]
  const at = (key: keyof Rgb) => Math.round(x[key] * (1 - share) + y[key] * share)
  return rgbToHex({ r: at('r'), g: at('g'), b: at('b') })
}

/** Black or white, whichever is easier to read on this colour. */
export const wordsOn = (hex: string): string => (ratio('#ffffff', hex) >= ratio('#111111', hex) ? '#ffffff' : '#111111')

const NAMES: Record<Role, RegExp> = {
  background: /^(?:background|bg|page|paper|base|canvas)$/,
  surface: /^(?:surface|card|panel|muted-bg|elevated)$/,
  text: /^(?:text|ink|foreground|fg|body|on-background)$/,
  primary: /^(?:primary|brand|main)$/,
  accent: /^(?:accent|secondary|highlight)$/,
}

/**
 * Names come first ("primary", "ink"). Whatever is left is told apart by how
 * light and how strong each colour is. Null when there is nothing to go on.
 */
export function assignRoles(list: { name: string; colour: Colour }[]): SiteColours | null {
  if (!list.length) return null
  const all = list.map(({ name, colour }) => {
    const hex = rgbToHex(flatten(colour, { r: 255, g: 255, b: 255 }))
    return { name: name.toLowerCase().replace(/^(?:color|colour|clr|c)-/, ''), hex, ...hexToOklch(hex) }
  })
  const found: Partial<SiteColours> = {}
  for (const role of ROLES) found[role] = all.find((item) => NAMES[role].test(item.name))?.hex

  // A theme: scales called something-50 to something-950.
  const scales = new Map<string, Map<number, string>>()
  for (const item of all) {
    const parts = /^(.+)-(50|[1-9]00|950)$/.exec(item.name)
    if (!parts) continue
    const scale = scales.get(parts[1]) ?? new Map<number, string>()
    scales.set(parts[1], scale.set(Number(parts[2]), item.hex))
  }
  if (scales.size) {
    const strong = [...scales].filter(([, steps]) => hexToOklch(steps.get(500) ?? [...steps.values()][0]).c > 0.04)
    const pick = (role: Role) => strong.find(([name]) => NAMES[role].test(name))
    const main = pick('primary') ?? strong[0] ?? [...scales][0]
    const other = pick('accent') ?? strong.find((entry) => entry !== main) ?? main
    const step = (scale: Map<number, string>, ...wanted: number[]) =>
      wanted.map((at) => scale.get(at)).find(Boolean) ?? [...scale.values()][Math.floor(scale.size / 2)]
    found.primary ??= step(main[1], 700, 600, 800)
    found.accent ??= step(other[1], 600, 500, 700)
    found.background ??= mix(step(main[1], 50, 100), '#ffffff', 0.5)
    found.text ??= step(main[1], 950, 900)
  }

  const used = new Set(Object.values(found))
  const free = all.filter((item) => !used.has(item.hex))
  const take = (
    test: (item: (typeof all)[number]) => boolean,
    order: (a: (typeof all)[number], b: (typeof all)[number]) => number,
  ) => {
    const best = free.filter(test).sort(order)[0]
    if (best) free.splice(free.indexOf(best), 1)
    return best?.hex
  }
  found.background ??= take(
    (item) => item.l > 0.88,
    (a, b) => b.l - a.l,
  )
  found.text ??= take(
    (item) => item.l < 0.38,
    (a, b) => a.l - b.l,
  )
  found.primary ??= take(
    () => true,
    (a, b) => b.c - a.c,
  )
  const primary = hexToOklch(found.primary ?? all[0].hex)
  found.accent ??=
    take(
      (item) => item.c > 0.04 && apart(item.h, primary.h) > 25,
      (a, b) => b.c - a.c,
    ) ??
    take(
      (item) => item.c > 0.04,
      (a, b) => b.c - a.c,
    )
  found.surface ??= take(
    (item) => item.l > 0.88,
    (a, b) => b.l - a.l,
  )

  const main = found.primary ?? all[0].hex
  const background = found.background ?? oklchToHex({ l: 0.985, c: Math.min(primary.c, 0.008), h: primary.h })
  return {
    background,
    surface:
      found.surface ??
      (hexToOklch(background).l > 0.5 ? mix(background, '#ffffff', 0.7) : mix(background, '#ffffff', 0.07)),
    text:
      found.text ??
      (hexToOklch(background).l > 0.5
        ? oklchToHex({ l: 0.24, c: Math.min(primary.c, 0.03), h: primary.h })
        : '#f4f4f2'),
    primary: main,
    accent: found.accent ?? oklchToHex({ l: 0.62, c: Math.max(0.12, primary.c), h: (primary.h + 150) % 360 }),
  }
}

/** The same colours for a dark page: dark paper, light ink, and brighter buttons in the same hues. */
export function darkFrom(light: SiteColours): SiteColours {
  const paper = hexToOklch(light.background)
  const main = hexToOklch(light.primary)
  const accent = hexToOklch(light.accent)
  const hue = paper.c > 0.004 ? paper.h : main.h
  const tint = Math.min(0.015, Math.max(paper.c, 0.008))
  return {
    background: oklchToHex({ l: 0.18, c: tint, h: hue }),
    surface: oklchToHex({ l: 0.235, c: tint, h: hue }),
    text: oklchToHex({ l: 0.94, c: 0.008, h: hue }),
    primary: oklchToHex({ l: Math.max(0.76, main.l), c: Math.min(main.c, 0.15), h: main.h }),
    accent: oklchToHex({ l: Math.max(0.78, accent.l), c: Math.min(accent.c, 0.15), h: accent.h }),
  }
}

/** The quieter words under a heading. */
export const quietText = (colours: SiteColours): string => mix(colours.text, colours.surface, 0.32)

/** The nearest colour of the same hue that is easy enough to see, or null when there is none. */
export function nudge(front: string, back: string, need: number): string | null {
  const start = hexToOklch(front)
  const away = hexToOklch(back).l > 0.55 ? -1 : 1
  for (const way of [away, -away]) {
    for (let step = 1; step <= 100; step += 1) {
      const l = start.l + way * step * 0.01
      if (l < 0 || l > 1) break
      const hex = oklchToHex({ l, c: start.c * (l < 0.12 || l > 0.95 ? 0.4 : 1), h: start.h })
      if (ratio(hex, back) >= need) return hex
    }
  }
  return null
}

export const PLACES = ['words', 'cardWords', 'quiet', 'links', 'button', 'chart'] as const
export type Place = (typeof PLACES)[number]
export type Warning = { place: Place; ratio: number; need: number; role: Role; fix: string | null }

/** The places on the sample page that some people could not read. */
export function siteWarnings(colours: SiteColours): Warning[] {
  const { background, surface, text, primary, accent } = colours
  const label = wordsOn(primary)
  const checks: { place: Place; front: string; back: string; need: number; role: Role }[] = [
    { place: 'words', front: text, back: background, need: 4.5, role: 'text' },
    { place: 'cardWords', front: text, back: surface, need: 4.5, role: 'text' },
    { place: 'quiet', front: quietText(colours), back: surface, need: 4.5, role: 'text' },
    { place: 'links', front: primary, back: background, need: 4.5, role: 'primary' },
    { place: 'button', front: label, back: primary, need: 4.5, role: 'primary' },
    { place: 'chart', front: accent, back: surface, need: UI_CONTRAST, role: 'accent' },
  ]
  return checks.flatMap(({ place, front, back, need, role }) => {
    const now = ratio(front, back)
    if (now >= need) return []
    let fix: string | null
    if (place === 'button') fix = nudge(primary, label, need)
    else if (place === 'quiet') {
      // Only the ink itself can be changed, so it is moved until the quiet words pass too.
      const darker = [6, 8, 10, 12, 14, 16, 18, 20].map((goal) => nudge(text, surface, goal))
      fix = darker.find((next) => next && ratio(quietText({ ...colours, text: next }), surface) >= need) ?? null
    } else fix = nudge(front, back, need)
    return [{ place, ratio: now, need, role, fix }]
  })
}

/** The first fonts named in CSS sent by another tool. */
export function fontsIn(css: string): { heading?: string; body?: string } {
  const clean = (value: string | undefined) =>
    value
      ?.trim()
      .replace(/[<>{}]/g, '')
      .slice(0, 200) || undefined
  const sans = clean(/--font-(?:sans|body)\s*:\s*([^;}]+)/i.exec(css)?.[1])
  const display = clean(/--font-(?:display|heading|serif)\s*:\s*([^;}]+)/i.exec(css)?.[1])
  const heading = clean(/\bh1\b[^{}]*\{[^}]*font-family\s*:\s*([^;}]+)/i.exec(css)?.[1])
  const body = clean(/(?:\bp\b|\bbody\b)[^{}]*\{[^}]*font-family\s*:\s*([^;}]+)/i.exec(css)?.[1])
  return { heading: heading ?? display ?? sans, body: body ?? sans }
}

const vars = (colours: SiteColours, indent: string) =>
  [
    ...ROLES.map((role) => `${indent}--${role}: ${colours[role]};`),
    `${indent}--on-primary: ${wordsOn(colours.primary)};`,
    `${indent}--quiet: ${quietText(colours)};`,
  ].join('\n')

export function siteCss(light: SiteColours, dark: SiteColours, heading: string, body: string): string {
  return `:root {
  color-scheme: light dark;
${vars(light, '  ')}
  --font-heading: ${heading};
  --font-body: ${body};
}

@media (prefers-color-scheme: dark) {
  :root {
${vars(dark, '    ')}
  }
}

body {
  background: var(--background);
  color: var(--text);
  font-family: var(--font-body);
}

h1, h2, h3 {
  font-family: var(--font-heading);
}
`
}
