/**
 * Text tools for social posts: split a long text into a numbered thread,
 * keep blank lines on platforms that collapse them, and turn words into
 * tidy hashtags. Pure functions; the Post formatter is only the UI.
 */

import { PLATFORMS } from './platforms'

// ---------------------------------------------------------------- counting

export type CountRule = 'x' | 'graphemes' | 'mastodon'

export type ThreadPlatform = { id: string; label: string; limit: number; rule: CountRule; note: string }

const xLimit = PLATFORMS.find((p) => p.id === 'x-post')?.limit ?? 280
const threadsLimit = PLATFORMS.find((p) => p.id === 'threads')?.limit ?? 500

export const THREAD_PLATFORMS: ThreadPlatform[] = [
  {
    id: 'x',
    label: 'X',
    limit: xLimit,
    rule: 'x',
    note: 'Links count as 23. Chinese, Japanese, Korean and emoji count as 2.',
  },
  {
    id: 'threads',
    label: 'Threads',
    limit: threadsLimit,
    rule: 'graphemes',
    note: 'Counts characters as you see them.',
  },
  { id: 'bluesky', label: 'Bluesky', limit: 300, rule: 'graphemes', note: 'Counts characters as you see them.' },
  { id: 'mastodon', label: 'Mastodon', limit: 500, rule: 'mastodon', note: 'Links count as 23. Servers may differ.' },
]

