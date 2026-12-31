/**
 * JSON without number damage. `JSON.parse` turns 12345678901234567890 into
 * 12345678901234567000, 1e400 into Infinity (printed as null) and 1.0 into 1.
 * Reformatting here works on the source text, and `parseExactJson` keeps the
 * written digits of any number JavaScript would print differently.
 */

const NUMBER = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/

/** A number whose written form a JavaScript number cannot hold. */
export class ExactNumber {
  readonly source: string
  constructor(source: string) {
    this.source = source
  }
  toString(): string {
    return this.source
  }
  valueOf(): number {
    return Number(this.source)
  }
  /** Code that has not switched to `stringifyExact` gets the nearest number, not an object. */
  toJSON(): number {
    return Number(this.source)
  }
}

export type NumberValue = number | bigint | ExactNumber

/** True for a string spelled the way JSON spells a number. */
export function isJsonNumber(source: string): boolean {
  return NUMBER.test(source)
}

/** JSON number text to a plain number when it prints back the same, otherwise to an ExactNumber. */
export function toExactNumber(source: string): number | ExactNumber {
  const value = Number(source)
  return String(value) === source ? value : new ExactNumber(source)
}

export function isNumberValue(value: unknown): value is NumberValue {
  return typeof value === 'number' || typeof value === 'bigint' || value instanceof ExactNumber
}

/** A JSON object: not null, not an array, not an exact number. */
export function isJsonObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) && !(value instanceof ExactNumber)
}

/** Assigns an own property even for `__proto__`, as JSON.parse does. */
function setOwn(target: Record<string, unknown>, key: string, value: unknown): void {
  if (key === '__proto__') {
    Object.defineProperty(target, key, { value, enumerable: true, configurable: true, writable: true })
  } else target[key] = value
}

/* ---------------------------------------------------------------- comparing */

type Decimal = { negative: boolean; digits: string; exponent: bigint }

