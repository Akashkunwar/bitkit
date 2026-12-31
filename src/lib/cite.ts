import { readStyle, writeReference, type Style } from './csl/engine'
import { toHtml, toRuns, toText, type Rich } from './csl/rich'
import type { SmallWords } from './csl/textCase'
import type { CslDate, CslItem, CslName } from './csl/types'
import { emptyAuthor, splitRow, type Author } from './citeNames'
import { plainDigits } from './digits'
import apa from './csl/styles/apa.csl?raw'
import chicago from './csl/styles/chicago-notes-bibliography.csl?raw'
import mla from './csl/styles/modern-language-association.csl?raw'
import english from './csl/styles/locales-en-US.xml?raw'

export type SourceKind = 'book' | 'article' | 'website'

/** What the visitor types. Every field is text, so a half-finished form is still a form. */
export type Source = {
  kind: SourceKind
  authors: Author[]
  title: string
  /** The title is not in English, so its capitals stay as typed. */
  foreign: boolean
  /** The journal or the website. */
  container: string
  publisher: string
  edition: string
  volume: string
  issue: string
  pages: string
  year: string
  /** "1" to "12", or "s1" to "s4" for a season. */
  month: string
  day: string
  /** A DOI or a web address. */
  link: string
  /** The day it was read, as YYYY-MM-DD. */
  accessed: string
}

export const emptySource = (kind: SourceKind = 'book'): Source => ({
  kind,
  authors: [emptyAuthor()],
  title: '',
  foreign: false,
  container: '',
  publisher: '',
  edition: '',
  volume: '',
  issue: '',
  pages: '',
  year: '',
  month: '',
  day: '',
  link: '',
  accessed: '',
})

/* ---------- Styles ---------- */

export type StyleId = 'apa' | 'mla' | 'chicago'

export const STYLE_IDS: readonly StyleId[] = ['apa', 'mla', 'chicago']

export type Styles = Record<StyleId, Style>

const FILES: Record<StyleId, { xml: string; smallWords: SmallWords }> = {
  apa: { xml: apa, smallWords: 'three-letters' },
  mla: { xml: mla, smallWords: 'any-length' },
  chicago: { xml: chicago, smallWords: 'four-letters' },
}

let read: Styles | null = null

/** The three official styles. Reading them takes a moment, so it happens once. */
export function citationStyles(): Styles {
  const parse = (id: StyleId) => readStyle(FILES[id].xml, english, FILES[id].smallWords)
  read ??= { apa: parse('apa'), mla: parse('mla'), chicago: parse('chicago') }
  return read
}

/* ---------- Reading the form ---------- */

export type Problem = 'year' | 'day' | 'day-needs-month'

function readYear(text: string): { years?: number[]; circa?: boolean; literal?: string; problem?: Problem } {
  const year = plainDigits(text).trim()
  if (!year || /^(n\.?\s?d\.?|no date)$/i.test(year)) return {}
  const circa = /^(?:c|ca|circa)\b\.?\s*/i
  const bare = year.replace(circa, '')
  const extra = circa.test(year) ? { circa: true } : {}
  const era = bare.match(/^(\d{1,4})\s*(b\.?\s?c\.?(?:\s?e\.?)?|a\.?\s?d\.?|c\.?\s?e\.?)$/i)
  if (era) return { years: [/^b/i.test(era[2]) ? -Number(era[1]) : Number(era[1])], ...extra }
  if (/^\d{1,4}$/.test(bare) && Number(bare) > 0) return { years: [Number(bare)], ...extra }
  const range = bare.match(/^(\d{4})\s*[-–/]\s*(\d{2}|\d{4})$/)
  if (range) {
    const to = range[2].length === 2 ? Number(range[1].slice(0, 2) + range[2]) : Number(range[2])
    if (to > Number(range[1])) return { years: [Number(range[1]), to], ...extra }
  }
  // "forthcoming" and "in press" are printed as they are. Anything else with digits is a mistake.
  return /\d/.test(year) ? { problem: 'year' } : { literal: year }
}

