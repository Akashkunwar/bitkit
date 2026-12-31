import type { Language } from '../lib/i18n'
import type { Answer } from '../lib/searchAnswer'

/** "15% × 480 = 72", as one line. */
export function answerLine(answer: Answer): string {
  if (answer.kind === 'colour') return answer.shown
  return `${answer.asked} ${answer.rounded ? '≈' : '='} ${answer.shown}`
}

/** One of the other forms, with its name where it needs one: "22.73045 L · Gallon (UK)". */
export function answerForm(line: Answer['also'][number], language: Language): string {
  return line.note ? `${line.shown} · ${line.note[language]}` : line.shown
}
