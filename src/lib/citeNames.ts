import { isFamilyFirst } from './csl/names'

/** One author as the form holds it. An organisation keeps its whole name in `family`. */
export type Author = {
  kind: 'person' | 'organisation'
  given: string
  family: string
}

export const emptyAuthor = (): Author => ({ kind: 'person', given: '', family: '' })

const ORGANISATION =
  /\b(aayog|academy|administration|agency|alliance|association|authority|bank|board|bureau|cent(?:er|re)s?|college|commission|committee|company|consortium|corp(?:oration)?|council|court|department|directorate|federation|fund|foundation|government|group|hospital|inc|institut(?:e|ion)|laborator(?:y|ies)|league|library|limited|llc|llp|ltd|ministry|museum|nations|network|office|organi[sz]ation|parishad|parliament|party|press|programme|sabha|samiti|sansthan|school|secretariat|service|services|society|team|trust|union|university|vidyalaya|vidyapeeth)\b/i
const ORGANISATION_HI =
  /(विश्वविद्यालय|महाविद्यालय|मंत्रालय|संस्थान|संस्था|संगठन|सरकार|आयोग|परिषद|विभाग|समिति|संघ|निगम|बैंक|पुस्तकालय|अकादमी|प्रकाशन)/

/** Guesses whether a name belongs to an organisation. The form shows the guess so it can be changed. */
export function looksLikeOrganisation(name: string): boolean {
  const text = name.trim()
  if (ORGANISATION.test(text) || ORGANISATION_HI.test(text)) return true
  if (/^the\s+\S/i.test(text) || /\s(of|for|on)\s/i.test(text)) return true
  // UNICEF, NASA, WHO: one word, all capitals, too long to be initials.
  return /^\p{Lu}{3,}$/u.test(text)
}

const SUFFIX = /^(jr|sr|ii|iii|iv)\.?$/i
const TITLE = /^(?:by|dr|prof|professor|mr|mrs|ms|sir|shri|smt)\.?\s+|^(?:डॉ|प्रो|श्री|श्रीमती)\.?\s+/i
const COMPANY = /^(?:inc|llc|llp|ltd|plc|gmbh|(?:pvt|private)\.?\s+(?:ltd|limited))\.?$/i
/** With a space, "M. A." is two initials and not a degree. */
const DEGREE = /^(ph\.?\s?d|m\.?d|m\.?a|m\.?\s?sc|b\.?a|b\.?\s?sc|d\.?\s?phil)\.?$/i
const INITIALS = /^(?:\p{Lu}{1,2}\.?|(?:\p{Lu}\.\s?){1,3})$/u

function organisation(name: string): Author {
  return { kind: 'organisation', given: '', family: name }
}

/** Reads a name written in its everyday order: "Augusta Ada King", "Vincent van Gogh". */
function naturalOrder(name: string): Author {
  const words = name.split(/\s+/).filter(Boolean)
  let suffix = ''
  if (words.length > 2 && SUFFIX.test(words[words.length - 1])) suffix = ` ${words.pop()}`
  // "Norman DA", the way medical journals list authors, and "王 小明" put the family name first.
  let given = words.length
  while (given > 1 && INITIALS.test(words[given - 1]) && !SUFFIX.test(words[given - 1])) given -= 1
  if (given < words.length && !/\p{Ll}/u.test(words[0])) given = words.length
  if (given === words.length && words.length > 1 && isFamilyFirst({ family: name })) given = 1
  if (given < words.length) {
    return { kind: 'person', given: words.slice(given).join(' '), family: words.slice(0, given).join(' ') + suffix }
  }
  let start = words.length - 1
  while (start > 1 && /^\p{Ll}/u.test(words[start - 1])) start -= 1
  return {
    kind: 'person',
    given: words.slice(0, Math.max(start, 0)).join(' '),
    family: words.slice(Math.max(start, 0)).join(' ') + suffix,
  }
}

const wordCount = (text: string) => text.split(/\s+/).filter((word) => !/^\p{Ll}/u.test(word)).length

const isLone = (text: string) => wordCount(text) === 1 && !looksLikeOrganisation(text)

function readOne(name: string): Author {
  // A full stop at the end of a pasted list is not part of the name; the one in "J." and "Jr." is.
  const text = name
    .trim()
    .replace(TITLE, '')
    .replace(/(\p{Ll}{3,})\.$/u, '$1')
  if (looksLikeOrganisation(text)) return organisation(text)
  const parts = text.split(/\s*,\s*/).filter(Boolean)
  // After a family name on its own, "M.A." can only be initials.
  const [family, ...rest] = parts.filter((part, index) => !DEGREE.test(part) || (index === 1 && isLone(parts[0])))
  if (!family) return emptyAuthor()
  if (!rest.length) return naturalOrder(family)
  if (rest.length === 1 && SUFFIX.test(rest[0])) return naturalOrder(`${family} ${rest[0]}`)
  const suffix = rest.find((part) => SUFFIX.test(part))
  const given = rest.filter((part) => part !== suffix).join(' ')
  return { kind: 'person', given, family: suffix ? `${family} ${suffix}` : family }
}

