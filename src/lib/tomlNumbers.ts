import { ExactNumber } from './exactJson'

/**
 * The TOML parser hands back plain JavaScript numbers, so `python = 3.10` reads
 * as 3.1 and `rate = 1.0` as the whole number 1. This finds the number literals
 * in a document so config.ts can put the written digits back.
 */

type NumberSpan = { start: number; end: number; source: string }

const DECIMAL = /^([+-]?)(\d(?:_?\d)*)(\.\d(?:_?\d)*)?([eE][+-]?\d(?:_?\d)*)?$/
const RADIX = /^0[xob][0-9a-fA-F_]+$/

/** A TOML number literal in JSON spelling, or null for anything else (dates, inf, nan). */
function toJsonSpelling(literal: string): string | null {
  if (RADIX.test(literal)) return BigInt(literal.replaceAll('_', '')).toString()
  if (!DECIMAL.test(literal)) return null
  return literal.replaceAll('_', '').replace(/^\+/, '')
}

function skipString(text: string, start: number): number {
  const quote = text[start]
  const triple = quote.repeat(3)
  const closing = text.startsWith(triple, start) ? triple : quote
  let i = start + closing.length
  while (i < text.length) {
    if (quote === '"' && text[i] === '\\') i += 2
    else if (text.startsWith(closing, i)) {
      i += closing.length
      // Up to two extra quotes may sit just inside the closing three.
      if (closing === triple) while (text[i] === quote) i += 1
      return i
    } else i += 1
  }
  return i
}

function skipToLineEnd(text: string, start: number): number {
  const end = text.indexOf('\n', start)
  return end === -1 ? text.length : end
}

/** Number literals in value position, in order. Expects a document the TOML parser has accepted. */
function findNumbers(text: string): NumberSpan[] {
  const spans: NumberSpan[] = []
  const nesting: ('array' | 'table')[] = []
  let expectKey = true
  let i = 0
  while (i < text.length) {
    const ch = text[i]
    if (ch === '#') i = skipToLineEnd(text, i)
    else if (ch === '"' || ch === "'") i = skipString(text, i)
    else if (ch === '\n') {
      if (!nesting.length) expectKey = true
      i += 1
    } else if (/\s/.test(ch)) i += 1
    else if (expectKey) {
      if (ch === '=') expectKey = false
      else if (ch === '}') {
        nesting.pop()
        expectKey = false
      }
      i += 1
    } else if (ch === '[') {
      nesting.push('array')
      i += 1
    } else if (ch === '{') {
      nesting.push('table')
      expectKey = true
      i += 1
    } else if (ch === ']' || ch === '}') {
      nesting.pop()
      i += 1
    } else if (ch === ',') {
      expectKey = nesting.at(-1) === 'table'
      i += 1
    } else {
      const start = i
      while (i < text.length && !/[,\]}#\n]/.test(text[i])) i += 1
      const literal = text.slice(start, i).trimEnd()
      const source = toJsonSpelling(literal)
      if (source !== null) spans.push({ start, end: start + literal.length, source })
    }
  }
  return spans
}

/**
 * Swaps every number JavaScript would change for a marker string, and returns a
 * function that turns a marker back into its exact number.
 */
export function markTomlNumbers(text: string): { text: string; restore: (value: string) => ExactNumber | null } {
  const spans = findNumbers(text).filter((span) => String(Number(span.source)) !== span.source)
  let prefix = 'exact-number-'
  while (text.includes(prefix)) prefix += '-'
  let marked = ''
  let from = 0
  spans.forEach((span, index) => {
    marked += `${text.slice(from, span.start)}"${prefix}${index}"`
    from = span.end
  })
  return {
    text: marked + text.slice(from),
    restore: (value) => {
      if (!value.startsWith(prefix)) return null
      const span = spans.at(Number(value.slice(prefix.length)))
      return span ? new ExactNumber(span.source) : null
    },
  }
}
