import { isList, isShape, isText, type Test } from '../saved'

/** Unfinished word games. Everything else about them is worked out again from the letters. */

export type HangmanKeep = { word: string; category: string; guessed: string[] }

const isLetter: Test<string> = (value): value is string => typeof value === 'string' && /^[A-Z]$/.test(value)

export const isHangmanKeep =
  (words: Record<string, readonly string[]>, lives: number): Test<HangmanKeep> =>
  (value): value is HangmanKeep => {
    const shaped = isShape<HangmanKeep>({
      word: isText(60),
      category: isText(60),
      guessed: isList(isLetter, 1, 26),
    })
    if (!shaped(value)) return false
    const { word, category, guessed } = value
    return (
      Object.hasOwn(words, category) &&
      words[category].includes(word) &&
      new Set(guessed).size === guessed.length &&
      guessed.filter((letter) => !word.includes(letter)).length < lives &&
      [...word].some((char) => isLetter(char) && !guessed.includes(char))
    )
  }

export type GuessKeep = { word: string; guesses: string[] }

export const isGuessKeep =
  (isWord: (word: string) => boolean, rows: number): Test<GuessKeep> =>
  (value): value is GuessKeep => {
    const word: Test<string> = (text): text is string =>
      typeof text === 'string' && /^[A-Z]{5}$/.test(text) && isWord(text)
    return (
      isShape<GuessKeep>({ word, guesses: isList(word, 1, rows - 1) })(value) &&
      new Set(value.guesses).size === value.guesses.length &&
      !value.guesses.includes(value.word)
    )
  }
