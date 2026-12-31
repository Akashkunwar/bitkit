import { formatColor } from './colorPick'
import { parseHex } from './colorMix'
import { plainDigits } from './digits'
import { oklchToHex } from './tailwind'

/**
 * Unbiased random integer in [0, max) via rejection sampling: on 32 bits, and
 * on 53 for a larger `max`, which is as far as whole numbers go.
 */
export function randomInt(max: number): number {
  if (max <= 1) return 0
  const wide = max > 2 ** 32
  const all = wide ? 2 ** 53 : 2 ** 32
  const limit = all - (all % max)
  const buf = new Uint32Array(wide ? 2 : 1)
  for (;;) {
    crypto.getRandomValues(buf)
    const drawn = wide ? (buf[1] & 0x1fffff) * 2 ** 32 + buf[0] : buf[0]
    if (drawn < limit) return drawn % max
  }
}

export function pickOne<T>(items: T[]): T | null {
  return items.length ? items[randomInt(items.length)] : null
}

/** Fisher–Yates, so every ordering is equally likely. */
export function shuffle<T>(items: T[]): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1)
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

export function pickMany<T>(items: T[], count: number, allowRepeats = false): T[] {
  if (!items.length || count <= 0) return []
  if (allowRepeats) return Array.from({ length: count }, () => items[randomInt(items.length)])
  return shuffle(items).slice(0, Math.min(count, items.length))
}

/**
 * Splits into teams as evenly as possible. Remainder members are spread one
 * per team rather than piled onto the last one.
 */
export function makeTeams<T>(items: T[], teamCount: number): T[][] {
  if (teamCount < 1) return [items]
  const pool = shuffle(items)
  const teams: T[][] = Array.from({ length: teamCount }, () => [])
  pool.forEach((item, i) => teams[i % teamCount].push(item))
  return teams
}

/** Dice you can buy. */
export const SIDES = [4, 6, 8, 10, 12, 20, 100]

export function rollDice(sides: number, count: number): number[] {
  return Array.from({ length: Math.max(1, count) }, () => randomInt(Math.max(2, sides)) + 1)
}

export function flipCoins(count: number): ('Heads' | 'Tails')[] {
  return Array.from({ length: Math.max(1, count) }, () => (randomInt(2) ? 'Heads' : 'Tails'))
}

/* ---------- Numbers ---------- */

export const MOST_NUMBERS = 1000

/** What is wrong with a draw. `size` is how many different numbers the range has. */
export type DrawProblem = { kind: 'range' } | { kind: 'count' } | { kind: 'few'; size: number }

/**
 * Whole numbers from `min` to `max`, both included, in the order they were
 * drawn. The range is never written out, so it may be as long as numbers go.
 */
export function drawNumbers(
  min: number,
  max: number,
  count: number,
  unique: boolean,
  rand: RandomSource = randomInt,
): number[] | DrawProblem {
  const low = Math.min(min, max)
  const size = Math.abs(max - min) + 1
  if (![min, max, size].every(Number.isSafeInteger)) return { kind: 'range' }
  if (!Number.isInteger(count) || count < 1 || count > MOST_NUMBERS) return { kind: 'count' }
  if (!unique) return Array.from({ length: count }, () => low + rand(size))
  if (count > size) return { kind: 'few', size }
  // The start of a shuffle that writes down only the places it has touched.
  const moved = new Map<number, number>()
  return Array.from({ length: count }, (_, i) => {
    const from = i + rand(size - i)
    const drawn = moved.get(from) ?? from
    moved.set(from, moved.get(i) ?? i)
    return low + drawn
  })
}

/* ---------- The list and the wheel ---------- */

/**
 * One entry on each line. Commas part the entries only when everything stands
 * on a single line, so "Smith, John" in a list of lines stays whole.
 */
export function parseEntries(input: string): string[] {
  const lines = input.split(/\r\n?|\n/)
  const filled = lines.map((line) => line.trim()).filter(Boolean)
  if (filled.length !== 1 || lines.length > 2) return filled
  return filled[0]
    .split(/[,，،]/)
    .map((entry) => entry.trim())
    .filter(Boolean)
}

/** The text that parseEntries reads back as exactly these entries. */
export function joinEntries(entries: string[]): string {
  const text = entries.join('\n')
  return entries.length === 1 && /[,，،]/.test(text) ? `${text}\n\n` : text
}

export type WheelEntry = { label: string; weight: number }

/** "Asha * 3" has three chances. Without a number it is one. */
export function readWeight(entry: string): WheelEntry {
  const found = /^(.*\S)\s*[*×]\s*(\p{Nd}{1,3})$/u.exec(entry)
  const weight = found ? Number(plainDigits(found[2])) : 0
  return found && weight ? { label: found[1], weight } : { label: entry, weight: 1 }
}

/** The index of one of them, each as likely as its weight. */
export function pickWeighted(weights: number[], rand: RandomSource = randomInt): number {
  let left = rand(weights.reduce((sum, weight) => sum + weight, 0))
  for (let i = 0; i < weights.length; i += 1) {
    left -= weights[i]
    if (left < 0) return i
  }
  return weights.length - 1
}

