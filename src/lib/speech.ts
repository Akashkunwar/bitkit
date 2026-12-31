/**
 * Helpers for the Text to speech tool, kept out of the component so they
 * can be tested without a speech engine.
 */

/** A part of a text to say in one go. `start` and `end` are places in the text it came from. */
export type SpeechPiece = {
  /** As long as `end - start`, so a place in it is a place in the text. */
  text: string
  start: number
  end: number
  /** The last of its paragraph, so a longer breath belongs after it. */
  pause: boolean
}

/** After a full stop and any closing quote. Hindi, Chinese and Japanese stops need no space after them. */
const SENTENCE_END = /(?:[.!?…]+["'”’»)\]]*(?=\s|$)|[।॥。！？｡]+["'”’»)\]」』]*)/gu
/** Where to breathe when a sentence is too long. */
const COMMA = /(?:[,;:]+(?=\s|$)|[，、；：،؛])/gu
const SPACE = /\s+/gu

/** The end of the last match that starts before `limit`, or 0. */
function lastEnd(pattern: RegExp, text: string, limit: number): number {
  let best = 0
  for (const match of text.matchAll(pattern)) {
    const end = match.index + match[0].length
    if (end > limit) break
    best = end
  }
  return best
}

/** Not between the two halves of an emoji, or a letter and its vowel sign. */
function letterEdge(text: string, at: number): number {
  let cut = at
  const joined = (i: number) =>
    /^(?:[\u{dc00}-\u{dfff}]|\p{M}|\u200d|\ufe0f)/u.test(text.slice(i, i + 1)) ||
    /(?:\u200d|\u094d)$/u.test(text.slice(0, i))
  while (cut > 1 && at - cut < 16 && joined(cut)) cut -= 1
  return joined(cut) ? at : cut
}

/**
 * Cuts a text into pieces of at most `max` letters that together hold all of it. Speech runs in pieces because some
 * engines stop after about 15 seconds on one. A cut falls at the end of a sentence, or else at a comma, a space, or
 * anywhere at all in writing that has none of these.
 */
export function speechPieces(text: string, max = 220): SpeechPiece[] {
  const pieces: SpeechPiece[] = []
  for (const block of text.matchAll(/\S(?:(?!\n[^\S\n]*\n)[\s\S])*/g)) {
    let at = block.index
    const end = at + block[0].length
    while (at < end) {
      const skipped = text.slice(at, end).search(/\S/)
      if (skipped < 0) break
      at += skipped
      let cut = end - at
      if (cut > max) {
        // One letter more, so that a stop at the very end of the piece is seen to be followed by a space.
        const sample = text.slice(at, at + max + 1)
        cut =
          lastEnd(SENTENCE_END, sample, max) ||
          lastEnd(COMMA, sample, max) ||
          lastEnd(SPACE, sample, max + 1) ||
          letterEdge(sample, max)
      }
      const raw = text.slice(at, at + cut)
      const kept = raw.trimEnd().length
      pieces.push({ text: raw.slice(0, kept).replace(/\s/g, ' '), start: at, end: at + kept, pause: false })
      at += cut
    }
    if (pieces.length) pieces[pieces.length - 1].pause = true
  }
  return pieces
}

/** The same pieces as plain text. */
export function chunkText(text: string, max = 220): string[] {
  return speechPieces(text, max).map((piece) => piece.text.replace(/\s+/g, ' '))
}

type VoiceLike = { default: boolean; localService: boolean }

/** The word that contains `index`, for follow-along highlighting while audio plays. */
export function wordAt(text: string, index: number): { start: number; end: number } {
  if (!text) return { start: 0, end: 0 }
  let cursor = Math.max(0, Math.min(index, text.length - 1))
  if (/\s/.test(text[cursor])) {
    const next = text.slice(cursor).search(/\S/)
    if (next >= 0) cursor += next
    else {
      const prev = text.slice(0, cursor).search(/\S(?=\s*$)/)
      cursor = prev < 0 ? 0 : prev
    }
  }
  let start = cursor
  while (start > 0 && !/\s/.test(text[start - 1])) start--
  let end = cursor
  while (end < text.length && !/\s/.test(text[end])) end++
  return { start, end }
}

/**
 * The voice to use when none is chosen. On-device voices come first: the
 * "online" ones send the text to the browser vendor. When a language has no
 * other, one of those is suggested, and `needsYes` stops it from being used
 * before the visitor has agreed.
 */
export function pickVoice<T extends VoiceLike>(voices: T[]): T | undefined {
  return (
    voices.find((v) => v.default && v.localService) ??
    voices.find((v) => v.localService) ??
    voices.find((v) => v.default) ??
    voices[0]
  )
}

/** True when speaking would send the text to the company behind the voice and nobody has agreed to that yet. */
export function needsYes(voice: { localService: boolean } | undefined, agreed: boolean): boolean {
  return !!voice && !voice.localService && !agreed
}

const SCRIPTS: [string, RegExp][] = [
  ['hi', /\p{Script=Devanagari}/gu],
  ['ja', /[\p{Script=Hiragana}\p{Script=Katakana}]/gu],
  ['zh', /\p{Script=Han}/gu],
  ['ko', /\p{Script=Hangul}/gu],
  ['ar', /\p{Script=Arabic}/gu],
  ['bn', /\p{Script=Bengali}/gu],
  ['ta', /\p{Script=Tamil}/gu],
  ['te', /\p{Script=Telugu}/gu],
  ['gu', /\p{Script=Gujarati}/gu],
  ['kn', /\p{Script=Kannada}/gu],
  ['ml', /\p{Script=Malayalam}/gu],
  ['pa', /\p{Script=Gurmukhi}/gu],
  ['ru', /\p{Script=Cyrillic}/gu],
  ['el', /\p{Script=Greek}/gu],
  ['he', /\p{Script=Hebrew}/gu],
  ['th', /\p{Script=Thai}/gu],
  ['latin', /\p{Script=Latin}/gu],
]

/** The writing most of a text is in, as a language that uses it, or "latin". Null when there are no letters. */
export function writtenIn(text: string): string | null {
  const sample = text.slice(0, 20_000)
  let best: string | null = null
  let most = 0
  for (const [name, pattern] of SCRIPTS) {
    const count = sample.match(pattern)?.length ?? 0
    // Japanese mixes in Chinese characters, so a fair share of kana decides.
    const weight = name === 'ja' ? count * 3 : count
    if (weight > most) {
      most = weight
      best = name
    }
  }
  return best
}

/** Languages that share each writing, by the first part of a voice's language code. */
const WRITERS: Record<string, string> = {
  hi: 'hi mr ne sa kok mai brx doi',
  ar: 'ar fa ur ps sd ug ckb',
  ru: 'ru uk bg sr be mk kk ky mn tg tt',
  he: 'he iw yi',
  bn: 'bn as',
  zh: 'zh yue ja cmn wuu',
}

/** Whether a voice of this language can read that writing. `script` comes from `writtenIn`. */
export function readsScript(lang: string, script: string | null): boolean {
  if (!script) return true
  const base = lang.toLowerCase().split(/[-_]/)[0]
  const own = (name: string) => (WRITERS[name] ?? name).split(' ').includes(base)
  return script === 'latin' ? !SCRIPTS.some(([name]) => name !== 'latin' && own(name)) || base === 'sr' : own(script)
}
