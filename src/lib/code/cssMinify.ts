/**
 * Removes spaces and comments from CSS without changing what it means.
 *
 * It works on the tokens of the CSS syntax standard, so quoted text, url() and
 * escapes are never touched, and a space is dropped only where the standard
 * says it has no meaning. "a :hover" and "calc(1px + 2px)" need theirs.
 */
import { tokenize, TokenType, type CSSToken } from '@csstools/css-tokenizer'
import { CodeError, lineAt } from './types'

type Place = 'selector' | 'declaration' | 'custom' | 'condition' | 'prelude'

const CLOSER = new Map<TokenType, TokenType>([
  [TokenType.OpenParen, TokenType.CloseParen],
  [TokenType.Function, TokenType.CloseParen],
  [TokenType.OpenSquare, TokenType.CloseSquare],
  [TokenType.OpenCurly, TokenType.CloseCurly],
])
const CLOSERS = new Set<TokenType>([TokenType.CloseParen, TokenType.CloseSquare, TokenType.CloseCurly])

const isSpace = (token: CSSToken) => token[0] === TokenType.Whitespace
const isComment = (token: CSSToken) => token[0] === TokenType.Comment
const isKept = (token: CSSToken) => isComment(token) && token[1].startsWith('/*!')
const isDelim = (token: CSSToken, chars: string) => token[0] === TokenType.Delim && chars.includes(token[1])

function read(source: string): CSSToken[] {
  const tokens = tokenize(
    { css: source },
    {
      onParseError: (error) => {
        const what = error.message.match(/string|comment|url/i)?.[0].toLowerCase()
        const detail =
          what === 'string' ? 'A quote is never closed' : what === 'comment' ? 'A comment is never closed' : ''
        throw new CodeError({
          reason: 'syntax',
          ...lineAt(source, error.sourceStart),
          detail: detail || (what === 'url' ? 'A url() is never closed' : 'Unexpected character'),
        })
      },
    },
  )
  return tokens.filter((token) => token[0] !== TokenType.EOF)
}

/** The first sign that this is Sass or Less, or -1. In plain CSS "//" does not start a comment. */
export function sassAt(source: string): number {
  // A quote inside a "//" comment would read as an open string, so errors are ignored here.
  const tokens = tokenize({ css: source })
  for (let i = 0; i < tokens.length - 1; i += 1) {
    const [type, text, start, end] = tokens[i]
    const next = tokens[i + 1]
    if (type === TokenType.AtKeyword && /^@(?:include|mixin|extend|use|forward|if|each|for|while)$/.test(text))
      return start
    if (type !== TokenType.Delim || next[2] !== end + 1) continue
    if (text === '/' && next[1] === '/') return start
    if (text === '$' && next[0] === TokenType.Ident) return start
    if (text === '#' && next[0] === TokenType.OpenCurly) return start
  }
  return -1
}

function pairUp(tokens: CSSToken[], source: string): Map<number, number> {
  const pairs = new Map<number, number>()
  const open: number[] = []
  const fail = (index: number, detail: string): never => {
    throw new CodeError({ reason: 'syntax', ...lineAt(source, tokens[index][2]), detail })
  }
  tokens.forEach((token, index) => {
    if (CLOSER.has(token[0])) open.push(index)
    else if (CLOSERS.has(token[0])) {
      const from = open.pop()
      if (from === undefined) return fail(index, `Nothing opens this ${token[1]}`)
      if (CLOSER.get(tokens[from][0]) !== token[0]) return fail(from, `${tokens[from][1]} is never closed`)
      pairs.set(from, index)
    }
  })
  const left = open.pop()
  if (left !== undefined) fail(left, `${tokens[left][1]} is never closed`)
  return pairs
}

/** Whether two tokens written side by side still read as the same two tokens. */
function canTouch(a: CSSToken, b: CSSToken): boolean {
  const joined = tokenize({ css: a[1] + b[1] })
  return joined[0][0] === a[0] && joined[0][1] === a[1] && joined[1]?.[0] === b[0]
}

function spaceMatters(prev: CSSToken, next: CSSToken, place: Place, inside: TokenType | undefined, colons: number) {
  if (prev[0] === TokenType.Comma || next[0] === TokenType.Comma) return false
  if (prev[0] !== TokenType.OpenCurly && CLOSER.has(prev[0])) return false
  if (next[0] === TokenType.CloseParen || next[0] === TokenType.CloseSquare) return false
  if (place === 'selector') return inside !== undefined || !(isDelim(prev, '>+~') || isDelim(next, '>+~'))
  if (place === 'declaration') {
    if (inside !== undefined) return true
    if (next[0] === TokenType.Colon && colons === 0) return false
    if (prev[0] === TokenType.Colon && colons === 1) return false
    return !isDelim(next, '!')
  }
  // "(min-width : 1px)". Inside a function such as selector(a :hover) the space counts.
  if (place === 'condition' && inside === TokenType.OpenParen)
    return !(prev[0] === TokenType.Colon || next[0] === TokenType.Colon)
  return true
}

