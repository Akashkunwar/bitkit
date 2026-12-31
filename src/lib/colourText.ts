import type { Rgb } from './contrast'
import { oklchToSrgb } from './tailwind'

/** Reads a colour the way people write one: hex, rgb(), hsl(), hwb(), oklch() or a CSS name. */

export type Colour = Rgb & {
  /** 0 is clear, 1 is solid. */
  alpha: number
  /** True when an oklch() colour is outside what sRGB can show, so the nearest one is used. */
  clipped: boolean
}

/** The CSS colour names. Each hex has no #, and the shortest form that means the same. */
const NAMES =
  'aliceblue f0f8ff antiquewhite faebd7 aqua 0ff aquamarine 7fffd4 azure f0ffff beige f5f5dc bisque ffe4c4 black 000 blanchedalmond ffebcd blue 00f blueviolet 8a2be2 brown a52a2a burlywood deb887 cadetblue 5f9ea0 chartreuse 7fff00 chocolate d2691e coral ff7f50 cornflowerblue 6495ed cornsilk fff8dc crimson dc143c cyan 0ff darkblue 00008b darkcyan 008b8b darkgoldenrod b8860b darkgray a9a9a9 darkgreen 006400 darkgrey a9a9a9 darkkhaki bdb76b darkmagenta 8b008b darkolivegreen 556b2f darkorange ff8c00 darkorchid 9932cc darkred 8b0000 darksalmon e9967a darkseagreen 8fbc8f darkslateblue 483d8b darkslategray 2f4f4f darkslategrey 2f4f4f darkturquoise 00ced1 darkviolet 9400d3 deeppink ff1493 deepskyblue 00bfff dimgray 696969 dimgrey 696969 dodgerblue 1e90ff firebrick b22222 floralwhite fffaf0 forestgreen 228b22 fuchsia f0f gainsboro dcdcdc ghostwhite f8f8ff gold ffd700 goldenrod daa520 gray 808080 green 008000 greenyellow adff2f grey 808080 honeydew f0fff0 hotpink ff69b4 indianred cd5c5c indigo 4b0082 ivory fffff0 khaki f0e68c lavender e6e6fa lavenderblush fff0f5 lawngreen 7cfc00 lemonchiffon fffacd lightblue add8e6 lightcoral f08080 lightcyan e0ffff lightgoldenrodyellow fafad2 lightgray d3d3d3 lightgreen 90ee90 lightgrey d3d3d3 lightpink ffb6c1 lightsalmon ffa07a lightseagreen 20b2aa lightskyblue 87cefa lightslategray 789 lightslategrey 789 lightsteelblue b0c4de lightyellow ffffe0 lime 0f0 limegreen 32cd32 linen faf0e6 magenta f0f maroon 800000 mediumaquamarine 66cdaa mediumblue 0000cd mediumorchid ba55d3 mediumpurple 9370db mediumseagreen 3cb371 mediumslateblue 7b68ee mediumspringgreen 00fa9a mediumturquoise 48d1cc mediumvioletred c71585 midnightblue 191970 mintcream f5fffa mistyrose ffe4e1 moccasin ffe4b5 navajowhite ffdead navy 000080 oldlace fdf5e6 olive 808000 olivedrab 6b8e23 orange ffa500 orangered ff4500 orchid da70d6 palegoldenrod eee8aa palegreen 98fb98 paleturquoise afeeee palevioletred db7093 papayawhip ffefd5 peachpuff ffdab9 peru cd853f pink ffc0cb plum dda0dd powderblue b0e0e6 purple 800080 rebeccapurple 639 red f00 rosybrown bc8f8f royalblue 4169e1 saddlebrown 8b4513 salmon fa8072 sandybrown f4a460 seagreen 2e8b57 seashell fff5ee sienna a0522d silver c0c0c0 skyblue 87ceeb slateblue 6a5acd slategray 708090 slategrey 708090 snow fffafa springgreen 00ff7f steelblue 4682b4 tan d2b48c teal 008080 thistle d8bfd8 tomato ff6347 turquoise 40e0d0 violet ee82ee wheat f5deb3 white fff whitesmoke f5f5f5 yellow ff0 yellowgreen 9acd32'

let names: Map<string, string> | null = null
function nameToHex(name: string): string | undefined {
  if (!names) {
    const words = NAMES.split(' ')
    names = new Map(words.flatMap((word, i) => (i % 2 ? [] : [[word, words[i + 1]] as const])))
  }
  return names.get(name)
}

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value))

function fromHex(digits: string): Colour | null {
  if (![3, 4, 6, 8].includes(digits.length)) return null
  const full = digits.length < 6 ? [...digits].map((d) => d + d).join('') : digits
  const at = (i: number) => Number.parseInt(full.slice(i, i + 2), 16)
  return { r: at(0), g: at(2), b: at(4), alpha: full.length === 8 ? at(6) / 255 : 1, clipped: false }
}

type Part = { value: number; unit: string }

function readPart(text: string): Part | null {
  if (/^none$/i.test(text)) return { value: 0, unit: '' }
  const match = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(%|deg|rad|grad|turn)?$/i.exec(text)
  return match ? { value: Number(match[1]), unit: (match[2] ?? '').toLowerCase() } : null
}

/** A number, or a percentage of `whole`. */
const amount = ({ value, unit }: Part, whole: number) =>
  unit === '%' ? (value / 100) * whole : unit === '' ? value : Number.NaN

const TURN: Record<string, number> = { '': 1, deg: 1, rad: 180 / Math.PI, grad: 0.9, turn: 360 }
const angle = ({ value, unit }: Part) => (((value * (TURN[unit] ?? Number.NaN)) % 360) + 360) % 360

