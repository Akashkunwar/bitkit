import { join, joinAll, type Rich } from './rich'
import type { CslName } from './types'

/** The options a style can set on names, from the whole style down to one `<name>`. */
export type NameOptions = Record<string, string>

const segmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter() : null

function firstLetter(word: string): string {
  if (!segmenter) return [...word][0] ?? ''
  for (const part of segmenter.segment(word)) return part.segment
  return ''
}

/** Names in these scripts are written family first, with no comma and no space. */
const FAMILY_FIRST = /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}ー・\s]+$/u

export function isFamilyFirst(name: CslName): boolean {
  const text = `${name.family ?? ''}${name.given ?? ''}`
  return text.length > 0 && FAMILY_FIRST.test(text)
}

/** True for "J", "JK", "J." and "J.R.R.", which are initials already. "ADA" is a name in capitals. */
function isInitials(word: string): boolean {
  return /^(?:\p{Lu}\p{M}*){1,2}$|^(?:\p{Lu}\p{M}*\.-?)+$/u.test(word)
}

/**
 * Splits "van Gogh" into "van" and "Gogh". Some styles file it under G and some
 * under V. A capital, as in "De Gaulle", says the word belongs to the name.
 */
function splitParticle(family: string): [string, string] {
  const [, particle = '', rest = family] =
    family.match(/^((?:\p{Ll}[\p{Ll}\p{M}]*\.?\s+)*(?:\p{Ll}{1,3}['’-])?)(?=\p{Lu})(.+)$/u) ?? []
  return [particle.trim(), rest]
}

/**
 * "Augusta Ada" to "A. A.", "Jean-Paul" to "J.-P.". With `all` off, only the
 * initials already there are spaced and dotted the way the style wants.
 */
export function initials(given: string, mark: string, all: boolean): string {
  const dot = mark.trimEnd()
  const words = given
    .trim()
    .split(/\s+/)
    .flatMap((word) => (isInitials(word) ? (word.match(/\p{Lu}\p{M}*/gu) ?? [word]).map((one) => `${one}.`) : [word]))
  let out = ''
  words.forEach((word) => {
    const short = isInitials(word)
    let piece = word
    let after = ' '
    if (short) {
      piece = word.replace(/\.$/, '') + dot
      after = mark.slice(dot.length)
    } else if (all && !/^\p{Ll}/u.test(word)) {
      piece = word
        .split('-')
        .filter((part, index) => part && (index === 0 || !/^\p{Ll}/u.test(part)))
        .map((part) => firstLetter(part) + dot)
        .join('-')
      after = mark.slice(dot.length)
    }
    out += piece + after
  })
  return out.trimEnd()
}

function givenText(name: CslName, options: NameOptions): string {
  const given = (name.given ?? '').trim()
  const mark = options['initialize-with']
  if (!given || mark === undefined) return given
  return initials(given, mark, options.initialize !== 'false')
}

const apostrophe = (text: string) => text.replace(/'/g, '’')

function oneName(name: CslName, options: NameOptions, inverted: boolean): string {
  if (name.literal !== undefined) return apostrophe(name.literal.trim())
  const family = (name.family ?? '').trim()
  if (options.form === 'short') return apostrophe(family || (name.given ?? '').trim())
  const given = givenText(name, options)
  if (!family) return apostrophe(given)
  if (isFamilyFirst(name)) return `${family}${(name.given ?? '').trim()}`
  const suffix = (name.suffix ?? '').trim()
  if (!inverted) return apostrophe([given, family, suffix].filter(Boolean).join(' '))
  const separator = options['sort-separator'] ?? ', '
  const [particle, main] = splitParticle(family)
  const keepsParticle = !particle || options['demote-non-dropping-particle'] === 'never'
  const parts = keepsParticle ? [family, given] : [main, `${given} ${particle}`.trim()]
  return apostrophe([...parts, suffix].filter(Boolean).join(separator))
}

/** A list of names with the style's order, joining word and "et al." rule. */
export function nameList(
  names: CslName[],
  options: NameOptions,
  words: { and: string; ampersand: string; etAl: Rich },
): Rich {
  const delimiter = options.delimiter ?? ', '
  const order = options['name-as-sort-order']
  const min = Number(options['et-al-min'] ?? 0)
  const useFirst = Number(options['et-al-use-first'] ?? 1)
  const shorten = min > 0 && names.length >= min && useFirst < names.length
  const shown = shorten ? names.slice(0, useFirst) : names
  const inverted = (index: number) => order === 'all' || (order === 'first' && index === 0)
  const written = shown.map((name, index): Rich => [{ text: oneName(name, options, inverted(index)) }])

  if (shorten) {
    if (options['et-al-use-last'] === 'true' && names.length > useFirst + 1) {
      const last: Rich = [{ text: `… ${oneName(names[names.length - 1], options, inverted(names.length - 1))}` }]
      return joinAll([...written, last], delimiter)
    }
    const rule = options['delimiter-precedes-et-al'] ?? 'contextual'
    const comma =
      rule === 'always' ||
      (rule === 'contextual' && shown.length > 1) ||
      (rule === 'after-inverted-name' && inverted(shown.length - 1))
    return joinAll([joinAll(written, delimiter), words.etAl], comma ? delimiter : ' ')
  }

  const joiner = options.and === 'symbol' ? words.ampersand : options.and === 'text' ? words.and : ''
  if (!joiner || written.length < 2) return joinAll(written, delimiter)
  const rule = options['delimiter-precedes-last'] ?? 'contextual'
  const comma =
    rule === 'always' ||
    (rule === 'contextual' && written.length > 2) ||
    (rule === 'after-inverted-name' && inverted(written.length - 2))
  const head = joinAll(written.slice(0, -1), delimiter)
  const link = comma ? `${delimiter}${joiner} ` : ` ${joiner} `
  return join(join(head, [{ text: link.replace(/ {2,}/g, ' ') }]), written[written.length - 1])
}