const URL_RE = /https?:\/\/[^\s]+/g
const PROTECTED_RE = /^(?:https?:\/\/\S+|www\.\S+|[@#][\p{L}\p{N}_.@-]+)$/u

function graphemes(text: string): string[] {
  const Segmenter = (Intl as unknown as { Segmenter?: typeof Intl.Segmenter }).Segmenter
  if (Segmenter) return [...new Segmenter(undefined, { granularity: 'grapheme' }).segment(text)].map((s) => s.segment)
  return [...text]
}

/** X weights: these code point ranges count 1; everything else counts 2. */
function xWeight(cluster: string): number {
  if (/\p{Extended_Pictographic}/u.test(cluster)) return 2
  const cp = cluster.codePointAt(0) ?? 0
  if (cp <= 4351 || (cp >= 8192 && cp <= 8205) || (cp >= 8208 && cp <= 8223) || (cp >= 8242 && cp <= 8247)) return 1
  return 2
}

/** Length of `text` as a platform would score it. */
export function weightedLength(text: string, rule: CountRule): number {
  if (rule === 'graphemes') return graphemes(text).length
  let total = 0
  let rest = text
  const urls = text.match(URL_RE) ?? []
  total += urls.length * 23
  rest = text.replace(URL_RE, '')
  if (rule === 'mastodon') return total + graphemes(rest).length
  for (const cluster of graphemes(rest)) total += xWeight(cluster)
  return total
}

// ---------------------------------------------------------------- threads

export type Numbering = 'slash' | 'paren' | 'dot' | 'none'

export function numberLabel(style: Numbering, index: number, total: number): string {
  if (style === 'slash') return `${index}/${total}`
  if (style === 'paren') return `(${index}/${total})`
  if (style === 'dot') return `${index}.`
  return ''
}

export type ThreadOptions = {
  limit: number
  rule: CountRule
  numbering: Numbering
  position: 'start' | 'end'
}

type Measure = (text: string) => number

/** Splits a sentence-bearing line into sentences, keeping their punctuation. */
function sentences(line: string): string[] {
  // Only a stop followed by a space ends a sentence, so "example.com" holds.
  // Pieces keep their trailing space and are joined with nothing.
  return line.split(/(?<=[.!?…]["'”’)\]]*\s+)(?!\s)|(?<=[。！？])/u).filter((s) => s.trim())
}

function levelSplit(text: string, level: number): { pieces: string[]; sep: string } {
  if (level === 0)
    return {
      pieces: text
        .split(/\n\s*\n/)
        .map((p) => p.trim())
        .filter(Boolean),
      sep: '\n\n',
    }
  if (level === 1)
    return {
      pieces: text
        .split('\n')
        .map((p) => p.trim())
        .filter(Boolean),
      sep: '\n',
    }
  if (level === 2) return { pieces: sentences(text), sep: '' }
  if (level === 3) return { pieces: text.split(/\s+/).filter(Boolean), sep: ' ' }
  return { pieces: graphemes(text), sep: '' }
}

function chunk(text: string, budget: number, measure: Measure, level: number): string[] {
  if (measure(text) <= budget) return [text]
  if (level > 4) return [text]
  // Links, mentions and hashtags are never cut, even when too long alone.
  if (level === 4 && PROTECTED_RE.test(text)) return [text]
  const { pieces, sep } = levelSplit(text, level)
  if (pieces.length <= 1) return chunk(text, budget, measure, level + 1)
  const out: string[] = []
  let current = ''
  for (const piece of pieces) {
    const candidate = current ? current + sep + piece : piece
    if (measure(candidate) <= budget) {
      current = candidate
      continue
    }
    if (current) out.push(current)
    current = ''
    if (measure(piece) <= budget) {
      current = piece
    } else {
      const sub = chunk(piece, budget, measure, level + 1)
      out.push(...sub.slice(0, -1))
      current = sub[sub.length - 1] ?? ''
    }
  }
  if (current) out.push(current)
  return out
}

function attach(post: string, label: string, position: 'start' | 'end'): string {
  if (!label) return post
  return position === 'start' ? `${label} ${post}` : `${post} ${label}`
}

/**
 * Splits text into posts that each fit `limit` once numbered. Breaks fall on
 * paragraphs first, then lines, sentences, words, and only then inside a
 * word. Links, @mentions and #hashtags are kept whole. A single post is not
 * numbered.
 */
export function splitThread(text: string, options: ThreadOptions): string[] {
  const clean = text.replaceAll('\r\n', '\n').trim()
  if (!clean) return []
  const measure: Measure = (s) => weightedLength(s, options.rule)
  if (measure(clean) <= options.limit) return [clean]
  let total = 1
  let posts: string[] = [clean]
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const label = numberLabel(options.numbering, total, total)
    const reserve = label ? measure(label) + 1 : 0
    const budget = Math.max(1, options.limit - reserve)
    posts = chunk(clean, budget, measure, 0)
      .map((post) => post.trim())
      .filter(Boolean)
    if (posts.length === total) break
    total = posts.length
  }
  if (posts.length === 1) return posts
  return posts.map((post, i) => attach(post, numberLabel(options.numbering, i + 1, posts.length), options.position))
}

// ---------------------------------------------------------------- line breaks

export type BlankFiller = 'braille' | 'lrm' | 'dot' | 'none'

export const FILLERS: Record<BlankFiller, { label: string; text: string }> = {
  braille: { label: 'Braille blank (U+2800)', text: '⠀' },
  lrm: { label: 'Mark and space (U+200E)', text: '‎ ' },
  dot: { label: 'A dot', text: '.' },
  none: { label: 'Leave empty', text: '' },
}

const HASHTAG_LINE = /^\s*(?:#[\p{L}\p{N}_]+\s*)+$/u

export type BreakOptions = {
  filler: BlankFiller
  trimTrailing: boolean
  /** Gather hashtag-only lines at the end into one block after a blank line. */
  hashtagBlock: boolean
}

/**
 * Keeps blank lines from collapsing by putting an invisible (or tiny)
 * character on each one, trims trailing spaces, and optionally gathers the
 * trailing hashtags into a block of their own.
 */
export function keepLineBreaks(text: string, options: BreakOptions): string {
  let lines = text.replaceAll('\r\n', '\n').split('\n')
  if (options.trimTrailing) lines = lines.map((line) => line.replace(/[ \t\u00a0]+$/u, ''))
  // Leading and trailing blank lines carry nothing.
  while (lines.length && !lines[0].trim()) lines.shift()
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop()

  let tags: string[] = []
  if (options.hashtagBlock) {
    let end = lines.length
    while (end > 0 && (HASHTAG_LINE.test(lines[end - 1]) || !lines[end - 1].trim())) end -= 1
    tags = lines
      .slice(end)
      .filter((line) => line.trim())
      .flatMap((line) => line.trim().split(/\s+/))
    if (tags.length) lines = lines.slice(0, end)
    while (lines.length && !lines[lines.length - 1].trim()) lines.pop()
  }

  const fill = FILLERS[options.filler].text
  const body = lines.map((line) => (line.trim() ? line : fill))
  if (tags.length) body.push(...(body.length ? [fill] : []), tags.join(' '))
  return body.join('\n')
}

// ---------------------------------------------------------------- hashtags

/** "social media tips" → "#SocialMediaTips". Returns '' when no letters survive. */
export function toHashtag(phrase: string): string {
  const words = phrase
    .replace(/^#+/, '')
    .split(/[^\p{L}\p{M}\p{N}_]+/u)
    .filter(Boolean)
  if (!words.length) return ''
  const body = words.map((w) => w.charAt(0).toLocaleUpperCase() + w.slice(1)).join('')
  // Platforms do not link a tag made only of digits and underscores.
  if (!/\p{L}/u.test(body)) return ''
  return `#${body}`
}

/**
 * Commas or new lines separate phrases. Without either, each word (or each
 * existing #tag) is its own tag.
 */
export function parseHashtagInput(input: string): string[] {
  const text = input.trim()
  if (!text) return []
  if (/[,\n;]/.test(text))
    return text
      .split(/[,\n;]+/)
      .map((s) => s.trim())
      .filter(Boolean)
  return text
    .split(/\s+|(?=#)/)
    .map((s) => s.trim())
    .filter((s) => s && s !== '#')
}

export type HashtagResult = { tags: string[]; dropped: string[]; duplicates: number }

export function buildHashtags(input: string, order: 'keep' | 'az'): HashtagResult {
  const seen = new Set<string>()
  const tags: string[] = []
  const dropped: string[] = []
  let duplicates = 0
  for (const phrase of parseHashtagInput(input)) {
    const tag = toHashtag(phrase)
    if (!tag) {
      dropped.push(phrase)
      continue
    }
    const key = tag.toLocaleLowerCase()
    if (seen.has(key)) {
      duplicates += 1
      continue
    }
    seen.add(key)
    tags.push(tag)
  }
  if (order === 'az') tags.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }))
  return { tags, dropped, duplicates }
}

/** Plain warnings about how many tags each platform tolerates. */
export function hashtagAdvice(count: number): string[] {
  const notes: string[] = []
  if (count > 30) notes.push(`Instagram allows 30 hashtags per post; this has ${count}.`)
  if (count > 5) notes.push('LinkedIn and X work best with 3 to 5 hashtags.')
  return notes
}