const daysIn = (year: number, month: number) => new Date(Date.UTC(2000 + (year % 400), month, 0)).getUTCDate()

export function readDate(source: Pick<Source, 'year' | 'month' | 'day'>): { date?: CslDate; problem?: Problem } {
  const { years, circa, literal, problem } = readYear(source.year)
  if (problem) return { problem }
  if (literal) return { date: { literal } }
  if (!years) return {}
  const extra = circa ? { circa } : {}
  if (years.length > 1) return { date: { 'date-parts': years.map((year) => [year]), ...extra } }
  const season = source.month.match(/^s([1-4])$/)
  if (season) return { date: { 'date-parts': [years], season: Number(season[1]), ...extra } }
  const month = Number(source.month)
  const dayText = plainDigits(source.day).trim()
  if (!month) return { date: { 'date-parts': [years], ...extra }, problem: dayText ? 'day-needs-month' : undefined }
  if (!dayText) return { date: { 'date-parts': [[...years, month]], ...extra } }
  const day = Number(dayText)
  const real = /^\d{1,2}$/.test(dayText) && day >= 1 && day <= daysIn(years[0], month)
  if (!real) return { date: { 'date-parts': [[...years, month]], ...extra }, problem: 'day' }
  return { date: { 'date-parts': [[...years, month, day]], ...extra } }
}

function readAccessed(iso: string): CslDate | undefined {
  const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  return match ? { 'date-parts': [match.slice(1).map(Number)] } : undefined
}

const DOI = /^(?:https?:\/\/(?:dx\.|www\.)?doi\.org\/|doi:\s*)?(10\.\d{4,9}\/\S*[^\s.,;])[.,;]?$/i

export function readLink(link: string): { DOI?: string; URL?: string } {
  const text = link.trim()
  if (!text) return {}
  const doi = text.match(DOI)
  return doi ? { DOI: doi[1] } : { URL: text }
}

const NUMBER_WORDS = 'first second third fourth fifth sixth seventh eighth ninth tenth'.split(' ')

/** "2nd edition" and "Second ed." become "2". A first edition is not mentioned in a reference. */
export function readEdition(edition: string): string {
  const text = plainDigits(edition)
    .trim()
    .replace(/\s*\b(?:edition|edn|ed)\b\.?$/i, '')
  const word = NUMBER_WORDS.indexOf(text.toLowerCase()) + 1
  const number = word || Number(text.match(/^(\d+)(?:st|nd|rd|th)?$/i)?.[1] ?? 0)
  if (number) return number === 1 ? '' : String(number)
  if (!text) return ''
  // "Revised" alone would read as a loose word, so it becomes "Revised ed." too.
  const bare = text === edition.trim() && text.split(/\s+/).length < 3 && !/\bversion$/i.test(text)
  return bare ? `${text} ed.` : edition.trim().replace(/\bedition$/i, 'ed.')
}

const SUFFIX = /[\s,]+((?:Jr|Sr)\.?|II|III|IV)$/i

function toName(author: Author): CslName | null {
  const family = author.family.trim()
  const given = author.given.trim()
  if (author.kind === 'organisation') return family ? { literal: family } : null
  if (!family && !given) return null
  // One name in the wrong box is still the whole name: "Premchand" must not shrink to "P."
  if (!family) return { family: given }
  const suffix = family.match(SUFFIX)
  if (!suffix) return { family, given }
  const word = /^[js]r$/i.test(suffix[1]) ? `${suffix[1]}.` : suffix[1]
  return { family: family.slice(0, suffix.index), given, suffix: word }
}

/**
 * APA leaves a title in small letters, but gives a capital to its first word and
 * to the first word of a subtitle. Words like iPhone, mRNA and p53 stay.
 */