function write(tokens: CSSToken[], place: Place): string {
  let out = ''
  let prev: CSSToken | undefined
  let gap = false
  let cut = false
  let colons = 0
  const inside: TokenType[] = []
  for (const token of tokens) {
    if (isSpace(token)) gap = true
    else if (isComment(token) && !isKept(token)) cut = true
    else {
      if (CLOSERS.has(token[0])) inside.pop()
      if (prev) {
        if (gap && (spaceMatters(prev, token, place, inside.at(-1), colons) || !canTouch(prev, token))) out += ' '
        else if (!gap && cut && !canTouch(prev, token)) out += '/**/'
      }
      out += token[1]
      if (CLOSER.has(token[0])) inside.push(token[0])
      if (token[0] === TokenType.Colon && !inside.length) colons += 1
      prev = token
      gap = false
      cut = false
    }
  }
  return out
}

/** "--name : value". Browsers keep the value's tokens as they are, so only runs of spaces are joined. */
function writeCustom(tokens: CSSToken[]): string {
  const colon = tokens.findIndex((token) => token[0] === TokenType.Colon)
  const value = write(tokens.slice(colon + 1), 'prelude')
  // "--name: ;" is a trick that older browsers only accept with the space.
  return `${tokens[0][1]}:${value || ' '}`
}

function isCustomProperty(tokens: CSSToken[], from: number, to: number): boolean {
  if (tokens[from][0] !== TokenType.Ident || !tokens[from][1].startsWith('--')) return false
  let i = from + 1
  while (i < to && (isSpace(tokens[i]) || isComment(tokens[i]))) i += 1
  return i < to && tokens[i][0] === TokenType.Colon
}

function writeBlock(tokens: CSSToken[], pairs: Map<number, number>, from: number, to: number, nested: boolean): string {
  let out = ''
  let semicolon = false
  const add = (text: string) => {
    out += (semicolon ? ';' : '') + text
    semicolon = false
  }
  let i = from
  while (i < to) {
    const token = tokens[i]
    if (isSpace(token) || (isComment(token) && !isKept(token)) || (nested && token[0] === TokenType.Semicolon)) {
      i += 1
      continue
    }
    if (isKept(token) || token[0] === TokenType.CDO || token[0] === TokenType.CDC) {
      add(token[1])
      i += 1
      continue
    }
    const at = token[0] === TokenType.AtKeyword
    const custom = isCustomProperty(tokens, i, to)
    let end = i
    while (end < to) {
      const type = tokens[end][0]
      if (type === TokenType.OpenCurly && !custom) break
      // Outside every block a stray ";" belongs to the next selector and spoils it, so it has to stay.
      if (type === TokenType.Semicolon && (at || nested)) break
      end = (pairs.get(end) ?? end) + 1
    }
    const part = tokens.slice(i, end)
    const place: Place = at
      ? /^@(?:media|supports|container|custom-media)$/i.test(token[1])
        ? 'condition'
        : 'prelude'
      : 'selector'
    if (end < to && tokens[end][0] === TokenType.OpenCurly) {
      const close = pairs.get(end) ?? to
      add(`${write(part, place)}{${writeBlock(tokens, pairs, end + 1, close, true)}}`)
      i = close + 1
      continue
    }
    if (custom) add(writeCustom(part))
    else if (at) add(`${write(part, place)};`)
    else add(write(part, nested ? 'declaration' : 'selector'))
    semicolon = !at
    i = end + 1
  }
  return out
}

const meaning = (tokens: CSSToken[]) =>
  tokens
    .filter((token) => !isSpace(token) && !isComment(token) && token[0] !== TokenType.Semicolon)
    .map((token) => token[1])
    .join('\n')

export function minifyCss(source: string): string {
  const sass = sassAt(source)
  if (sass >= 0) throw new CodeError({ reason: 'sass', ...lineAt(source, sass) })
  const tokens = read(source)
  const pairs = pairUp(tokens, source)
  // Without any block this is a bare list of declarations, as in a style attribute.
  const bare = !tokens.some((token) => token[0] === TokenType.OpenCurly)
  const out = writeBlock(tokens, pairs, 0, tokens.length, bare)
  if (meaning(read(out)) !== meaning(tokens)) throw new CodeError({ reason: 'unsafe' })
  return out
}
