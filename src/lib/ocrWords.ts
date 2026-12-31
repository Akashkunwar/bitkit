import type { OcrWord } from './ocr'

/** Comparing every word with every other takes this much memory at most. Longer corrections are spread evenly. */
const LARGEST = 4_000_000

/** Which words of two lists are the same, as pairs of places in them. */
function same(a: string[], b: string[]): [number, number][] {
  if (a.length * b.length > LARGEST) return []
  const wide = b.length + 1
  const best = new Uint16Array((a.length + 1) * wide)
  for (let i = a.length - 1; i >= 0; i -= 1)
    for (let j = b.length - 1; j >= 0; j -= 1)
      best[i * wide + j] =
        a[i] === b[j] ? best[(i + 1) * wide + j + 1] + 1 : Math.max(best[(i + 1) * wide + j], best[i * wide + j + 1])
  const pairs: [number, number][] = []
  for (let i = 0, j = 0; i < a.length && j < b.length;) {
    if (a[i] === b[j]) pairs.push([i++, j++])
    else if (best[(i + 1) * wide + j] >= best[i * wide + j + 1]) i += 1
    else j += 1
  }
  return pairs
}

/** Gives the words of a page the spelling of its corrected text. Each stays where it stands in the picture. */
export function correctWords(words: OcrWord[], text: string): OcrWord[] {
  const typed = text.split(/\s+/).filter(Boolean)
  const read = words.map((word) => word.text)
  if (typed.length === read.length && typed.every((word, i) => word === read[i])) return words
  const result: OcrWord[] = []
  let [i, j] = [0, 0]
  for (const [atWord, atTyped] of [...same(read, typed), [read.length, typed.length]]) {
    const old = words.slice(i, atWord)
    const fresh = typed.slice(j, atTyped)
    if (old.length) {
      const share = old.map((): string[] => [])
      const stretch = Math.max(fresh.length, old.length)
      fresh.forEach((word, n) => share[Math.floor((n * old.length) / stretch)].push(word))
      old.forEach((word, n) => {
        if (share[n].length) result.push({ ...word, text: share[n].join(' ') })
      })
    }
    // Typed between two words that were read right: it goes with the one before it, or else with the one after.
    const extra = old.length ? '' : fresh.join(' ')
    const before = result.at(-1)
    if (extra && before) before.text += ` ${extra}`
    const next = words[atWord]
    if (next) result.push({ ...next, text: extra && !before ? `${extra} ${next.text}` : next.text })
    i = atWord + 1
    j = atTyped + 1
  }
  return result
}