/** hsl() and hwb() share the hue wheel: each channel runs from `low` to `high`. */
function hueChannels(hue: number, low: number, high: number): [number, number, number] {
  const channel = (n: number) => {
    const k = (n + hue / 30) % 12
    return low + ((high - low) * (1 - clamp(Math.min(k - 3, 9 - k), -1, 1))) / 2
  }
  return [channel(0), channel(8), channel(4)]
}

function fromCall(name: string, inside: string): Colour | null {
  const [main, slash, ...more] = inside.split('/')
  if (more.length) return null
  const commas = main.includes(',')
  const texts = commas ? main.split(',').map((part) => part.trim()) : main.trim().split(/\s+/)
  if (slash !== undefined) texts.push(slash.trim())
  if (texts.length < 3 || texts.length > 4 || (texts.length === 4 && !commas && slash === undefined)) return null
  const parts = texts.map(readPart)
  if (parts.some((part) => !part)) return null
  const [a, b, c, last] = parts as Part[]
  const alpha = last ? clamp(amount(last, 1), 0, 1) : 1
  let rgb: number[]
  let clipped = false
  if (name === 'rgb') {
    rgb = [a, b, c].map((part) => clamp(amount(part, 255), 0, 255) / 255)
  } else if (name === 'oklch') {
    const raw = oklchToSrgb({ l: clamp(amount(a, 1), 0, 1), c: Math.max(0, amount(b, 0.4)), h: angle(c) })
    clipped = raw.some((v) => v < -0.002 || v > 1.002)
    rgb = raw.map((v) => clamp(v, 0, 1))
  } else {
    if (a.unit === '%') return null
    const share = (part: Part) => clamp(part.unit === '' || part.unit === '%' ? part.value : Number.NaN, 0, 100) / 100
    const hue = angle(a)
    if (name === 'hsl') {
      const light = share(c)
      const depth = share(b) * Math.min(light, 1 - light)
      rgb = hueChannels(hue, light - depth, light + depth)
    } else {
      const white = share(b)
      const black = share(c)
      rgb = white + black >= 1 ? Array(3).fill(white / (white + black)) : hueChannels(hue, white, 1 - black)
    }
  }
  if (!rgb.every(Number.isFinite) || !Number.isFinite(alpha)) return null
  const [r, g, bl] = rgb.map((v) => Math.round(v * 255))
  return { r, g, b: bl, alpha, clipped }
}

/** The colour, or null when the text is not one. Never guesses. */
export function parseColour(text: string): Colour | null {
  const value = text.trim().replace(/;$/, '').trim().toLowerCase()
  const hex = /^#?([\da-f]{3,8})$/.exec(value)
  if (hex) return fromHex(hex[1])
  const call = /^(rgb|hsl|hwb|oklch)a?\(([^()]*)\)$/.exec(value)
  if (call) return fromCall(call[1], call[2])
  const named = nameToHex(value)
  return named ? fromHex(named) : null
}

export const isColourText = (value: unknown): boolean => typeof value === 'string' && parseColour(value) !== null

/** What a see-through colour looks like on top of a solid one. */
export function flatten(top: Colour, below: Rgb): Rgb {
  const mix = (a: number, b: number) => Math.round(a * top.alpha + b * (1 - top.alpha))
  return { r: mix(top.r, below.r), g: mix(top.g, below.g), b: mix(top.b, below.b) }
}

export type NamedColour = { name: string; colour: Colour }

const ANY_COLOUR = /#[\da-f]{3,8}\b|\b(?:rgb|hsl|hwb|oklch)a?\([^()]*\)/gi

/**
 * Finds the colours in a pasted list: hex codes, "brand: #1c5e41", CSS
 * variables, SCSS or a Tailwind config. `skipped` holds the lines that looked
 * like they should have one but could not be read.
 */
export function readColourList(text: string): { colours: NamedColour[]; skipped: string[] } {
  const colours: NamedColour[] = []
  const skipped: string[] = []
  const add = (name: string, colour: Colour) => {
    if (!colours.some((item) => item.name === name && sameColour(item.colour, colour))) colours.push({ name, colour })
  }
  for (const line of text.split(/\r?\n/)) {
    let from = 0
    let found = 0
    for (const match of line.matchAll(ANY_COLOUR)) {
      const colour = parseColour(match[0])
      const label = tidyName(line.slice(from, match.index))
      from = match.index + match[0].length
      found += 1
      if (colour) add(label, colour)
      else skipped.push(match[0])
    }
    if (found) continue
    // No hex or function: a line of CSS names, such as "white, tomato" or "ink: black".
    for (const piece of line.split(/[,;]/)) {
      const [first, second] = piece.includes(':') ? piece.split(':') : ['', piece]
      const word = second.trim()
      if (!word || /^[{}()[\]\s]*$/.test(word) || /^(?:\/\/|\/\*|\*|@|:root|\.|--[\w-]+$)/.test(piece.trim())) continue
      const colour = parseColour(word)
      if (colour) add(tidyName(first) || word.toLowerCase(), colour)
      else skipped.push(piece.trim().slice(0, 40))
    }
  }
  return { colours, skipped }
}

const sameColour = (a: Colour, b: Colour) => a.r === b.r && a.g === b.g && a.b === b.b && a.alpha === b.alpha

/** "  --color-brand-500: " becomes "brand-500". */
function tidyName(text: string): string {
  return text
    .replace(/^.*[,;{]/, '')
    .replace(/["'`:=\s]+$/, '')
    .replace(/^["'`\s$*-]+/, '')
    .replace(/^color-/, '')
    .trim()
    .slice(0, 30)
}
