/**
 * Finds words and private numbers on PDF pages, and where they are, so they
 * can all be blacked out at once.
 */
import type { PageViewport } from 'pdfjs-dist'
import { plainDigits } from './digits'
import { findSensitive, type RedactTarget } from './extract'
import type { Point } from './pdfEdit'
import { glyphSpan, lineCorners, type PageText, type TextUnit, type UnitChar, type UnreadLetter } from './pdfGlyphs'
import { boxAround, covers, type Box } from './pdfMarks'
import { wordPattern } from './pdfTextEdit'

export type FindKind = 'words' | 'email' | 'phone' | 'card' | 'pan' | 'aadhaar'
export const FIND_KINDS: readonly FindKind[] = ['words', 'email', 'phone', 'card', 'pan', 'aadhaar']

export type FindQuery = {
  /** One word or phrase per line, or separated by commas. */
  words: string
  wholeWords: boolean
  kinds: readonly FindKind[]
}

export type FoundText = { kind: FindKind; text: string; start: number; end: number }

const LEFT_TO_RIGHT = /[\p{Script=Latin}\p{Nd}]/u
const RTL = /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}]/u

/** Letters in reading order. A PDF keeps Urdu, Arabic and Hebrew in the order they are seen, from the left. */
function readingOrder(chars: readonly UnitChar[], text: string): readonly UnitChar[] {
  if (!RTL.test(text)) return chars
  const out: UnitChar[] = []
  for (let i = chars.length - 1; i >= 0;) {
    let from = i
    // Numbers and Latin words in between run the other way.
    while (from >= 0 && LEFT_TO_RIGHT.test(chars[from].text)) from -= 1
    if (from === i) out.push(chars[i--])
    else {
      out.push(...chars.slice(from + 1, i + 1))
      i = from
    }
  }
  return out
}

type Place = { unit: TextUnit; char: UnitChar }

/** The words of a page as one string, with the letter each character came from. Lines end in a line break. */
export function readable({ units }: Pick<PageText, 'units'>): { text: string; places: (Place | null)[] } {
  const byId = new Map(units.map((unit) => [unit.id, unit]))
  const next = new Map(units.flatMap((unit) => (unit.after === null ? [] : [[unit.after, unit] as const])))
  const places: (Place | null)[] = []
  let text = ''
  const add = (words: string, place: Place | null) => {
    text += words
    for (let i = 0; i < words.length; i += 1) places.push(place)
  }
  for (const first of units) {
    if (first.after !== null && byId.has(first.after)) continue
    let before: TextUnit | undefined
    for (let unit: TextUnit | undefined = first; unit; unit = next.get(unit.id)) {
      if (before && unit.from - before.to > 0.17 * Math.max(unit.em, before.em)) add(' ', null)
      for (const char of readingOrder(unit.chars, unit.text)) add(char.text, char.glyph ? { unit, char } : null)
      before = unit
    }
    add('\n', null)
  }
  return { text, places }
}

/** Four groups of four are a card number to anyone reading, also when its last digit does not add up. */
const CARD_LAYOUT = /(?<![\d-])\d{4}([ -])\d{4}\1\d{4}\1\d{4}(?![\d-])/g
const PAN = /(?<![a-z0-9])[a-z]{5}\d{4}[a-z](?![a-z0-9])/gi

/**
 * Numbers that are only likely to be a phone: any country code, a leading 0
 * for another town, toll-free lines, and whatever follows a word like "Tel".
 * One too many can be unticked. One too few would stay in the file unseen.
 */
