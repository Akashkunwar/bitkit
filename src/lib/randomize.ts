import { formatColor } from './colorPick'
import { parseHex } from './colorMix'
import { oklchToHex } from './tailwind'

/** Unbiased random integer in [0, max) via rejection sampling on 32 bits. */
export function randomInt(max: number): number {
  if (max <= 1) return 0
  const limit = 2 ** 32 - (2 ** 32 % max)
  const buf = new Uint32Array(1)
  for (;;) {
    crypto.getRandomValues(buf)
    if (buf[0] < limit) return buf[0] % max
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

export function rollDice(sides: number, count: number): number[] {
  return Array.from({ length: Math.max(1, count) }, () => randomInt(Math.max(2, sides)) + 1)
}

export function flipCoins(count: number): ('Heads' | 'Tails')[] {
  return Array.from({ length: Math.max(1, count) }, () => (randomInt(2) ? 'Heads' : 'Tails'))
}

export function parseEntries(input: string): string[] {
  return input
    .split(/[\n,]/)
    .map((line) => line.trim())
    .filter(Boolean)
}

export type Slice = { label: string; start: number; end: number; colour: string }

/** Hues spaced by the golden angle stay distinct however many slices there are. */
export function wheelSlices(entries: string[]): Slice[] {
  const step = (Math.PI * 2) / Math.max(1, entries.length)
  return entries.map((label, i) => ({
    label,
    start: i * step,
    end: (i + 1) * step,
    colour: `hsl(${(i * 137.508) % 360} 62% 52%)`,
  }))
}

/**
 * Angle to land the wheel on `index`, including several full turns so the
 * spin reads as a spin. The pointer sits at the top (−90°).
 */
export function angleForIndex(index: number, total: number, turns = 5): number {
  const step = 360 / Math.max(1, total)
  const centre = index * step + step / 2
  return turns * 360 + (360 - centre)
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
