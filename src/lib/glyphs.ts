import { splitLetters } from './textCount'

const LEET: Record<string, string> = {
  a: '4',
  e: '3',
  i: '1',
  o: '0',
  s: '5',
  t: '7',
}

/** Accents, and the marks piled up in Zalgo text. A Hindi matra is a mark too, but the word is wrong without it. */
// eslint-disable-next-line no-misleading-character-class -- the marks are listed on their own
const ACCENTS = /[\u0300-\u036f\u0483-\u0489\u1ab0-\u1aff\u1dc0-\u1dff\u20d0-\u20ff\ufe20-\ufe2f]/g

export function stripAccents(input: string): string {
  // The keycap 1️⃣ is made with one of these marks.
  return input
    .normalize('NFD')
    .replace(ACCENTS, (mark, at: number, all: string) => (mark === '\u20e3' && all[at - 1] === '\ufe0f' ? mark : ''))
    .normalize('NFC')
}

/** Letters and digits as people see them, without accents or capitals. */
export function plainLetters(input: string): string[] {
  return splitLetters(stripAccents(input).toLowerCase()).filter((letter) => /[\p{L}\p{N}]/u.test(letter))
}

export function toCodePoints(input: string): string {
  return Array.from(input)
    .map((char) => {
      const point = char.codePointAt(0) ?? 0
      return `U+${point.toString(16).toUpperCase().padStart(4, '0')}`
    })
    .join(' ')
}

export function fromCodePoints(input: string): string {
  const parts = input
    .trim()
    .split(/[\s,]+/)
    .filter(Boolean)
  if (!parts.length) throw new Error('Enter code points such as U+00E9 or 00E9.')
  return parts
    .map((part) => {
      const hex = part.replace(/^U\+/i, '').replace(/^0x/i, '')
      if (!/^[0-9a-f]+$/i.test(hex)) throw new Error(`“${part}” is not a code point.`)
      const value = Number.parseInt(hex, 16)
      if (value > 0x10ffff || (value >= 0xd800 && value <= 0xdfff))
        throw new Error(`U+${hex.toUpperCase()} is not a character.`)
      return String.fromCodePoint(value)
    })
    .join('')
}

/** Joiners hold emoji such as 👨‍👩‍👧 together and shape letters in Hindi and Persian. The flag of Wales is made of hidden tags. */
const JOINED =
  /(?:[\p{Extended_Pictographic}\p{Emoji_Modifier}\ufe0f]\u200d(?=\p{Extended_Pictographic}))|(?:[\p{M}\u0600-\u08ff][\u200c\u200d](?=[\p{L}\p{M}]))|(?:\u{1f3f4}[\u{e0020}-\u{e007e}]{3,6}\u{e007f})/gu
// eslint-disable-next-line no-misleading-character-class -- the marks are listed on their own
const HIDDEN = /[\u00ad\u034f\u061c\u180e\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff\u{e0000}-\u{e007f}]/gu

export function stripFormatChars(input: string): string {
  let out = ''
  let from = 0
  for (const { index, 0: kept } of input.matchAll(JOINED)) {
    if (index < from) continue
    out += input.slice(from, index).replace(HIDDEN, '') + kept
    from = index + kept.length
  }
  return out + input.slice(from).replace(HIDDEN, '')
}

export function pigLatin(input: string): string {
  return input.replace(/[A-Za-z]+/g, (word) => {
    const lower = word.toLowerCase()
    const cluster = lower.match(/^[^aeiou]+/)?.[0] ?? ''
    let next: string
    if (!cluster) next = `${lower}way`
    else if (cluster === lower) next = `${lower}ay`
    else next = `${lower.slice(cluster.length)}${cluster}ay`
    if (word[0] === word[0].toUpperCase()) return next[0].toUpperCase() + next.slice(1)
    return next
  })
}

export function toLeet(input: string): string {
  return Array.from(input)
    .map((char) => LEET[char.toLowerCase()] ?? char)
    .join('')
}

export function isPalindrome(input: string): boolean {
  const letters = plainLetters(input)
  return letters.join('') === letters.reverse().join('')
}

export function acronym(input: string): string {
  const words = input.match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}'’\u200c\u200d]*/gu) ?? []
  if (!words.length) throw new Error('Enter some words.')
  return words.map((word) => splitLetters(word)[0].toUpperCase()).join('')
}

export function anagrams(input: string): string {
  const letters = plainLetters(input).filter((letter) => /\p{L}/u.test(letter))
  if (letters.length < 2) throw new Error('Enter at least two letters.')
  if (letters.length > 7) throw new Error('Seven letters is the limit, so the list stays readable.')
  const unique = new Set<string>()
  const current = [...letters]
  const walk = (start: number) => {
    if (unique.size >= 24) return
    if (start === current.length) {
      unique.add(current.join(''))
      return
    }
    const used = new Set<string>()
    for (let i = start; i < current.length; i += 1) {
      if (used.has(current[i])) continue
      used.add(current[i])
      const swap = current[start]
      current[start] = current[i]
      current[i] = swap
      walk(start + 1)
      current[i] = current[start]
      current[start] = swap
    }
  }
  walk(0)
  return [...unique].join('\n')
}

export function extractEmails(input: string): string {
  const found = input.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) ?? []
  return unique(found).join('\n')
}

export function extractUrls(input: string): string {
  const found = input.match(/https?:\/\/[^\s<>"']+/gi) ?? []
  return unique(found.map((url) => url.replace(/[),.;]+$/, ''))).join('\n')
}

function unique(values: string[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const value of values) {
    const key = value.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(value)
  }
  return out
}
