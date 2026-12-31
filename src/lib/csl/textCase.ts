import { CLOSE, OPEN, plain, type Rich } from './rich'

/** Small words that stay small inside a title in every style. */
const SMALL = new Set(
  'a an the and n but for nor or so yet as at by down from in into like near of off on onto out over per than till to up upon v v. vs vs. via with'.split(
    ' ',
  ),
)

/** Longer prepositions. MLA keeps these small too; APA and Chicago give them a capital. */
const LONG_PREPOSITIONS = new Set(
  'about above across after against along amid among around before behind below beneath beside besides between beyond despite during except inside outside since through throughout toward towards under underneath until within without'.split(
    ' ',
  ),
)

/** The longest preposition each style writes small. */
export type SmallWords = 'three-letters' | 'four-letters' | 'any-length'

function isSmall(word: string, rule: SmallWords): boolean {
  const lower = word.toLowerCase()
  if (rule === 'any-length') return SMALL.has(lower) || LONG_PREPOSITIONS.has(lower)
  if (!SMALL.has(lower)) return false
  return lower.length <= (rule === 'three-letters' ? 3 : 4)
}

const hasLower = (text: string) => text !== text.toUpperCase()
const hasUpper = (text: string) => text !== text.toLowerCase()

/** Rewrites the characters of a run list in place, keeping its formatting. */
function rewrite(rich: Rich, change: (text: string, locked: (index: number) => boolean) => string[]): Rich {
  const text = plain(rich)
  const lockedAt: boolean[] = []
  for (const run of rich) for (let i = 0; i < run.text.length; i += 1) lockedAt.push(Boolean(run.keepCase))
  const units = change(text, (index) => lockedAt[index])
  let at = 0
  return rich.map((run) => {
    const next = { ...run, text: units.slice(at, at + run.text.length).join('') }
    at += run.text.length
    return next
  })
}

function upperFirst(units: string[], from: number, to: number) {
  for (let index = from; index < to; index += 1) {
    if (/[\p{L}\p{N}]/u.test(units[index])) {
      units[index] = units[index].toUpperCase()
      return
    }
  }
}

const WORD = new RegExp(`[^\\s${OPEN}${CLOSE}\\u2013\\u2014/()\\[\\]{}“”"-]+`, 'g')

function titleCase(rich: Rich, rule: SmallWords): Rich {
  return rewrite(rich, (text, locked) => {
    const units = text.split('')
    const words = [...text.matchAll(WORD)].filter((match) => /[\p{L}\p{N}]/u.test(match[0]))
    // "WAR AND PEACE" is a title in capitals; "DNA" or "IBM PC" is not.
    const shouting = !hasLower(text) && (words.length > 2 || words.some((match) => match[0].length > 5))
    words.forEach((match, position) => {
      const from = match.index
      const word = match[0]
      if (locked(from)) return
      const bare = word.replace(/^’(?=n’)|[^\p{L}\p{N}\p{M}.]+$/gu, '')
      const lead = text.slice(0, from).replace(/[\s\uE000“"(]+$/u, '')
      const startsPhrase = position === 0 || /[:?!]$/.test(lead) || (/\.$/.test(lead) && !/\b\p{L}{1,3}\.$/u.test(lead))
      const last = position === words.length - 1
      const startsCompound = text[from + word.length] === '-' && text[from - 1] !== '-'
      if (shouting) {
        for (let index = from; index < from + word.length; index += 1) units[index] = units[index].toLowerCase()
      } else if (hasUpper(word)) {
        // A capital that was typed stays, unless it is only an "Of" or "The" in the middle.
        const quoted = text[from - 1] === OPEN
        if (quoted || !isSmall(bare, rule) || hasUpper(word.slice(1))) return
      }
      if (!startsPhrase && !last && !startsCompound && isSmall(bare, rule)) {
        for (let index = from; index < from + word.length; index += 1) units[index] = units[index].toLowerCase()
        return
      }
      upperFirst(units, from, from + word.length)
    })
    return units
  })
}

function capitalizeFirst(rich: Rich): Rich {
  return rewrite(rich, (text, locked) => {
    const units = text.split('')
    const first = text.match(/^[^\p{L}\p{N}]*(\S+)/u)
    if (!first || hasUpper(first[1])) return units
    const from = first[0].length - first[1].length
    if (!locked(from)) upperFirst(units, from, first[0].length)
    return units
  })
}

export function applyCase(rich: Rich, textCase: string, rule: SmallWords): Rich {
  switch (textCase) {
    case 'title':
      return titleCase(rich, rule)
    case 'capitalize-first':
    case 'sentence':
      return capitalizeFirst(rich)
    case 'lowercase':
      return rewrite(rich, (text, locked) =>
        text.split('').map((unit, index) => (locked(index) ? unit : unit.toLowerCase())),
      )
    case 'uppercase':
      return rewrite(rich, (text, locked) =>
        text.split('').map((unit, index) => (locked(index) ? unit : unit.toUpperCase())),
      )
    case 'capitalize-all':
      return rewrite(rich, (text) => {
        const units = text.split('')
        for (const match of text.matchAll(/\S+/g)) upperFirst(units, match.index, match.index + match[0].length)
        return units
      })
    default:
      return rich
  }
}
