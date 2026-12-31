import { hindiCopy } from './hiTools'
import { meanings } from './searchWords'
import { findTools, isHelper, root, verbForms, words, type Searchable } from './toolSearch'

/**
 * "Did you mean" for a tool search that found nothing. The dictionary is the
 * tools' own titles and keywords, so a suggestion always leads somewhere.
 */

const MAX_SUGGESTIONS = 3
const SHORTEST = 3

/** How many slips it takes to get from one word to the other: a wrong, missing, extra or swapped letter is one. */
export function slips(from: string, to: string, most: number): number {
  const a = [...from]
  const b = [...to]
  if (Math.abs(a.length - b.length) > most) return most + 1
  let before: number[] = []
  let last = b.map((_, i) => i + 1)
  last.unshift(0)
  for (let i = 1; i <= a.length; i += 1) {
    const row = [i]
    for (let j = 1; j <= b.length; j += 1) {
      const same = a[i - 1] === b[j - 1]
      row[j] = Math.min(last[j] + 1, row[j - 1] + 1, last[j - 1] + (same ? 0 : 1))
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], before[j - 2] + 1)
    }
    if (Math.min(...row) > most) return most + 1
    before = last
    last = row
  }
  return last[b.length]
}

type Dictionary = {
  /** Each word the tools use, with how many use it. Titles count for more. */
  uses: Map<string, number>
  roots: Set<string>
}

function dictionary(tools: Searchable[]): Dictionary {
  const uses = new Map<string, number>()
  const count = (text: string, worth: number) => {
    for (const word of new Set(words(text))) {
      if (word.length >= SHORTEST) uses.set(word, (uses.get(word) ?? 0) + worth)
    }
  }
  for (const tool of tools) {
    count(tool.title, 3)
    count(hindiCopy(tool)?.title ?? '', 3)
    count(tool.keywords.join(' '), 1)
  }
  const roots = new Set([...uses.keys()].map(root))
  // So that "encripted" finds "encrypted", though the tools only say "encrypt".
  for (const word of [...uses.keys()]) for (const form of verbForms(word)) if (!uses.has(form)) uses.set(form, 1)
  return { uses, roots }
}

const dictionaries = new WeakMap<Searchable[], Dictionary>()

function dictionaryFor(tools: Searchable[]): Dictionary {
  let found = dictionaries.get(tools)
  if (!found) {
    found = dictionary(tools)
    dictionaries.set(tools, found)
  }
  return found
}

/** Spelled as a tool, a helper word or a Hindi word is, so there is nothing to correct. */
const isKnown = (word: string, { uses, roots }: Dictionary) =>
  uses.has(word) || roots.has(root(word)) || /\d/.test(word) || isHelper(word) || meanings(word).length > 0

/** The letters that carry a word when the vowels are guessed: "soduko" and "sudoku" are both "sdk". */
const bones = (word: string) => (/^[a-z]+$/.test(word) ? word[0] + word.slice(1).replace(/[aeiouy]/g, '') : '')

/** The nearest words to one that is not in the dictionary, best first. */
function nearest(word: string, { uses }: Dictionary): string[] {
  const letters = [...word].length
  if (letters < SHORTEST) return []
  const most = letters <= 4 ? 1 : 2
  const rows: { known: string; cost: number; count: number }[] = []
  for (const [known, count] of uses) {
    const away = slips(word, known, most)
    // People seldom get the first letter wrong, so a word that keeps it is nearer.
    if (away <= most) rows.push({ known, cost: away + (known[0] === word[0] ? 0 : 0.5), count })
    // "compres" is one letter short of a word, not a word of its own.
    else if (known.startsWith(word) && known.length - word.length <= 3) rows.push({ known, cost: most, count })
    else if (letters > 4 && known.length === letters && bones(known).length > 2 && bones(known) === bones(word))
      rows.push({ known, cost: most, count })
  }
  const least = Math.min(...rows.map((row) => row.cost))
  return rows
    .filter((row) => row.cost <= least + 0.5)
    .sort((a, b) => a.cost - b.cost || b.count - a.count || a.known.length - b.known.length)
    .map((row) => row.known)
}

/** Up to three respellings of a search, each of which finds tools. Empty when nothing is near. */
export function suggestSpellings(tools: Searchable[], query: string): string[] {
  const known = dictionaryFor(tools)
  const typed = words(query).slice(0, 8)
  const found = respell(tools, known, typed)
  if (found.length) return found
  // "pasport foto": one word nobody uses here must not hide the correction of the other.
  const near = typed.filter((word) => isKnown(word, known) || nearest(word, known).length)
  return near.length && near.length < typed.length ? respell(tools, known, near) : []
}

function respell(tools: Searchable[], known: Dictionary, typed: string[]): string[] {
  const options = typed.map((word) => {
    const near = isKnown(word, known) ? [] : nearest(word, known)
    // The word as typed only stands when nothing is near it, or "compres" would be offered as a correction.
    return near.length ? near : [word]
  })
  if (options.every((list, i) => list[0] === typed[i])) return []

  const best = options.map((list) => list[0])
  const tries = [best]
  options.forEach((list, i) => {
    for (const other of list.slice(1, 4)) tries.push(best.map((word, j) => (j === i ? other : word)))
  })
  const original = typed.join(' ')
  const found: string[] = []
  for (const attempt of tries) {
    const text = attempt.join(' ')
    if (text === original || found.includes(text)) continue
    const result = findTools(tools, text)
    if (result.tools.length && !result.close) found.push(text)
    if (found.length === MAX_SUGGESTIONS) break
  }
  return found
}

/**
 * The correction that is safe to act on without asking: every changed word keeps
 * its first letter and is long enough to be sure of ("imge" only lacks a letter,
 * "pani" could be anything), or has two letters swapped. One letter exchanged for
 * another in a word of five is only sure beside a word that is right: "marge pdf"
 * is a slip, but "house" is a house and not a horse.
 */
export function surelyMeant(tools: Searchable[], query: string): string | null {
  const [best] = suggestSpellings(tools, query)
  if (!best) return null
  const typed = words(query).slice(0, 8)
  const meant = best.split(' ')
  if (typed.length !== meant.length) return null
  const sorted = (word: string) => [...word].sort().join('')
  const anchored = meant.some((word, i) => word === typed[i] && !isHelper(word))
  const sure = meant.every((word, i) => {
    const was = typed[i]
    if (word === was || sorted(word) === sorted(was)) return true
    const long = was.length >= 5 || (was.length === 4 && word.length === 5)
    if (was.length === 5 && word.length === 5 && !anchored) return false
    return word[0] === was[0] && long && slips(was, word, 2) <= (was.length < 9 ? 1 : 2)
  })
  return sure ? best : null
}