export type Slice = { label: string; start: number; end: number; colour: string }

/**
 * Hues spaced by the golden angle stay distinct however many slices there are,
 * and one lightness for all keeps the white names readable on each of them.
 */
export function wheelSlices(entries: string[], weights?: number[]): Slice[] {
  const total = weights?.reduce((sum, weight) => sum + weight, 0) ?? entries.length
  const step = (Math.PI * 2) / Math.max(1, total)
  let from = 0
  return entries.map((label, i) => {
    const start = from * step
    from += weights?.[i] ?? 1
    return { label, start, end: from * step, colour: oklchToHex({ l: 0.52, c: 0.13, h: (i * 137.508) % 360 }) }
  })
}

/** Where the pointer sits, in the same clockwise-from-3-o'clock degrees the slices use: the top. */
const POINTER_DEG = 270

/**
 * The rotation that brings the middle of slice `index` under the pointer.
 *
 * `current` is the rotation the wheel already has. The answer is always at
 * least `turns` full turns past it, so every spin goes forward and lands
 * exactly, however many spins came before.
 */
export function angleForIndex(index: number, total: number, turns = 5, current = 0): number {
  const step = 360 / Math.max(1, total)
  return angleForCentre(index * step + step / 2, turns, current)
}

/** The same for a wheel whose slices differ in size. `centre` is in degrees. */
export function angleForCentre(centre: number, turns = 5, current = 0): number {
  const from = current + turns * 360
  const rest = (((POINTER_DEG - centre - from) % 360) + 360) % 360
  return from + rest
}

/* ---------- Names ---------- */

/** An integer in [0, max). Injectable so tests can be deterministic. */
export type RandomSource = (max: number) => number

export type NameSet = 'indian' | 'international' | 'both'
export type NamePart = 'first' | 'last' | 'full'

/** Small, common, mixed-gender lists. Enough for sample data and games, not a census. */
export const NAMES = {
  indian: {
    first: [
      'Aarav',
      'Aditi',
      'Advait',
      'Ananya',
      'Anika',
      'Arjun',
      'Aryan',
      'Bhavna',
      'Chetan',
      'Deepa',
      'Dev',
      'Diya',
      'Farhan',
      'Gauri',
      'Harsh',
      'Ira',
      'Ishaan',
      'Jaya',
      'Kabir',
      'Kavya',
      'Kiran',
      'Lakshmi',
      'Manav',
      'Meera',
      'Mohit',
      'Naina',
      'Neha',
      'Nikhil',
      'Pooja',
      'Pranav',
      'Priya',
      'Rahul',
      'Riya',
      'Rohan',
      'Saanvi',
      'Sahil',
      'Sana',
      'Shreya',
      'Siddharth',
      'Simran',
      'Sneha',
      'Tanvi',
      'Tara',
      'Varun',
      'Vikram',
      'Vivaan',
      'Yash',
      'Zoya',
      'Abhishek',
      'Anjali',
      'Gurpreet',
      'Harpreet',
      'Imran',
      'Karthik',
      'Lavanya',
      'Nandini',
      'Omkar',
      'Ritika',
      'Suresh',
      'Tejas',
    ],
    last: [
      'Sharma',
      'Verma',
      'Gupta',
      'Singh',
      'Kumar',
      'Patel',
      'Shah',
      'Mehta',
      'Iyer',
      'Iyengar',
      'Nair',
      'Menon',
      'Reddy',
      'Rao',
      'Naidu',
      'Pillai',
      'Das',
      'Bose',
      'Chatterjee',
      'Banerjee',
      'Mukherjee',
      'Sen',
      'Ghosh',
      'Joshi',
      'Kulkarni',
      'Deshpande',
      'Patil',
      'Jain',
      'Agarwal',
      'Bansal',
      'Malhotra',
      'Kapoor',
      'Khanna',
      'Chopra',
      'Bhatia',
      'Saxena',
      'Mishra',
      'Tiwari',
      'Pandey',
      'Dubey',
      'Yadav',
      'Chauhan',
      'Rathore',
      'Gill',
      'Sandhu',
      'Khan',
      'Ansari',
      'Qureshi',
      'Fernandes',
      "D'Souza",
    ],
  },
  international: {
    first: [
      'Olivia',
      'Liam',
      'Emma',
      'Noah',
      'Ava',
      'Elijah',
      'Sophia',
      'Lucas',
      'Mia',
      'Mateo',
      'Amelia',
      'Leo',
      'Isabella',
      'Ethan',
      'Chloe',
      'Hugo',
      'Zoe',
      'Felix',
      'Nora',
      'Oscar',
      'Lena',
      'Jonas',
      'Elena',
      'Marco',
      'Sofia',
      'Diego',
      'Lucia',
      'Pablo',
      'Yuki',
      'Hiro',
      'Mei',
      'Wei',
      'Min-jun',
      'Seo-yeon',
      'Amara',
      'Kwame',
      'Fatima',
      'Omar',
      'Layla',
      'Yusuf',
      'Ingrid',
      'Lars',
      'Freya',
      'Mikko',
      'Anya',
      'Ivan',
      'Chiara',
      'Luca',
      'Camille',
      'Louis',
      'Grace',
      'Samuel',
      'Hannah',
      'Daniel',
      'Ruth',
      'Tomás',
      'Ines',
      'Rafael',
      'Aiko',
      'Kenji',
    ],
    last: [
      'Smith',
      'Johnson',
      'Williams',
      'Brown',
      'Jones',
      'Garcia',
      'Miller',
      'Davis',
      'Martinez',
      'Lopez',
      'Wilson',
      'Anderson',
      'Taylor',
      'Thomas',
      'Moore',
      'Martin',
      'Lee',
      'Walker',
      'Young',
      'King',
      'Wright',
      'Scott',
      'Green',
      'Baker',
      'Hill',
      'Rossi',
      'Bianchi',
      'Müller',
      'Schmidt',
      'Fischer',
      'Dubois',
      'Laurent',
      'Silva',
      'Santos',
      'Costa',
      'Novak',
      'Kowalski',
      'Nielsen',
      'Johansson',
      'Virtanen',
      'Ivanova',
      'Tanaka',
      'Sato',
      'Kim',
      'Park',
      'Chen',
      'Wang',
      'Nguyen',
      'Okafor',
      'Mensah',
    ],
  },
}