function apaTitle(title: string): string {
  return title.replace(
    /(^|[:?!]\s+|—\s*)([“"‘'([]*)(\p{Ll})(?=[\p{Ll}\p{M}'’-]*(?:[^\p{L}\p{N}]|$))/gu,
    (_, before: string, open: string, letter: string) => before + open + letter.toUpperCase(),
  )
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/**
 * Turns the form into the shape the styles read. Each manual also has a rule
 * the style files cannot express, for an organisation that publishes its own
 * work: APA leaves the publisher out, MLA leaves the author out. APA's capitals
 * are the other one.
 */
export function toItem(source: Source, style: StyleId): CslItem {
  const text = (value: string) => value.trim() || undefined
  const online = readLink(source.link)
  const item: CslItem = {
    type: source.kind === 'article' ? 'article-journal' : source.kind === 'website' ? 'webpage' : 'book',
    title: text(style === 'apa' && !source.foreign ? apaTitle(source.title.trim()) : source.title),
    language: source.foreign ? 'und' : 'en',
    issued: readDate(source).date,
    ...online,
  }
  if (source.kind === 'book') {
    item.publisher = text(source.publisher)
    item.edition = readEdition(source.edition) || undefined
  } else item['container-title'] = text(source.container)
  if (source.kind === 'article') {
    item.volume = text(plainDigits(source.volume))
    item.issue = text(plainDigits(source.issue))
    item.page = text(plainDigits(source.pages).replace(/^pp?\.?\s*(?=\d)/i, ''))
  } else {
    item.issued = source.kind === 'book' ? readDate({ ...source, month: '', day: '' }).date : item.issued
  }
  if (source.kind === 'website' && online.URL) item.accessed = readAccessed(source.accessed)

  const names = source.authors
    .flatMap((author) => splitRow(author) ?? [author])
    .map(toName)
    .filter((name): name is CslName => name !== null)
  const owner = names.length === 1 ? names[0].literal : undefined
  const field = source.kind === 'book' ? 'publisher' : source.kind === 'website' ? 'container-title' : null
  const publishedByAuthor = Boolean(owner && field && item[field] && same(owner, String(item[field])))
  if (field && publishedByAuthor && style === 'apa') item[field] = undefined
  item.author = publishedByAuthor && style === 'mla' ? undefined : names
  return item
}

export type Reference = { text: string; html: string; runs: Rich }

export function writeCitation(styles: Styles, id: StyleId, source: Source): Reference {
  const rich = writeReference(styles[id], toItem(source, id))
  return { text: toText(rich), html: toHtml(rich), runs: toRuns(rich) }
}

/* ---------- Capitals ---------- */

const words = (title: string) => title.match(/[\p{L}\p{N}][\p{L}\p{N}\p{M}'’.]*/gu) ?? []

/** True for "Notes on the Analytical Engine": most of the longer words after the first have a capital. */
export function looksTitleCased(title: string): boolean {
  const long = words(title)
    .slice(1)
    .filter((word) => word.length > 3 && /\p{Lu}|\p{Ll}/u.test(word))
  return long.length > 1 && long.filter((word) => /^\p{Lu}/u.test(word)).length / long.length > 0.6
}

/**
 * Small letters except for the first word and the first after a colon. Words
 * with inner capitals (DNA, iPhone) stay. Names lose theirs, which is why the
 * form asks the visitor to check.
 */
export function toSentenceCase(title: string): string {
  const shouting = title === title.toUpperCase()
  let start = true
  return title.replace(/[\p{L}\p{N}][\p{L}\p{N}\p{M}'’]*|[:?!]/gu, (word) => {
    if (/^[:?!]$/.test(word)) {
      start = true
      return word
    }
    const first = start
    start = false
    if (!shouting && /\p{Lu}/u.test(word.slice(1))) return word
    const lower = word === 'I' ? word : word.toLowerCase()
    return first ? lower.replace(/^\p{L}/u, (letter) => letter.toUpperCase()) : lower
  })
}
