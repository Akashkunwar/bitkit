import { splitSentences } from './sentences'
import { countText, READING_WPM, SPEAKING_WPM, wordsIn } from './textCount'

export type Sentence = {
  text: string
  words: number
  syllables: number
  /** Flesch Reading Ease for this sentence alone. */
  ease: number
  index: number
}

export type ReadabilityReport = {
  words: number
  sentences: number
  syllables: number
  characters: number
  paragraphs: number
  avgWordsPerSentence: number
  avgSyllablesPerWord: number
  ease: number
  grade: number
  readingTimeSec: number
  speakingTimeSec: number
  passiveHits: number
  adverbHits: number
  longest: Sentence[]
  /** Whether the scores mean anything: they were made for English. */
  english: boolean
}

const VOWELS = 'aeiouy'

/**
 * Syllable estimate. There is no exact algorithm without a dictionary; this is
 * the standard heuristic and is close enough for a readability score.
 */
export function countSyllables(word: string): number {
  const clean = word.toLowerCase().replace(/[^a-z]/g, '')
  if (!clean) return 0
  if (clean.length <= 3) return 1

  const working = clean
    // A trailing silent e, and -ed/-es that do not add a beat.
    .replace(/(?:[^laeiouy]es|[^laeiouy]e)$/, '')
    .replace(/^y/, '')

  let count = 0
  let prevVowel = false
  for (const ch of working) {
    const isVowel = VOWELS.includes(ch)
    if (isVowel && !prevVowel) count += 1
    prevVowel = isVowel
  }
  // Common endings that do carry their own syllable.
  if (/(?:[^aeiouy]le|[aeiouy]{3}|ism|ual)$/.test(clean)) count += 1
  return Math.max(1, count)
}

/** Flesch Reading Ease: higher is easier. 60–70 is plain English. */
export function fleschEase(words: number, sentences: number, syllables: number): number {
  if (!words || !sentences) return 0
  return 206.835 - 1.015 * (words / sentences) - 84.6 * (syllables / words)
}

/** Flesch–Kincaid grade level, in US school years. */
export function fleschKincaid(words: number, sentences: number, syllables: number): number {
  if (!words || !sentences) return 0
  return 0.39 * (words / sentences) + 11.8 * (syllables / words) - 15.59
}

export type Band = { label: string; note: string; tone: 'ok' | 'warn' | 'high' }

export function bandForEase(ease: number): Band {
  if (ease >= 70) return { label: 'Easy', note: 'Most readers will breeze through this.', tone: 'ok' }
  if (ease >= 60) return { label: 'Plain English', note: 'Around a 13–15 year old reading level.', tone: 'ok' }
  if (ease >= 50) return { label: 'Fairly hard', note: 'Fine for a technical audience.', tone: 'warn' }
  if (ease >= 30) return { label: 'Difficult', note: 'University level. Shorten some sentences.', tone: 'warn' }
  return { label: 'Very difficult', note: 'Dense. Break up the long sentences below.', tone: 'high' }
}

const PASSIVE = /\b(?:am|is|are|was|were|be|been|being)\s+\w+(?:ed|en)\b/gi
const ADVERBS = /\b\w+ly\b/gi

export function analyse(input: string): ReadabilityReport {
  const text = input.trim()
  const counts = countText(text)
  const allWords = wordsIn(text)
  const syllables = allWords.reduce((sum, w) => sum + countSyllables(w), 0)

  const sentences: Sentence[] = splitSentences(text).map((sentence, index) => {
    const words = wordsIn(sentence)
    const syl = words.reduce((sum, w) => sum + countSyllables(w), 0)
    return {
      text: sentence,
      index,
      words: words.length,
      syllables: syl,
      ease: fleschEase(words.length, 1, syl),
    }
  })

  const words = counts.words
  const count = counts.sentences
  const latin = allWords.filter((word) => /[a-z]/i.test(word)).length

  return {
    words,
    sentences: count,
    syllables,
    characters: counts.graphemes,
    paragraphs: counts.paragraphs,
    avgWordsPerSentence: count ? words / count : 0,
    avgSyllablesPerWord: words ? syllables / words : 0,
    ease: fleschEase(words, count, syllables),
    grade: fleschKincaid(words, count, syllables),
    readingTimeSec: (words / READING_WPM) * 60,
    speakingTimeSec: (words / SPEAKING_WPM) * 60,
    passiveHits: (text.match(PASSIVE) ?? []).length,
    adverbHits: (text.match(ADVERBS) ?? []).length,
    // The sentences actually dragging the score down.
    longest: [...sentences].sort((a, b) => b.words - a.words).slice(0, 5),
    english: latin > words / 2,
  }
}

export function formatDuration(seconds: number, language: 'en' | 'hi' = 'en'): string {
  const [sec, min] = language === 'hi' ? ['सेकंड', 'मिनट'] : ['sec', 'min']
  const whole = Math.max(1, Math.round(seconds))
  if (whole < 60) return `${whole} ${sec}`
  const rest = whole % 60
  return `${Math.floor(whole / 60)} ${min}${rest ? ` ${rest} ${sec}` : ''}`
}
