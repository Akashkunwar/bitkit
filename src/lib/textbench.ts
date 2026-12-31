import { stripAccents } from './glyphs'

export type CaseMode =
  'lower' | 'upper' | 'title' | 'sentence' | 'camel' | 'pascal' | 'snake' | 'kebab' | 'slug' | 'squeeze'

/** A word with its marks and apostrophes: "don’t", "l’été" and "नमस्ते" are one each. */
const WORD = /[\p{L}\p{N}][\p{L}\p{M}\p{N}]*(?:['’][\p{L}\p{M}\p{N}]+)*/gu

const capital = (word: string) => word.replace(/^./u, (letter) => letter.toUpperCase())

/** O’Neil and D’Souza have a second capital. */
const titleWord = (word: string) =>
  capital(word.toLowerCase()).replace(
    /^([OD]['’])(\p{L}{3,})/u,
    (_, start: string, rest: string) => start + capital(rest),
  )

/** Letters that no accent can be taken off. */
const SPELLED: Record<string, string> = { ß: 'ss', æ: 'ae', œ: 'oe', ø: 'o', ł: 'l', đ: 'd', ı: 'i' }

/** The words of a name for code or a web address, in small letters and without accents. */
export function wordsOf(input: string): string[] {
  return (
    stripAccents(input)
      .replace(/(\p{L})['’](?=\p{L})/gu, '$1')
      // helloWorld is two words, and so is XMLFile. URLs is one.
      .replace(/([\p{Ll}\p{N}])(?=\p{Lu})/gu, '$1 ')
      .replace(/(\p{Lu})(?=\p{Lu}(?!s(?!\p{Ll}))\p{Ll})/gu, '$1 ')
      .toLowerCase()
      .replace(/[ßæœøłđı]/g, (letter) => SPELLED[letter])
      .match(/[\p{L}\p{M}\p{N}]+/gu) ?? []
  )
}

/** Each line is a name of its own, so a list of names stays a list. */
const namesOf = (input: string, join: (words: string[]) => string) =>
  input
    .split(/\r?\n/)
    .map((line) => join(wordsOf(line)))
    .join('\n')

export function applyCase(input: string, mode: CaseMode): string {
  switch (mode) {
    case 'lower':
      return input.toLowerCase()
    case 'upper':
      return input.toUpperCase()
    case 'title':
      return input.replace(WORD, titleWord)
    case 'sentence':
      return (
        input
          .toLowerCase()
          // After a full stop, but not the one in "i.e.", and at the start of the text and of each paragraph, past an opening quote or bracket.
          .replace(/(?:^|(?<!\p{L}\.\p{L})[.!?…।]["'”’)\]]*\s|\n\s*\n)[\s"'“‘([¿¡]*\p{Ll}/gu, (start) =>
            start.toUpperCase(),
          )
          .replace(/(^|[\s"'“‘(])i(?=['’\s,!?;:)]|\.(?!\p{L})|$)/gu, '$1I')
      )
    case 'camel':
      return namesOf(input, ([first = '', ...rest]) => first + rest.map(capital).join(''))
    case 'pascal':
      return namesOf(input, (words) => words.map(capital).join(''))
    case 'snake':
      return namesOf(input, (words) => words.join('_'))
    case 'kebab':
    case 'slug':
      return namesOf(input, (words) => words.join('-'))
    case 'squeeze':
      return input
        .replace(/[^\S\n]+/g, ' ')
        .replace(/ ?\n ?/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim()
  }
}

/**
 * Parses a whole CSV document into rows of cells. Scanning the full text
 * (rather than pre-splitting on newlines) is what lets a quoted cell contain
 * a line break, which is legal per RFC 4180 and common in exported data.
 */
export function parseCsv(input: string): string[][] {
  const text = input.replaceAll('\r\n', '\n').replaceAll('\r', '\n')
  const rows: string[][] = []
  let row: string[] = []
  let cur = ''
  let quoted = false
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cur += '"'
          i += 1
        } else quoted = false
      } else cur += ch
      continue
    }
    if (ch === '"') quoted = true
    else if (ch === ',') {
      row.push(cur)
      cur = ''
    } else if (ch === '\n') {
      row.push(cur)
      rows.push(row)
      row = []
      cur = ''
    } else cur += ch
  }
  row.push(cur)
  rows.push(row)
  return rows.filter((cells) => cells.some((cell) => cell.trim()))
}

export function csvToJson(input: string): Record<string, string>[] {
  const rows = parseCsv(input)
  if (!rows.length) return []
  const seen = new Map<string, number>()
  const headers = rows[0].map((raw, i) => {
    const base = raw.trim() || `field${i + 1}`
    const hits = seen.get(base) ?? 0
    seen.set(base, hits + 1)
    // Duplicate headers would otherwise silently overwrite each other.
    return hits ? `${base}_${hits + 1}` : base
  })
  return rows.slice(1).map((cells) => {
    const row: Record<string, string> = {}
    headers.forEach((h, i) => {
      row[h] = cells[i] ?? ''
    })
    return row
  })
}

export function jsonToCsv(input: string): string {
  const parsed = JSON.parse(input) as unknown
  const rows = Array.isArray(parsed) ? parsed : [parsed]
  if (!rows.length) return ''
  const keys = [...new Set(rows.flatMap((row) => (row && typeof row === 'object' ? Object.keys(row) : [])))]
  const esc = (v: unknown) => {
    const s = v == null ? '' : String(v)
    return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s
  }
  return [
    keys.join(','),
    ...rows.map((row) => keys.map((k) => esc((row as Record<string, unknown>)[k])).join(',')),
  ].join('\n')
}

const LOREM = [
  'lorem',
  'ipsum',
  'dolor',
  'sit',
  'amet',
  'consectetur',
  'adipiscing',
  'elit',
  'sed',
  'do',
  'eiusmod',
  'tempor',
  'incididunt',
  'ut',
  'labore',
  'et',
  'dolore',
  'magna',
  'aliqua',
  'ut',
  'enim',
  'ad',
  'minim',
  'veniam',
  'quis',
  'nostrud',
  'exercitation',
  'ullamco',
  'laboris',
  'nisi',
  'ut',
  'aliquip',
  'ex',
  'ea',
  'commodo',
  'consequat',
]

/** Paragraphs of filler text. The first one opens with the words people know; another seed gives other words after them. */
export function loremParagraphs(count: number, seed = 1): string {
  let state = Math.imul(seed, 0x9e3779b1)
  const upTo = (below: number) => {
    state = (state + 0x6d2b79f5) | 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)
    return ((mixed ^ (mixed >>> 14)) >>> 0) % below
  }
  let last = ''
  const word = () => {
    let next = last
    while (next === last) next = LOREM[upTo(LOREM.length)]
    return (last = next)
  }
  const sentence = () => {
    const words = Array.from({ length: 6 + upTo(9) }, word)
    if (words.length > 9) words[3 + upTo(3)] += ','
    return `${capital(words.join(' '))}.`
  }
  return Array.from({ length: Math.min(12, Math.max(1, count)) }, (_, at) => {
    const sentences = Array.from({ length: 3 + upTo(4) }, sentence)
    if (!at) sentences[0] = 'Lorem ipsum dolor sit amet, consectetur adipiscing elit.'
    return sentences.join(' ')
  }).join('\n\n')
}