function shuffleWith<T>(items: T[], rand: RandomSource): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = rand(i + 1)
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

function namePool(set: NameSet, part: 'first' | 'last'): string[] {
  if (set === 'both') return [...NAMES.indian[part], ...NAMES.international[part]]
  return NAMES[set][part]
}

/** Full names keep first and last from the same set, so mixed sets do not cross cultures oddly. */
function fullName(set: NameSet, rand: RandomSource): string {
  const which = set === 'both' ? (rand(2) ? 'international' : 'indian') : set
  const first = NAMES[which].first
  const last = NAMES[which].last
  return `${first[rand(first.length)]} ${last[rand(last.length)]}`
}

export function namePoolSize(set: NameSet, part: NamePart): number {
  if (part !== 'full') return namePool(set, part).length
  const size = (s: 'indian' | 'international') => NAMES[s].first.length * NAMES[s].last.length
  return set === 'both' ? size('indian') + size('international') : size(set)
}

/** Random names. With `unique`, the count is capped at what the lists can supply. */
export function randomNames(
  options: { set: NameSet; part: NamePart; count: number; unique: boolean },
  rand: RandomSource = randomInt,
): string[] {
  const count = Math.max(0, Math.min(1000, Math.floor(options.count)))
  if (!count) return []
  if (options.part !== 'full') {
    const pool = namePool(options.set, options.part)
    if (options.unique) return shuffleWith(pool, rand).slice(0, Math.min(count, pool.length))
    return Array.from({ length: count }, () => pool[rand(pool.length)])
  }
  if (!options.unique) return Array.from({ length: count }, () => fullName(options.set, rand))
  const target = Math.min(count, namePoolSize(options.set, 'full'))
  const seen = new Set<string>()
  let tries = 0
  while (seen.size < target && tries < target * 50) {
    seen.add(fullName(options.set, rand))
    tries += 1
  }
  return [...seen]
}

/* ---------- Colors ---------- */

export type ColorFormat = 'hex' | 'rgb' | 'hsl'
export type ColorMode = 'any' | 'pleasant'
export type Swatch = { hex: string; locked: boolean }

/** A uniform float in [0, 1) from the integer source. */
function unit(rand: RandomSource): number {
  return rand(1_000_000) / 1_000_000
}

/**
 * `any` is uniform over all 16.7 million sRGB colors. `pleasant` samples
 * OKLCH with mid-to-light lightness and moderate chroma, so colors sit well
 * together and none are muddy or neon; `hue` spreads a batch around the wheel.
 */
export function randomColor(mode: ColorMode, rand: RandomSource = randomInt, hue?: number): string {
  if (mode === 'any') return `#${rand(0x1000000).toString(16).padStart(6, '0')}`
  const l = 0.62 + unit(rand) * 0.2
  const c = 0.07 + unit(rand) * 0.08
  const h = hue ?? unit(rand) * 360
  return oklchToHex({ l, c, h: ((h % 360) + 360) % 360 })
}

/** New colors for every unlocked swatch, resized to `count`. Locked swatches keep their place and color. */
export function rerollSwatches(
  current: Swatch[],
  count: number,
  mode: ColorMode,
  rand: RandomSource = randomInt,
): Swatch[] {
  const n = Math.max(1, Math.min(48, Math.floor(count)))
  const start = unit(rand) * 360
  const out: Swatch[] = []
  for (let i = 0; i < n; i += 1) {
    const existing = current[i]
    if (existing?.locked) out.push(existing)
    else
      out.push({ hex: randomColor(mode, rand, mode === 'pleasant' ? start + i * 137.508 : undefined), locked: false })
  }
  return out
}

export function colorAs(hex: string, format: ColorFormat): string {
  const formatted = formatColor(parseHex(hex))
  return formatted[format]
}