/** Decides which commas separate people and which sit inside "Lovelace, Ada". */
function splitCommas(text: string): string[] {
  const parts = text
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
  const names: string[] = []
  for (let index = 0; index < parts.length; index += 1) {
    const part = parts[index]
    const next = parts[index + 1]
    if (names.length && (SUFFIX.test(part) || DEGREE.test(part) || COMPANY.test(part))) {
      names[names.length - 1] += `, ${part}`
      continue
    }
    const aloneBefore = isLone(part)
    const canBeGiven =
      next &&
      !SUFFIX.test(next) &&
      !COMPANY.test(next) &&
      !looksLikeOrganisation(next) &&
      (aloneBefore || !DEGREE.test(next))
    // "García Márquez, Gabriel": two family names, then a lone first name or initials.
    const doubleFamily =
      /^\p{Lu}/u.test(part) && wordCount(part) === 2 && Boolean(next) && (wordCount(next) === 1 || INITIALS.test(next))
    if ((aloneBefore || doubleFamily) && canBeGiven) {
      names.push(`${part}, ${next}`)
      index += 1
    } else names.push(part)
  }
  return names
}

/**
 * "Ministry of Health and Family Welfare" and "Food and Agriculture
 * Organization" are one name each; "UNICEF and the World Bank" is two.
 */
function isOneOrganisation(left: string, right: string): boolean {
  if (/^the\s/i.test(right) || left.includes(',')) return false
  if (looksLikeOrganisation(left) && /\s(of|for|on)\s/i.test(left)) return !/\s(of|for)\s/i.test(right)
  const openEnded = /^\S+$/.test(left) || /^(national|international|federal)\s\S+$/i.test(left)
  return openEnded && !looksLikeOrganisation(left) && looksLikeOrganisation(right)
}

const SEPARATOR = /[;\n\t|•]+|\s\/\s/

/**
 * Reads a pasted list of names in any common order: "Ada Lovelace and Charles
 * Babbage", "Lovelace, Ada; Babbage, Charles", "Lovelace, A., & Babbage, C.",
 * one to a line, or an organisation whose own name has "and" in it.
 */
export function parseNames(text: string): Author[] {
  const clean = text.replace(/[,;]?\s*\bet al\b\.?/gi, '').trim()
  const separate = SEPARATOR.test(clean)
  const pieces = clean.split(SEPARATOR).flatMap((piece) => {
    const whole = piece.trim().replace(/^(?:and|&)(?:\s+|$)/i, '')
    if (!whole) return []
    const joined = whole.split(/\s*,?\s+(?:and|&|और|एवं)\s+/i)
    if (joined.length === 2 && isOneOrganisation(joined[0], joined[1])) return [whole]
    if (separate && joined.length === 1) return [whole]
    return joined.flatMap((part) => (looksLikeOrganisation(part) && !part.includes(',') ? [part] : splitCommas(part)))
  })
  return pieces.map(readOne).filter((author) => author.family || author.given)
}

const SEVERAL = /[;\n,]|\s(?:and|&|और|एवं)\s/i

/**
 * A row where "Lovelace, Ada" or a whole list was typed into one box, read as
 * the authors it names. Null when the row is already one plain name.
 */
export function splitRow(author: Author): Author[] | null {
  if (author.kind === 'organisation') return null
  const parts = [author.given, author.family].map((part) => part.trim()).filter(Boolean)
  if (!parts.some((part) => SEVERAL.test(part))) return null
  const read = parseNames(parts.join(' '))
  return read.length ? read : null
}

/** What a row might have been meant as. Only a suggestion: "Arthur C. Bank" is a person. */
export function suggestRow(author: Author): Author[] | null {
  if (author.kind === 'organisation') return null
  const parts = [author.given, author.family].map((part) => part.trim()).filter(Boolean)
  const whole = parts.join(' ')
  const count = whole.split(/\s+/).length
  if (looksLikeOrganisation(whole) && (parts.length === 1 || count > 2)) return [organisation(whole)]
  // "Ada Lovelace" typed into one box, with the other left empty.
  if (count < 2 || parts.length > 1 || (author.family.trim() && count > 2)) return null
  const [read] = parseNames(whole)
  return read?.given && !/^\p{Ll}/u.test(read.given) ? [read] : null
}