/** Reads a number as 0.digits × 10^exponent with no spare zeros, so equal values look equal. */
function toDecimal(value: NumberValue): Decimal | null {
  const match = /^(-?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/.exec(String(value))
  if (!match) return null
  const all = match[2] + (match[3] ?? '')
  const digits = all.replace(/^0+/, '')
  const exponent = BigInt(match[4] ?? 0) + BigInt(match[2].length - (all.length - digits.length))
  const trimmed = digits.replace(/0+$/, '')
  return trimmed
    ? { negative: match[1] === '-', digits: trimmed, exponent }
    : { negative: false, digits: '', exponent: 0n }
}

/** Orders two numbers by their full written value: negative, zero, or positive. NaN when one is not finite. */
export function compareNumbers(a: NumberValue, b: NumberValue): number {
  if (typeof a === 'number' && typeof b === 'number') return a === b ? 0 : a - b
  const left = toDecimal(a)
  const right = toDecimal(b)
  if (!left || !right) return Number(a) - Number(b)
  const signOf = (d: Decimal) => (d.digits ? (d.negative ? -1 : 1) : 0)
  const sign = signOf(left)
  if (sign !== signOf(right)) return sign - signOf(right)
  if (left.exponent !== right.exponent) return left.exponent > right.exponent ? sign : -sign
  if (left.digits === right.digits) return 0
  return left.digits > right.digits ? sign : -sign
}

/** True when the written value has no fraction, so 1.0 and 1e400 count and 9007199254740993.5 does not. */
export function isWholeNumber(value: NumberValue): boolean {
  if (typeof value === 'number') return Number.isInteger(value)
  const decimal = toDecimal(value)
  return decimal !== null && BigInt(decimal.digits.length) <= decimal.exponent
}

/* ---------------------------------------------------------------- scanning */

const QUOTE = 0x22
const BACKSLASH = 0x5c

function isSpace(code: number): boolean {
  return code === 0x20 || code === 0x0a || code === 0x0d || code === 0x09
}

function isPunctuation(code: number): boolean {
  // { } [ ] : ,
  return code === 0x7b || code === 0x7d || code === 0x5b || code === 0x5d || code === 0x3a || code === 0x2c
}

function tokenEnd(text: string, start: number): number {
  const first = text.charCodeAt(start)
  if (first === QUOTE) {
    let end = text.indexOf('"', start + 1)
    while (end !== -1) {
      let before = end - 1
      while (text.charCodeAt(before) === BACKSLASH) before -= 1
      if ((end - before) % 2 === 1) return end + 1
      end = text.indexOf('"', end + 1)
    }
    return text.length
  }
  if (isPunctuation(first)) return start + 1
  let end = start + 1
  while (end < text.length) {
    const code = text.charCodeAt(end)
    if (isSpace(code) || isPunctuation(code) || code === QUOTE) break
    end += 1
  }
  return end
}

/** Calls `visit` with each token of JSON text that JSON.parse has already accepted. */
export function scanJson(text: string, visit: (token: string, start: number) => void): void {
  let i = 0
  while (i < text.length) {
    if (isSpace(text.charCodeAt(i))) {
      i += 1
      continue
    }
    const end = tokenEnd(text, i)
    visit(text.slice(i, end), i)
    i = end
  }
}

function startsNumber(token: string): boolean {
  const code = token.charCodeAt(0)
  return code === 0x2d || (code >= 0x30 && code <= 0x39)
}

function hasExactNumber(text: string): boolean {
  let found = false
  scanJson(text, (token) => {
    if (!found && startsNumber(token) && String(Number(token)) !== token) found = true
  })
  return found
}

/* ---------------------------------------------------------------- reformatting */

/**
 * Changes only the white space between tokens. Numbers, text, escapes, repeated
 * keys and key order stay as written. An empty indent puts it all on one line.
 */
export function respaceJson(text: string, indent: string): string {
  JSON.parse(text)
  const out: string[] = []
  const breaks: string[] = []
  const lineBreak = (depth: number) => (breaks[depth] ??= `\n${indent.repeat(depth)}`)
  let depth = 0
  let opened = false
  scanJson(text, (token) => {
    const closes = token === '}' || token === ']'
    if (closes) depth -= 1
    if (indent && opened !== closes) out.push(lineBreak(depth))
    opened = false
    out.push(token)
    if (token === '{' || token === '[') {
      depth += 1
      opened = true
    } else if (token === ',') {
      if (indent) out.push(lineBreak(depth))
    } else if (token === ':' && indent) out.push(' ')
  })
  return out.join('')
}

type SortFrame = { object: boolean; key: string | null; entries: { key: string; text: string }[] }

/** Sorts the keys of every object, moving the source text around rather than rebuilding the values. */
export function sortJsonKeys(text: string): string {
  JSON.parse(text)
  const { compare } = new Intl.Collator()
  const stack: SortFrame[] = []
  let result = ''
  const add = (value: string) => {
    const top = stack.at(-1)
    if (!top) {
      result = value
      return
    }
    if (!top.object) top.entries.push({ key: '', text: value })
    else if (top.key === null) top.key = value
    else {
      top.entries.push({ key: JSON.parse(top.key) as string, text: `${top.key}:${value}` })
      top.key = null
    }
  }
  scanJson(text, (token) => {
    if (token === '{' || token === '[') stack.push({ object: token === '{', key: null, entries: [] })
    else if (token === '}' || token === ']') {
      const frame = stack.pop()
      if (!frame) return
      if (frame.object) frame.entries.sort((a, b) => compare(a.key, b.key))
      const body = frame.entries.map((entry) => entry.text).join(',')
      add(frame.object ? `{${body}}` : `[${body}]`)
    } else if (token !== ',' && token !== ':') add(token)
  })
  return result
}

/* ---------------------------------------------------------------- values */

type ValueFrame = { target: Record<string, unknown> | unknown[]; key: string | null }

/** JSON.parse, except that numbers JavaScript would change come back as ExactNumber. */
export function parseExactJson(text: string): unknown {
  const plain = JSON.parse(text) as unknown
  if (!hasExactNumber(text)) return plain
  const stack: ValueFrame[] = []
  let result: unknown
  const add = (value: unknown) => {
    const top = stack.at(-1)
    if (!top) result = value
    else if (Array.isArray(top.target)) top.target.push(value)
    else {
      setOwn(top.target, top.key ?? '', value)
      top.key = null
    }
  }
  scanJson(text, (token) => {
    if (token === '{' || token === '[') {
      const target = token === '{' ? {} : []
      add(target)
      stack.push({ target, key: null })
      return
    }
    if (token === '}' || token === ']') {
      stack.pop()
      return
    }
    if (token === ',' || token === ':') return
    const top = stack.at(-1)
    if (top && !Array.isArray(top.target) && top.key === null) {
      top.key = JSON.parse(token) as string
      return
    }
    add(startsNumber(token) ? toExactNumber(token) : (JSON.parse(token) as unknown))
  })
  return result
}

/** JSON.stringify, except that exact numbers and big integers print every digit. */
export function stringifyExact(value: unknown, indent: number | string = ''): string {
  const step = typeof indent === 'number' ? ' '.repeat(indent) : indent
  const write = (node: unknown, pad: string): string | undefined => {
    if (node instanceof ExactNumber) return node.source
    if (typeof node === 'bigint') return String(node)
    if (node === null || typeof node !== 'object') return JSON.stringify(node)
    if ('toJSON' in node && typeof node.toJSON === 'function') return write((node.toJSON as () => unknown)(), pad)
    const inner = pad + step
    const wrap = (open: string, parts: string[], close: string) => {
      if (!parts.length) return open + close
      return step
        ? `${open}\n${inner}${parts.join(`,\n${inner}`)}\n${pad}${close}`
        : `${open}${parts.join(',')}${close}`
    }
    if (Array.isArray(node)) {
      return wrap(
        '[',
        node.map((item) => write(item, inner) ?? 'null'),
        ']',
      )
    }
    const parts: string[] = []
    for (const [key, child] of Object.entries(node)) {
      const text = write(child, inner)
      if (text !== undefined) parts.push(`${JSON.stringify(key)}:${step ? ' ' : ''}${text}`)
    }
    return wrap('{', parts, '}')
  }
  return write(value, '') ?? ''
}
