import { COMMON_WORDS } from '../typing'
import { mulberry32 } from './random'

const MORE_WORDS =
  'apple because theme string jump bike house water green black white small large happy quiet music story light night right under after again about their there where which would could should other people little mother father friend school garden orange yellow purple silver golden butter sugar honey bread cheese fruit grape lemon peach plant river stone train world youth dream flame frost heart ivory knife maple mouse ocean queen sheep smile snake tiger tower wheat zebra blend crisp flute globe index phone email internet computer website online video laptop pizza robot rocket planet window kitchen pocket monkey dragon castle forest island jungle desert pencil marker ticket doctor nurse farmer artist singer dancer player winner number letter answer question picture minute moment ladder button carpet blanket pillow mirror candle bottle basket bucket hammer shovel engine motor wagon tractor bridge tunnel market street station airport hotel museum library theater stadium'.split(
    /\s+/,
  )

/** A small built-in list, used for prompts and checks before the full dictionary loads. */
export const FUSE_WORDS = [
  ...new Set(
    [...COMMON_WORDS, ...MORE_WORDS].map((word) => word.toLowerCase()).filter((word) => /^[a-z]{3,}$/.test(word)),
  ),
]

/** Letters that earn an extra life once all of them are used (rare letters are left out). */
export const BONUS_LETTERS = 'abcdefghijlmnoprstuv'.split('')
export const MAX_LIVES = 3

export type FuseLevel = 'easy' | 'normal' | 'hard'

/** Expands the front-coded dictionary: each word starts with the count of letters shared with the previous one. */
export function unpackWords(packed: string): string[] {
  const words: string[] = []
  let prev = ''
  let i = 0
  while (i < packed.length) {
    const keep = packed.charCodeAt(i) - 48
    i += 1
    let end = i
    while (end < packed.length && (packed.charCodeAt(end) < 48 || packed.charCodeAt(end) > 57)) end += 1
    prev = prev.slice(0, keep) + packed.slice(i, end)
    words.push(prev)
    i = end
  }
  return words
}

const SUFFIXES: Array<[string, string[]]> = [
  ['ies', ['y']],
  ['ied', ['y']],
  ['ier', ['y']],
  ['iest', ['y']],
  ['ily', ['y']],
  ['iness', ['y']],
  ['es', ['', 'e']],
  ['s', ['']],
  ['ed', ['', 'e']],
  ['d', ['']],
  ['ing', ['', 'e']],
  ['er', ['', 'e']],
  ['ers', ['', 'e']],
  ['est', ['', 'e']],
  ['ly', ['', 'le']],
  ['ness', ['']],
  ['ment', ['']],
  ['ments', ['']],
  ['able', ['', 'e']],
  ['ful', ['']],
  ['less', ['']],
]

/** A word, or a plain inflection of one (plurals, -ed, -ing, -er, -ly...), found by `has`. */
export function isWord(raw: string, has: (word: string) => boolean): boolean {
  const word = raw.toLowerCase()
  if (!/^[a-z]{2,}$/.test(word)) return false
  if (has(word)) return true
  for (const [suffix, endings] of SUFFIXES) {
    if (!word.endsWith(suffix) || word.length - suffix.length < 2) continue
    const stem = word.slice(0, -suffix.length)
    for (const ending of endings) if (has(stem + ending)) return true
    // stopped -> stop, running -> run
    if (stem.length > 2 && stem[stem.length - 1] === stem[stem.length - 2] && has(stem.slice(0, -1))) return true
  }
  return false
}

const SMALL = new Set(FUSE_WORDS)
const smallHas = (word: string) => SMALL.has(word)

/** Syllables found in at least `min` (and at most `max`) of the words. */
export function promptPool(words: readonly string[], min: number, max = Infinity): string[] {
  const counts = new Map<string, number>()
  for (const word of words) {
    const seen = new Set<string>()
    for (let length = 2; length <= 3; length += 1) {
      for (let index = 0; index <= word.length - length; index += 1) seen.add(word.slice(index, index + length))
    }
    for (const slice of seen) counts.set(slice, (counts.get(slice) ?? 0) + 1)
  }
  return [...counts.entries()].filter(([, n]) => n >= min && n <= max).map(([slice]) => slice)
}

/**
 * Prompt pools from the full dictionary, counted once. Every syllable also
 * appears in a familiar word, so a miss always has a fair example to show.
 */
export function levelPools(words: readonly string[]): Record<FuseLevel, string[]> {
  const counts = new Map<string, number>()
  for (const slice of promptPool(FUSE_WORDS, 1)) counts.set(slice, 0)
  for (const word of words) {
    for (let length = 2; length <= 3; length += 1) {
      for (let index = 0; index <= word.length - length; index += 1) {
        const slice = word.slice(index, index + length)
        const n = counts.get(slice)
        if (n !== undefined) counts.set(slice, n + 1)
      }
    }
  }
  const pick = (min: number, max = Infinity) =>
    [...counts.entries()].filter(([, n]) => n >= min && n <= max).map(([slice]) => slice)
  return { easy: pick(2500), normal: pick(700), hard: pick(150, 1500) }
}

const SMALL_POOLS: Record<FuseLevel, string[]> = {
  easy: promptPool(FUSE_WORDS, 14),
  normal: promptPool(FUSE_WORDS, 8),
  hard: promptPool(FUSE_WORDS, 4, 12),
}

export function smallPool(level: FuseLevel): string[] {
  return SMALL_POOLS[level]
}

/** Seconds on the fuse shrink as the words pile up. */
export function fuseLength(level: FuseLevel, words: number): number {
  const [start, min, drop] =
    level === 'easy' ? [15000, 8000, 200] : level === 'hard' ? [10000, 5000, 200] : [12000, 6000, 220]
  return Math.max(min, start - words * drop)
}

