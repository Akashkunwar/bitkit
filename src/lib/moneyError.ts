import type { Language } from './i18n'

/** A sum that cannot be done with what was typed, in words for the visitor. */
export class MoneyError extends Error {
  readonly hi: string
  constructor(message: string, hi: string) {
    super(message)
    this.hi = hi
  }
}

export type Attempt<T> = { value: T; problem: null } | { value: null; problem: MoneyError }

/** Runs a sum and hands back its refusal, so it can be shown in the language in use. */
export function attempt<T>(run: () => T): Attempt<T> {
  try {
    return { value: run(), problem: null }
  } catch (err) {
    if (err instanceof MoneyError) return { value: null, problem: err }
    throw err
  }
}

export const problemText = (problem: MoneyError, language: Language): string =>
  language === 'hi' ? problem.hi : problem.message
