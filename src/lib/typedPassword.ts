/**
 * How hard a password that somebody typed is to guess, in bits. Counting its
 * kinds of characters says that "Password2024!" is strong, while a guessing
 * program tries exactly that first. So words everybody uses, years, dates,
 * rows of keys and repeats count for little here, wherever they stand.
 */
import { generatePassword, scoreStrength, type Strength } from './password'

const COMMON =
  'password passwort passw0rd p@ssword p@ssw0rd pass welcome admin login user test hello love iloveyou sunshine princess dragon monkey ' +
  'football cricket baseball master shadow superman batman letmein secret freedom whatever qwerty azerty abc india bharat delhi ' +
  'mumbai krishna ganesh jaihind sairam shiva mohan rahul priya family bank statement salary invoice document pdf file open ' +
  'office company january february march april june july august september october november december monday friday sunday ' +
  'summer winter spring london america jesus angel computer internet google apple samsung money'
const WORDS = COMMON.split(' ').sort((a, b) => b.length - a.length)

const ROWS = ['abcdefghijklmnopqrstuvwxyz', '01234567890', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm', '1qaz2wsx3edc4rfv5tgb']

/** Letters that people swap for signs, which guessing programs swap back. */
const PLAIN: Record<string, string> = { '@': 'a', '4': 'a', '3': 'e', '1': 'i', '!': 'i', '0': 'o', $: 's', '5': 's' }

const kinds: [RegExp, number][] = [
  [/[a-z]/, 26],
  [/[A-Z]/, 26],
  [/\d/, 10],
  [/[^\p{L}\d]/u, 33],
  [/(?![a-zA-Z])\p{L}/u, 100],
]

/** How many characters from here on follow a row of keys or the alphabet, in either direction. */
function rowAt(text: string, at: number): number {
  let best = 0
  for (const row of ROWS) {
    for (const line of [row, [...row].reverse().join('')]) {
      let length = 3
      while (at + length <= text.length && line.includes(text.slice(at, at + length))) length += 1
      best = Math.max(best, length - 1)
    }
  }
  return best >= 3 ? best : 0
}

export function typedBits(password: string): number {
  const low = password.toLowerCase()
  const plain = [...low].map((letter) => PLAIN[letter] ?? letter).join('')
  const size = kinds.reduce((sum, [kind, count]) => (kind.test(password) ? sum + count : sum), 0)
  const each = Math.log2(Math.max(size, 2))
  let bits = 0
  const seen = new Set<string>()
  for (let at = 0; at < password.length;) {
    const rest = low.slice(at)
    const word = WORDS.find((one) => rest.startsWith(one) || plain.slice(at).startsWith(one))
    const date =
      /^(0[1-9]|[12]\d|3[01])[-/.]?(0[1-9]|1[0-2])[-/.]?(19|20)?\d\d(?!\d)/.exec(rest) ?? /^(19|20)\d\d/.exec(rest)
    const same = /^(.)\1{2,}/u.exec(rest)
    const row = rowAt(low, at)
    let length = 1
    let worth = each
    if (word) [length, worth] = [word.length, 8]
    else if (date) [length, worth] = [date[0].length, date[0].length > 4 ? 15 : 7]
    else if (row) [length, worth] = [row, 6]
    else if (same) [length, worth] = [same[0].length, each + 2]
    const part = low.slice(at, at + length)
    // Saying the same thing twice adds next to nothing.
    bits += length > 2 && seen.has(part) ? 1 : worth
    if (length > 2) seen.add(part)
    at += length
  }
  // "asdkasdkasdk": a short piece over and over.
  const again = /^(.+?)\1+$/u.exec(low)
  return again && again[1].length < low.length ? Math.min(bits, again[1].length * each + 2) : bits
}

export function typedStrength(password: string): Strength {
  return scoreStrength(typedBits(password))
}

/** A strong password that is still easy to type on a phone and to read out: no capitals and no look-alikes. */
export function easyPassword(): string {
  const make = () =>
    generatePassword({ length: 4, sets: ['lower', 'digits'], excludeAmbiguous: true, requireEachSet: false })
  return Array.from({ length: 5 }, make).join('-')
}
