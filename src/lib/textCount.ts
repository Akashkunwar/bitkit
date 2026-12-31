import { splitSentences } from './sentences'

/** The one place that counts text, so every tool gives the same numbers for the same words. */
export type Counts = {
  /** What a person calls characters: one family emoji is one. */
  graphemes: number
  graphemesNoSpaces: number
  /** What JavaScript and many databases count: UTF-16 code units. */
  characters: number
  charactersNoSpaces: number
  words: number
  sentences: number
  paragraphs: number
  lines: number
  bytes: number
  urls: number
  emoji: number
}

export const URL_PATTERN = /https?:\/\/\S+/g

/** Average adult reading and speaking speed, in words per minute. */
export const READING_WPM = 238
export const SPEAKING_WPM = 140

const segmenters = new Map<string, Intl.Segmenter | null>()

function segmenter(granularity: 'grapheme' | 'word'): Intl.Segmenter | null {
  let found = segmenters.get(granularity)
  if (found === undefined) {
    found = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined, { granularity }) : null
    segmenters.set(granularity, found)
  }
  return found
}

/** Letters written one after another without joining, where the quick way below is right. */
const SIMPLE = /^[\n\u0020-\u007e\u00a0-\u02ff\u2010-\u2027\u2030-\u205e]*$/

export function countGraphemes(input: string): number {
  if (SIMPLE.test(input)) return input.length
  const by = segmenter('grapheme')
  if (!by) return [...input].length
  let count = 0
  for (const _ of by.segment(input)) count += 1
  return count
}

/** What a person sees as one letter: an emoji of several parts, or a consonant with its matra. */
export function splitLetters(input: string): string[] {
  const by = SIMPLE.test(input) ? null : segmenter('grapheme')
  return by ? Array.from(by.segment(input), (piece) => piece.segment) : [...input]
}

/** A family or a flag is one. Digits, © and ™ are not emoji until something makes them so. */
function countEmoji(input: string): number {
  if (SIMPLE.test(input)) return 0
  const by = segmenter('grapheme')
  const isEmoji = /\p{Emoji_Presentation}|\p{Emoji}\uFE0F/u
  let count = 0
  for (const part of by ? Array.from(by.segment(input), (piece) => piece.segment) : input)
    if (isEmoji.test(part)) count += 1
  return count
}

/** Scripts that put no space between words. */
const UNSPACED =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u
const HAS_LETTER = /[\p{L}\p{N}]/u

/**
 * Words as a word processor counts them: what stands between spaces, so
 * "well-known", "don’t" and a web address are one each. A lone dash is none.
 */
export function wordsIn(input: string): string[] {
  const out: string[] = []
  for (const piece of input.match(/\S+/g) ?? []) {
    if (!HAS_LETTER.test(piece)) continue
    const by = UNSPACED.test(piece) ? segmenter('word') : null
    if (!by) out.push(piece)
    else for (const part of by.segment(piece)) if (part.isWordLike) out.push(part.segment)
  }
  return out
}

export function countText(input: string): Counts {
  const text = input.replace(/\r\n?/g, '\n')
  const solid = text.replace(/\s/g, '')
  return {
    graphemes: countGraphemes(text),
    graphemesNoSpaces: countGraphemes(solid),
    characters: text.length,
    charactersNoSpaces: solid.length,
    words: wordsIn(text).length,
    sentences: splitSentences(text).filter((sentence) => HAS_LETTER.test(sentence)).length,
    paragraphs: text.split(/\n\s*\n/).filter((part) => part.trim()).length,
    lines: text ? text.split('\n').length : 0,
    bytes: new TextEncoder().encode(text).length,
    urls: text.match(URL_PATTERN)?.length ?? 0,
    emoji: countEmoji(text),
  }
}
