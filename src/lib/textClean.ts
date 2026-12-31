import { addLineNumbers, curlQuotes, fancyToPlain, removeLineNumbers, shuffleLines, straightenQuotes } from './extract'
import { stripAccents, stripFormatChars } from './glyphs'
import { transformLines } from './lines'
import { applyCase } from './textbench'

export const CLEAN_IDS = [
  ...['spaces', 'join', 'straight', 'curly', 'plain', 'accents', 'invisible'],
  ...['trim', 'blank', 'unique', 'sort', 'sort-desc', 'reverse', 'shuffle', 'number', 'unnumber'],
  ...['nfc', 'nfd', 'nfkc'],
] as const
export type CleanId = (typeof CLEAN_IDS)[number]

export type NumberOptions = { start: number; separator: string; pad: boolean; skipBlank: boolean }

/** Text copied from a PDF or an email breaks at every line. A blank line still starts a new paragraph. */
export function joinLines(input: string): string {
  return input
    .replace(/\r\n?/g, '\n')
    .split(/\n[ \t]*\n\s*/)
    .map((part) =>
      part
        // "informa-" at the end of a line and "tion" on the next are one word.
        .replace(/(\p{Ll})-\n[ \t]*(?=\p{Ll})/gu, '$1')
        .replace(/[ \t]*\n[ \t]*/g, ' ')
        .trim(),
    )
    .filter(Boolean)
    .join('\n\n')
}

export function cleanText(input: string, id: CleanId, numbers: NumberOptions): string {
  switch (id) {
    case 'spaces':
      return applyCase(input, 'squeeze')
    case 'join':
      return joinLines(input)
    case 'straight':
      return straightenQuotes(input)
    case 'curly':
      return curlQuotes(input)
    case 'plain':
      return fancyToPlain(input)
    case 'accents':
      return stripAccents(input)
    case 'invisible':
      return stripFormatChars(input)
    case 'shuffle':
      return shuffleLines(input)
    case 'number':
      return addLineNumbers(input, numbers)
    case 'unnumber':
      return removeLineNumbers(input)
    case 'nfc':
    case 'nfd':
    case 'nfkc':
      return input.normalize(id.toUpperCase())
    default:
      return transformLines(input, id)
  }
}
