/**
 * Makes palettes that hang together. Hues come from a rule on the colour
 * wheel, lightness from an even ladder, all in OKLCH so that equal steps look
 * equal. Locked colours stay, and the rest is built around them.
 */
import { fitSrgb, hexToOklch, oklchToHex } from './tailwind'

export type Harmony = 'any' | 'analogous' | 'complementary' | 'split' | 'triadic' | 'square' | 'mono'

export const HARMONIES: { id: Harmony; en: string; hi: string }[] = [
  { id: 'any', en: 'Any that go together', hi: 'जो साथ जँचें' },
  { id: 'analogous', en: 'Neighbours', hi: 'पास के रंग' },
  { id: 'complementary', en: 'Opposites', hi: 'आमने-सामने के रंग' },
  { id: 'split', en: 'Split opposites', hi: 'बँटे हुए आमने-सामने' },
  { id: 'triadic', en: 'Three apart', hi: 'तीन बराबर दूरी के' },
  { id: 'square', en: 'Four apart', hi: 'चार बराबर दूरी के' },
  { id: 'mono', en: 'One colour, light to dark', hi: 'एक रंग, हल्के से गहरा' },
]

const TURNS: Record<Exclude<Harmony, 'any'>, number[]> = {
  analogous: [0, 28, -28, 52, -52],
  complementary: [0, 180],
  split: [0, 152, 208],
  triadic: [0, 120, 240],
  square: [0, 90, 180, 270],
  mono: [0],
}

export const FEWEST = 2
export const MOST = 8

type Options = {
  count: number
  harmony: Harmony
  /** The colours to keep, by place. */
  locked?: readonly (string | null)[]
  random?: () => number
}

const distance = (a: string, b: string) => {
  const [p, q] = [hexToOklch(a), hexToOklch(b)]
  const rad = Math.PI / 180
  return Math.hypot(
    p.l - q.l,
    p.c * Math.cos(p.h * rad) - q.c * Math.cos(q.h * rad),
    p.c * Math.sin(p.h * rad) - q.c * Math.sin(q.h * rad),
  )
}

/** How far apart the two closest colours are. */
export function closest(colours: readonly string[]): number {
  let least = Infinity
  colours.forEach((a, i) => colours.slice(i + 1).forEach((b) => (least = Math.min(least, distance(a, b)))))
  return least
}

function attempt({ count, harmony, locked = [], random = Math.random }: Options): string[] {
  const between = (low: number, high: number) => low + random() * (high - low)
  const kept = locked.slice(0, count).map((hex) => (hex ? hexToOklch(hex) : null))
  const lead = kept.find((colour) => colour && colour.c > 0.03)
  const rules = Object.keys(TURNS) as (keyof typeof TURNS)[]
  const turns = TURNS[harmony === 'any' ? rules[Math.floor(random() * rules.length)] : harmony]
  const base = lead ? lead.h : random() * 360
  const chroma = harmony === 'mono' ? between(0.09, 0.19) : between(0.07, 0.18)
  const dark = between(0.24, 0.36)
  const light = between(0.88, 0.95)
  const down = random() < 0.5
  // Which hue goes first is left to chance, or every palette would open with the same one.
  const offset = Math.floor(random() * turns.length)
  return Array.from({ length: count }, (_, i) => {
    const own = locked[i]
    if (own) return own
    const step = count === 1 ? 0.5 : i / (count - 1)
    const l = dark + (light - dark) * (down ? 1 - step : step) + between(-0.03, 0.03)
    const h = (base + turns[(i + offset) % turns.length] + between(-7, 7) + 360) % 360
    // The lightest and darkest look muddy or neon with as much colour as the middle.
    const c = chroma * (1 - Math.abs(l - 0.62) * 1.5) * between(0.85, 1.15)
    return oklchToHex(fitSrgb({ l, c: Math.max(0.012, c), h }))
  })
}

/** `count` colours by the rule. The same `random` gives the same palette. */
export function makePalette(options: Options): string[] {
  let best = attempt(options)
  for (let round = 0; round < 12 && closest(best) < 0.07; round += 1) {
    const next = attempt(options)
    if (closest(next) > closest(best)) best = next
  }
  return best
}

/** Ready palettes, by the mood people look for. */
export const READY_PALETTES: { id: string; en: string; hi: string; colours: string[] }[] = [
  { id: 'monsoon', en: 'Monsoon', hi: 'बरसात', colours: ['#1f2a37', '#3e5c76', '#748cab', '#a9c5a0', '#f0ebd8'] },
  { id: 'marigold', en: 'Marigold', hi: 'गेंदा', colours: ['#5f0f40', '#c1440e', '#f08a24', '#ffc145', '#fff3d6'] },
  { id: 'sea', en: 'Seaside', hi: 'समुद्र किनारा', colours: ['#0b3c49', '#19747e', '#70c1b3', '#f3ddb3', '#f78764'] },
  { id: 'forest', en: 'Forest', hi: 'जंगल', colours: ['#17301c', '#3a5a40', '#7a9e7e', '#c9d8b6', '#b5651d'] },
  {
    id: 'candy',
    en: 'Sweet shop',
    hi: 'मिठाई की दुकान',
    colours: ['#ff70a6', '#ffb3c6', '#ffe5ec', '#a0e7e5', '#7b68ee'],
  },
  {
    id: 'pastel',
    en: 'Soft pastel',
    hi: 'हल्के पेस्टल',
    colours: ['#f8d7da', '#fcefc9', '#d7efd9', '#cfe5f7', '#e3d5f2'],
  },
  { id: 'night', en: 'City night', hi: 'शहर की रात', colours: ['#0d1021', '#2b2d6e', '#7b2cbf', '#f72585', '#ffd166'] },
  {
    id: 'earth',
    en: 'Clay pots',
    hi: 'मिट्टी के बर्तन',
    colours: ['#3c2a21', '#8a4b32', '#c87f55', '#e6c9a8', '#6b7a5c'],
  },
  {
    id: 'mint',
    en: 'Fresh mint',
    hi: 'ताज़ा पुदीना',
    colours: ['#07443d', '#118a7e', '#5fd3bc', '#c8f4e8', '#ff9f68'],
  },
  {
    id: 'office',
    en: 'Calm and clear',
    hi: 'शांत और साफ़',
    colours: ['#14213d', '#33658a', '#86bbd8', '#eef2f5', '#f6ae2d'],
  },
  { id: 'berry', en: 'Berries', hi: 'जामुन', colours: ['#2d0a31', '#6a1b4d', '#b33771', '#e8a0bf', '#f7e8ee'] },
  { id: 'grey', en: 'Warm greys', hi: 'गर्म धूसर', colours: ['#22211f', '#55524d', '#8f8a82', '#cbc6bd', '#f4f1ea'] },
]