const LIKELY_PHONES: [RegExp, number, number][] = [
  [/(?<![\w+])\+ ?\(?\d[\d ().-]{6,20}\d(?!\w)/g, 8, 15],
  [/(?<![\w.,/-])\(?0\d{1,4}\)?(?:[ .-]{0,2}\d){6,9}(?!\w|[/.,-]\d)/g, 10, 11],
  [/(?<![\w-])1(?:800|860)(?:[ -]\d{2,4}){2,3}(?![\w-])/g, 9, 13],
  [
    /(?<=(?<!\p{L})(?:tel|telephone|phone|ph|fax|mob|mobile|cell|whatsapp|फ़ोन|फोन|मोबाइल)(?: ?(?:no|number|नंबर))?[ .:-]{1,4})\(?\d[\d ().-]{4,18}\d(?!\w)/giu,
    6,
    15,
  ],
]

const DATE_AND_TIME = /^\d{1,2}([.-])\d{1,2}\1\d{4}(?!\d)/

/**
 * The text as people type it: one kind of dash, quote mark and space, and one
 * space at a time. `at` holds the place each character came from. With `join`,
 * a word cut in two at the end of a line is put together again.
 */
function plainText(raw: string, join = false): { text: string; at: number[] } {
  let text = ''
  const at: number[] = []
  for (let i = 0; i < raw.length; i += 1) {
    let ch = raw[i]
    if (ch !== '\n' && /\s/.test(ch)) {
      if (text.endsWith(' ')) continue
      ch = ' '
    } else if (/[\u2010-\u2015\u2212]/.test(ch)) ch = '-'
    else if (/[\u2018\u2019\u02bc]/.test(ch)) ch = "'"
    else if (/[\u201c\u201d]/.test(ch)) ch = '"'
    if (join && ch === '-' && raw[i + 1] === '\n' && /\p{L}$/u.test(text) && /^\p{L}/u.test(raw.slice(i + 2, i + 4))) {
      i += 1
      continue
    }
    text += ch
    at.push(i)
  }
  return { text, at }
}

/** Scripts whose vowels and accents hang on the letters. PDF files often leave those out or store them out of order. */
const HANGING_SIGNS =
  /[\p{Script=Devanagari}\p{Script=Bengali}\p{Script=Gurmukhi}\p{Script=Gujarati}\p{Script=Oriya}\p{Script=Tamil}\p{Script=Telugu}\p{Script=Kannada}\p{Script=Malayalam}\p{Script=Sinhala}\p{Script=Thai}\p{Script=Arabic}\p{Script=Hebrew}]/u
const SIGN = /[\p{M}\u200b-\u200f\u2060\ufeff]/u

/**
 * Finds words by their main letters only. That can find a little too much,
 * which someone who hides words can put right. Too little would go unseen.
 */
function findByMainLetters(text: string, words: string, wholeWords: boolean): [number, number][] {
  const bare = (part: string) => [...part.normalize('NFKD')].filter((ch) => !SIGN.test(ch)).join('')
  const pattern = wordPattern(bare(words), { matchCase: false, wholeWords })
  if (!pattern) return []
  let letters = ''
  const from: number[] = []
  let at = 0
  for (const ch of text) {
    const kept = bare(ch)
    letters += kept
    for (let i = 0; i < kept.length; i += 1) from.push(at)
    at += ch.length
  }
  return [...letters.matchAll(pattern)].map((hit) => {
    let start = from[hit.index]
    const last = from[hit.index + hit[0].length - 1]
    let end = last + String.fromCodePoint(text.codePointAt(last)!).length
    while (start > 0 && SIGN.test(text[start - 1])) start -= 1
    while (end < text.length && SIGN.test(text[end])) end += 1
    return [start, end]
  })
}

export function findInText(raw: string, query: FindQuery): FoundText[] {
  const wanted = new Set(query.kinds)
  const digits = plainDigits(raw)
  // Other digits are replaced one for one, or the places would no longer match.
  const source = digits.length === raw.length ? digits : raw
  const plain = plainText(source)
  const { text } = plain
  let found: FoundText[] = []
  const add = (kind: FindKind, from: number, to: number, { at } = plain) => {
    if (to <= from) return
    const [start, end] = [at[from], at[to - 1] + 1]
    if (found.some((hit) => start >= hit.start && end <= hit.end)) return
    const shown = raw.slice(start, end).replace(/(?<=\p{L})[-\u2010]\n(?=\p{L})/gu, '')
    const hit = { kind, text: shown.replace(/\s+/g, ' ').trim(), start, end }
    // The whole number takes the place of the part of it that was found first.
    found = [...found.filter((old) => old.kind !== kind || old.start < start || old.end > end), hit]
  }

  if (wanted.has('words')) {
    const joined = plainText(source, true)
    for (const typed of query.words.split(/[\n,;]/)) {
      const words = plainText(plainDigits(typed)).text
      const pattern = wordPattern(words, { matchCase: false, wholeWords: query.wholeWords })
      if (!pattern) continue
      for (const page of joined.text.length < text.length ? [plain, joined] : [plain]) {
        for (const hit of page.text.matchAll(pattern)) add('words', hit.index, hit.index + hit[0].length, page)
      }
      if (HANGING_SIGNS.test(words)) {
        for (const [start, end] of findByMainLetters(text, words, query.wholeWords)) add('words', start, end)
      }
    }
  }
  if (wanted.has('card')) {
    for (const hit of text.matchAll(CARD_LAYOUT)) add('card', hit.index, hit.index + hit[0].length)
  }
  const targets = (['email', 'card', 'aadhaar', 'pan', 'phone'] as const).filter((kind) => wanted.has(kind))
  if (targets.length) {
    // Line by line, or the end of one row and the start of the next would make a number together.
    let at = 0
    for (const line of text.split('\n')) {
      const { hits } = findSensitive(line, { targets: targets as RedactTarget[], style: 'block' })
      for (const hit of hits) {
        // The first twelve digits of a card are not an Aadhaar number.
        const card = hit.type === 'aadhaar' && /^[ -]?\d{4}(?!\d)/.test(line.slice(hit.end))
        if (!card) add(hit.type as FindKind, at + hit.start, at + hit.end)
      }
      if (wanted.has('pan')) {
        for (const hit of line.matchAll(PAN)) add('pan', at + hit.index, at + hit.index + hit[0].length)
      }
      if (wanted.has('phone')) {
        for (const [pattern, least, most] of LIKELY_PHONES) {
          for (const hit of line.matchAll(pattern)) {
            const count = hit[0].replace(/\D/g, '').length
            if (count >= least && count <= most && !DATE_AND_TIME.test(hit[0]))
              add('phone', at + hit.index, at + hit.index + hit[0].length)
          }
        }
      }
      at += line.length + 1
    }
  }
  return found.sort((a, b) => a.start - b.start)
}

/** Part of a line, as a box on the page the way it is shown. */
export function viewBox(unit: TextUnit, viewport: PageViewport, from = unit.from, to = unit.to): Box {
  return boxAround(
    lineCorners(unit, from, to).map(({ x, y }) => {
      const [shownX, shownY] = viewport.convertToViewportPoint(x, y)
      return { x: shownX, y: shownY }
    }),
  )
}

/** The stretch, made longer by letters without a reading that touch it: they belong to the same word. */
function withUnread(unit: TextUnit, span: [number, number], unread: readonly UnreadLetter[]): [number, number] {
  const near = unread.filter(
    ({ line, direction: d }) =>
      Math.abs(line - unit.line) < unit.em * 0.35 &&
      Math.abs(d.x - unit.direction.x) < 0.01 &&
      Math.abs(d.y - unit.direction.y) < 0.01,
  )
  let [from, to] = span
  for (let grew = true; grew;) {
    grew = false
    for (const letter of near) {
      if (letter.from > to + unit.em * 0.1 || letter.to < from - unit.em * 0.1) continue
      if (letter.from >= from && letter.to <= to) continue
      ;[from, to, grew] = [Math.min(from, letter.from), Math.max(to, letter.to), true]
    }
  }
  return [from, to]
}

export type Match = FoundText & { boxes: Box[] }

/** What was found on a page, with a box over every piece. Slanted text gets one upright box around it. */
export function findOnPage(
  page: Pick<PageText, 'units' | 'unread'>,
  viewport: PageViewport,
  query: FindQuery,
): Match[] {
  const { text, places } = readable(page)
  return findInText(text, query).flatMap((hit) => {
    const parts = new Map<TextUnit, [number, number]>()
    for (const place of places.slice(hit.start, hit.end)) {
      if (!place) continue
      const [from, to] = glyphSpan(place.unit, place.char.glyph!)
      const known = parts.get(place.unit)
      parts.set(place.unit, known ? [Math.min(known[0], from), Math.max(known[1], to)] : [from, to])
    }
    const boxes = [...parts].map(([unit, span]) => {
      const [from, to] = withUnread(unit, span, page.unread)
      // A little wider than the letters, since some lean out of their own space.
      const room = unit.em * 0.06
      return viewBox(unit, viewport, from - room, to + room)
    })
    return boxes.length ? [{ ...hit, boxes }] : []
  })
}

/** Boxes that no black box on the page covers yet. */
export const uncovered = (boxes: readonly Box[], black: readonly Box[]): Box[] =>
  boxes.filter((box) => !black.some((other) => covers(other, box)))

/** Whole words of one line, measured along it. */
export type WordSpan = { unit: TextUnit; from: number; to: number }

/**
 * The words under a stroke across the page, one piece per line, for underlining
 * and striking through. Empty when there is no text there.
 */
export function wordsUnder(page: Pick<PageText, 'units'>, viewport: PageViewport, stroke: Box): WordSpan[] {
  const out: WordSpan[] = []
  for (const unit of page.units) {
    const area = viewBox(unit, viewport)
    const upright = area.h > area.w && unit.text.length > 1
    /** Along the line and across it, whichever way the line runs. */
    const along = (box: Box) => (upright ? [box.y, box.y + box.h] : [box.x, box.x + box.w])
    const across = (box: Box) => (upright ? [box.x, box.x + box.w] : [box.y, box.y + box.h])
    const [a0, a1] = across(area)
    const [s0, s1] = across(stroke)
    const middle = (s0 + s1) / 2
    if (!(middle > a0 && middle < a1) && Math.min(a1, s1) - Math.max(a0, s0) < (a1 - a0) * 0.5) continue

    const [t0, t1] = along(stroke)
    let from = Infinity
    let to = -Infinity
    let spans: [number, number][] = []
    const endWord = () => {
      const start = Math.min(...spans.map(([low]) => low))
      const end = Math.max(...spans.map(([, high]) => high))
      spans = []
      if (!(end > start)) return
      const [w0, w1] = along(viewBox(unit, viewport, start, end))
      if (Math.min(w1, t1) - Math.max(w0, t0) < Math.min(2, (w1 - w0) * 0.3)) return
      from = Math.min(from, start)
      to = Math.max(to, end)
    }
    for (const { text, glyph } of unit.chars) {
      if (/^\s+$/.test(text)) endWord()
      else if (glyph) spans.push(glyphSpan(unit, glyph))
    }
    endWord()
    if (from < to) out.push({ unit, from, to })
  }
  return out
}

/** The line to draw under some words, or through them. */
export function ruleFor(
  { unit, from, to }: WordSpan,
  viewport: PageViewport,
  style: 'underline' | 'strike',
): [Point, Point] {
  const { direction: d } = unit
  const v = unit.line + unit.em * (style === 'underline' ? -0.13 : 0.27)
  const at = (u: number): Point => {
    const [x, y] = viewport.convertToViewportPoint(u * d.x - v * d.y, u * d.y + v * d.x)
    return { x, y }
  }
  return [at(from), at(to)]
}
