import { ANSWERS, EXTRA } from './guessWords'
import { mulberry32 } from './random'

/** Words a puzzle can be built on. Every one is also a valid guess. */
export const GUESS_WORDS = ANSWERS
export const GUESS_ROWS = 6

let valid: Set<string> | null = null

export function isGuessWord(word: string) {
  valid ??= new Set([...ANSWERS, ...EXTRA])
  return valid.has(word.toUpperCase())
}

export type Mark = 'g' | 'y' | 'b'
export type Guess = { word: string; guesses: string[]; status: '' | 'win' | 'lose'; note: string }

export function guessFor(word: string): Guess {
  return { word: word.toUpperCase(), guesses: [], status: '', note: '' }
}

export function freshGuess(rand: () => number): Guess {
  return guessFor(GUESS_WORDS[Math.floor(rand() * GUESS_WORDS.length)])
}

export { dayNumber } from './daily'

let dailyOrder: string[] | null = null

/** Everyone gets the same word on the same day, in a fixed shuffled order. */
export function dailyWord(day: number) {
  if (!dailyOrder) {
    const rand = mulberry32(20260101)
    dailyOrder = GUESS_WORDS.slice()
    for (let i = dailyOrder.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rand() * (i + 1))
      ;[dailyOrder[i], dailyOrder[j]] = [dailyOrder[j], dailyOrder[i]]
    }
  }
  const n = dailyOrder.length
  return dailyOrder[((day % n) + n) % n]
}

/**
 * Greens first, then yellows from the letters left over, so a repeated letter
 * is only marked as often as it appears in the answer.
 */
export function markGuess(guess: string, target: string): Mark[] {
  const out: Mark[] = Array(5).fill('b')
  const left = target.split('')
  for (let i = 0; i < 5; i += 1) {
    if (guess[i] === target[i]) {
      out[i] = 'g'
      left[i] = ''
    }
  }
  for (let i = 0; i < 5; i += 1) {
    if (out[i] === 'g') continue
    const at = left.indexOf(guess[i])
    if (at >= 0) {
      out[i] = 'y'
      left[at] = ''
    }
  }
  return out
}

/** The best mark each letter has earned so far, for the keyboard. */
export function letterStates(guesses: string[], target: string): Record<string, Mark> {
  const rank: Record<Mark, number> = { b: 0, y: 1, g: 2 }
  const out: Record<string, Mark> = {}
  for (const guess of guesses) {
    markGuess(guess, target).forEach((mark, index) => {
      const letter = guess[index]
      if (!out[letter] || rank[mark] > rank[out[letter]]) out[letter] = mark
    })
  }
  return out
}

export function submitGuess(state: Guess, raw: string): Guess {
  if (state.status) return state
  const word = raw.toUpperCase()
  if (word.length !== 5) return { ...state, note: 'Not enough letters' }
  if (!isGuessWord(word)) return { ...state, note: 'Not in the word list' }
  if (state.guesses.includes(word)) return { ...state, note: 'Already tried' }
  const guesses = state.guesses.concat(word)
  const status = word === state.word ? 'win' : guesses.length >= GUESS_ROWS ? 'lose' : ''
  return { ...state, guesses, status, note: '' }
}