/** A short, familiar word containing the syllable, to show after a miss. */
export function exampleWord(prompt: string, words: readonly string[] = FUSE_WORDS): string {
  let best = ''
  for (const word of FUSE_WORDS) if (word.includes(prompt) && (!best || word.length < best.length)) best = word
  if (best) return best
  for (const word of words)
    if (word.length >= 4 && word.includes(prompt) && (!best || word.length < best.length)) best = word
  return best
}

export type FusePlayer = { name: string; lives: number; words: number; letters: string[] }

export type FuseEvent =
  | { kind: 'hit'; player: number; word: string; bonus: boolean }
  | { kind: 'miss'; player: number; prompt: string; example: string; out: boolean }

export type Fuse = {
  prompt: string
  used: string[]
  /** Milliseconds left on this turn's fuse. */
  time: number
  /** The full length of this turn's fuse. */
  fuse: number
  score: number
  players: FusePlayer[]
  turn: number
  level: FuseLevel
  pool: string[]
  dead: boolean
  note: string
  seed: number
  last: FuseEvent | null
}

function pickPrompt(pool: readonly string[], seed: number, avoid: string): { prompt: string; seed: number } {
  const rand = mulberry32(seed)
  let prompt = pool[Math.floor(rand() * pool.length)] ?? 'an'
  if (prompt === avoid) prompt = pool[Math.floor(rand() * pool.length)] ?? 'th'
  return { prompt, seed: Math.floor(rand() * 1_000_000_000) + 1 }
}

export function freshFuse(seed = 11, options: { players?: string[]; level?: FuseLevel; pool?: string[] } = {}): Fuse {
  const level = options.level ?? 'normal'
  const pool = options.pool?.length ? options.pool : SMALL_POOLS[level]
  const names = options.players?.length ? options.players : ['You']
  const picked = pickPrompt(pool, seed, '')
  const time = fuseLength(level, 0)
  return {
    prompt: picked.prompt,
    used: [],
    time,
    fuse: time,
    score: 0,
    players: names.map((name) => ({ name, lives: MAX_LIVES, words: 0, letters: [] })),
    turn: 0,
    level,
    pool,
    dead: false,
    note: '',
    seed: picked.seed,
    last: null,
  }
}

function alive(players: readonly FusePlayer[]): number[] {
  return players.flatMap((player, index) => (player.lives > 0 ? [index] : []))
}

function nextTurn(players: readonly FusePlayer[], from: number): number {
  for (let step = 1; step <= players.length; step += 1) {
    const index = (from + step) % players.length
    if (players[index].lives > 0) return index
  }
  return from
}

/** Runs the fuse down by `ms`. When it runs out the player on turn loses a life. */
export function stepFuse(state: Fuse, ms = 100, words?: readonly string[]): Fuse {
  if (state.dead) return state
  const time = state.time - ms
  if (time > 0) return { ...state, time }
  const players = state.players.map((player, index) =>
    index === state.turn ? { ...player, lives: Math.max(0, player.lives - 1) } : player,
  )
  const out = players[state.turn].lives === 0
  const left = alive(players)
  const dead = players.length === 1 ? left.length === 0 : left.length <= 1
  const last: FuseEvent = {
    kind: 'miss',
    player: state.turn,
    prompt: state.prompt,
    example: exampleWord(state.prompt, words),
    out,
  }
  if (dead) return { ...state, players, time: 0, dead: true, note: 'The fuse ran out', last }
  const picked = pickPrompt(state.pool, state.seed, state.prompt)
  const fuse = fuseLength(state.level, state.score)
  return {
    ...state,
    players,
    turn: nextTurn(players, state.turn),
    prompt: picked.prompt,
    seed: picked.seed,
    time: fuse,
    fuse,
    note: '',
    last,
  }
}

/** Plays a word for the player on turn. `has` checks the dictionary. */
export function submitFuse(state: Fuse, raw: string, has: (word: string) => boolean = smallHas): Fuse {
  if (state.dead) return state
  const word = raw.toLowerCase().trim()
  if (!word) return state
  if (!word.includes(state.prompt)) return { ...state, note: `No ${state.prompt.toUpperCase()} in that word` }
  if (word.length < 3) return { ...state, note: 'Use at least three letters' }
  if (state.used.includes(word)) return { ...state, note: 'Already used' }
  if (!isWord(word, has)) return { ...state, note: 'Not in the word list' }
  const player = state.players[state.turn]
  let letters = [...new Set([...player.letters, ...word.split('').filter((ch) => BONUS_LETTERS.includes(ch))])]
  let lives = player.lives
  let bonus = false
  if (letters.length >= BONUS_LETTERS.length) {
    letters = []
    bonus = true
    lives = Math.min(MAX_LIVES + 1, lives + 1)
  }
  const players = state.players.map((item, index) =>
    index === state.turn ? { ...item, words: item.words + 1, letters, lives } : item,
  )
  const score = state.score + 1
  const picked = pickPrompt(state.pool, state.seed, state.prompt)
  const fuse = fuseLength(state.level, score)
  return {
    ...state,
    used: state.used.concat(word),
    score,
    players,
    turn: nextTurn(players, state.turn),
    time: fuse,
    fuse,
    prompt: picked.prompt,
    seed: picked.seed,
    note: '',
    last: { kind: 'hit', player: state.turn, word, bonus },
  }
}

/** The player still standing in a pass-and-play game, or -1. */
export function fuseWinner(state: Fuse): number {
  if (state.players.length < 2 || !state.dead) return -1
  const left = alive(state.players)
  return left.length === 1 ? left[0] : -1
}
