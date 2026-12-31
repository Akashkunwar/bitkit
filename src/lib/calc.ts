import { plainDigits } from './digits'
import { showNumber } from './numberStyle'

/**
 * A small, safe expression evaluator for the calculator — no `eval`, no
 * `Function`. Tokenise, parse by precedence into a tree, then evaluate.
 *
 * Grammar, lowest precedence first:
 *   expr     := term (('+' | '-') term)*
 *   term     := unary (('*' | '/' | 'mod' | 'of' | 'off' | implicit) unary)*
 *   unary    := ('+' | '-') unary | power
 *   power    := postfix ('^' unary)?           right-associative; -2^2 = -4
 *   postfix  := primary ('!' | '%')*
 *   primary  := number | name | name '(' args ')' | '(' expr ')' | '|' expr '|'
 *
 * Implicit multiplication covers 2π, 3(4+1), (1+2)(3+4), and 2sin(30).
 * Percent follows everyday calculators: 50% is 0.5, but in `a + b%` and
 * `a - b%` the percentage is of `a`, so 200 + 10% = 220. "10% of 200" and
 * "10% off 200" are read as they are said.
 */

export type AngleMode = 'deg' | 'rad'

export class CalcError extends Error {
  constructor(
    message: string,
    /** The same words in Hindi. */
    readonly hi = message,
  ) {
    super(message)
    this.name = 'CalcError'
  }
}

/** The message in the visitor's language. */
export function calcMessage(error: unknown, language: string): string {
  if (error instanceof CalcError) return language === 'hi' ? error.hi : error.message
  return language === 'hi' ? 'इसका हिसाब नहीं लग सका।' : 'That did not compute.'
}

const unexpected = (what: string) => new CalcError(`Unexpected “${what}”.`, `“${what}” यहाँ समझ नहीं आया।`)

export type Token =
  /** `text` keeps the digits as typed, for exact sums. */
  | { type: 'num'; value: number; text: string }
  | { type: 'name'; value: string }
  | { type: 'op'; value: string }
  | { type: 'lparen' }
  | { type: 'rparen' }
  | { type: 'comma' }

export type Node =
  | { kind: 'num'; value: number; text: string }
  | { kind: 'name'; name: string }
  | { kind: 'call'; name: string; args: Node[] }
  | { kind: 'unary'; op: '-' | '+'; arg: Node }
  | { kind: 'binary'; op: string; left: Node; right: Node }
  | { kind: 'postfix'; op: '!' | '%'; arg: Node }

const SYMBOLS: Record<string, string> = {
  '×': '*',
  '·': '*',
  '÷': '/',
  '−': '-',
  '–': '-',
  // Padded so a symbol never fuses with its neighbour: √16 is not "sqrt16".
  '√': ' sqrt ',
  π: ' pi ',
  τ: ' tau ',
  φ: ' phi ',
  '²': '^2',
  '³': '^3',
  // The e key. A letter of its own, because a typed 2e+3 is 2000.
  ℯ: ' e ',
}

/** Digits grouped by thousands or lakhs: 1,234.5 and 12,34,567. In 0,125 the comma is a decimal one. */
const GROUPED = /^[1-9]\d{0,2}(?:,\d{2,3})*,\d{3}(?![\d,])(?:\.\d*)?/

/** Other names for the same thing. */
const ALSO: Record<string, string> = { arcsin: 'asin', arccos: 'acos', arctan: 'atan', cosec: 'csc', log10: 'log' }

/** Names a digit may follow directly: ans3 is ans × 3, and 10%of200 needs no spaces. */
const BEFORE_DIGIT = /^(ans|e|pi|tau|phi|of|off|mod)(\d+)$/

export function tokenize(input: string): Token[] {
  const source = plainDigits(input)
    .replace(/[×·÷−–√πτφ²³ℯ]/g, (ch) => SYMBOLS[ch] ?? ch)
    .replace(/का|की|के/g, ' of ')
  const tokens: Token[] = []
  // In max(1,200) the comma separates two values; anywhere else it groups digits.
  const calls: boolean[] = []
  let i = 0
  const number = (text: string) => tokens.push({ type: 'num', value: Number(text), text })
  while (i < source.length) {
    const ch = source[i]
    if (/\s/.test(ch)) {
      i += 1
      continue
    }
    if (/[0-9.]/.test(ch)) {
      const grouped = calls.at(-1) ? null : GROUPED.exec(source.slice(i))
      if (grouped) {
        number(grouped[0].replace(/,/g, ''))
        i += grouped[0].length
        continue
      }
      const match = /^(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/i.exec(source.slice(i))
      if (!match) throw unexpected(ch)
      number(match[0])
      i += match[0].length
      continue
    }
    if (/[a-z_]/i.test(ch)) {
      const match = /^[a-z_][a-z0-9_]*/i.exec(source.slice(i))!
      const name = match[0].toLowerCase()
      const split = BEFORE_DIGIT.exec(name)
      tokens.push({ type: 'name', value: split ? split[1] : Object.hasOwn(ALSO, name) ? ALSO[name] : name })
      if (split) number(split[2])
      i += match[0].length
      continue
    }
    if (ch === '*' && source[i + 1] === '*') {
      tokens.push({ type: 'op', value: '^' })
      i += 2
      continue
    }
    if ('+-*/^!%|'.includes(ch)) {
      tokens.push({ type: 'op', value: ch })
      i += 1
      continue
    }
    if (ch === '(' || ch === '[') {
      const before = tokens.at(-1)
      calls.push(before?.type === 'name' && FUNCTIONS.has(before.value))
      tokens.push({ type: 'lparen' })
      i += 1
      continue
    }
    if (ch === ')' || ch === ']') {
      calls.pop()
      tokens.push({ type: 'rparen' })
      i += 1
      continue
    }
    if (ch === ',') {
      tokens.push({ type: 'comma' })
      i += 1
      continue
    }
    throw unexpected(String.fromCodePoint(source.codePointAt(i)!))
  }
  return tokens
}

export const FUNCTIONS: ReadonlySet<string> = new Set([
  'sin',
  'cos',
  'tan',
  'asin',
  'acos',
  'atan',
  'sec',
  'csc',
  'cot',
  'sinh',
  'cosh',
  'tanh',
  'sqrt',
  'cbrt',
  'root',
  'abs',
  'ln',
  'log',
  'log2',
  'exp',
  'floor',
  'ceil',
  'round',
  'sign',
  'min',
  'max',
  'pow',
  'hypot',
  'ncr',
  'npr',
  'gcd',
  'lcm',
  'fact',
])

export const CONSTANTS: Record<string, number> = {
  pi: Math.PI,
  e: Math.E,
  tau: Math.PI * 2,
  phi: (1 + Math.sqrt(5)) / 2,
}

const UNMATCHED = () => new CalcError('Unmatched “)”.', 'एक “)” ज़्यादा है।')

/** Words that join two values. They are never names of anything. */
export const JOINING: ReadonlySet<string> = new Set(['mod', 'of', 'off'])

/** Written without brackets, these take all of "2x": sin 2π is sin(2π). */
const TAKES_PRODUCT = new Set([
  'sec',
  'csc',
  'cot',
  'sin',
  'cos',
  'tan',
  'asin',
  'acos',
  'atan',
  'sinh',
  'cosh',
  'tanh',
  'ln',
  'log',
])

const INVERSE: Record<string, string> = { sin: 'asin', cos: 'acos', tan: 'atan' }

export class Parser {
  private pos = 0
  /** Open | signs. The next one closes; it does not start a value. */
  private bars = 0
  constructor(
    private readonly tokens: Token[],
    /** Functions the visitor wrote, such as f in the graphing calculator. */
    private readonly own: ReadonlySet<string> = new Set(),
  ) {}

  parse(): Node {
    if (!this.tokens.length) throw new CalcError('Type an expression.', 'कोई हिसाब लिखें।')
    const node = this.expr()
    if (this.pos < this.tokens.length) {
      const token = this.tokens[this.pos]
      if (token.type === 'rparen') throw UNMATCHED()
      if (token.type === 'comma')
        throw new CalcError(
          'Unexpected comma. Write decimals with a point, like 1.5.',
          'यहाँ अल्पविराम नहीं आ सकता। दशमलव बिंदु से लिखें, जैसे 1.5।',
        )
      throw new CalcError('Unexpected input after the expression.', 'हिसाब के बाद कुछ ऐसा लिखा है जो समझ नहीं आया।')
    }
    return node
  }

  private peek(): Token | undefined {
    return this.tokens[this.pos]
  }

  private isOp(value: string): boolean {
    const token = this.peek()
    return token?.type === 'op' && token.value === value
  }

  private expr(): Node {
    let left = this.term()
    while (this.isOp('+') || this.isOp('-')) {
      const op = (this.tokens[this.pos++] as { value: string }).value
      left = { kind: 'binary', op, left, right: this.term() }
    }
    return left
  }

  /** Whether the next token can start an operand, for implicit multiplication. */
  private startsOperand(): boolean {
    const token = this.peek()
    if (!token) return false
    if (token.type === 'name') return !JOINING.has(token.value)
    return token.type === 'num' || token.type === 'lparen' || (this.isOp('|') && !this.bars)
  }

  private isName(value: string): boolean {
    const token = this.peek()
    return token?.type === 'name' && token.value === value
  }

  private term(): Node {
    let left = this.unary()
    for (;;) {
      if (this.isOp('*') || this.isOp('/')) {
        const op = (this.tokens[this.pos++] as { value: string }).value
        left = { kind: 'binary', op, left, right: this.unary() }
      } else if (this.isName('mod')) {
        this.pos += 1
        left = { kind: 'binary', op: 'mod', left, right: this.unary() }
      } else if (this.isName('of')) {
        this.pos += 1
        left = { kind: 'binary', op: '*', left, right: this.unary() }
      } else if (this.isName('off')) {
        this.pos += 1
        if (left.kind !== 'postfix' || left.op !== '%')
          throw new CalcError(
            'Write “off” after a percent, like 10% off 200.',
            '“off” प्रतिशत के बाद लिखें, जैसे 10% off 200।',
          )
        left = { kind: 'binary', op: '-', left: this.unary(), right: left }
      } else if (this.startsOperand()) {
        // "1 000 000" and "1.2.3" are slips. As products they would give a wrong answer without a word.
        if (this.peek()?.type === 'num' && this.tokens[this.pos - 1]?.type === 'num')
          throw new CalcError(
            'Two numbers stand side by side. Put a sign between them, or join them into one.',
            'दो संख्याएँ साथ-साथ लिखी हैं। उनके बीच चिह्न लगाएँ, या उन्हें जोड़कर एक लिखें।',
          )
        left = { kind: 'binary', op: '*', left, right: this.power() }
      } else {
        return left
      }
    }
  }

  private unary(): Node {
    if (this.isOp('-') || this.isOp('+')) {
      const op = (this.tokens[this.pos++] as { value: string }).value as '-' | '+'
      return { kind: 'unary', op, arg: this.unary() }
    }
    return this.power()
  }

  private power(): Node {
    const base = this.postfix()
    if (this.isOp('^')) {
      this.pos += 1
      return { kind: 'binary', op: '^', left: base, right: this.unary() }
    }
    return base
  }

  private postfix(): Node {
    let node = this.primary()
    while (this.isOp('!') || this.isOp('%')) {
      const op = (this.tokens[this.pos++] as { value: string }).value as '!' | '%'
      node = { kind: 'postfix', op, arg: node }
    }
    return node
  }

  private primary(): Node {
    const token = this.peek()
    if (!token) throw new CalcError('The expression ends too early.', 'हिसाब अधूरा है।')
    if (token.type === 'num') {
      this.pos += 1
      return { kind: 'num', value: token.value, text: token.text }
    }
    if (this.isOp('|')) {
      this.pos += 1
      const outer = this.bars
      this.bars = 1
      const inner = this.expr()
      this.bars = outer
      if (this.isOp('|')) this.pos += 1
      else if (this.pos < this.tokens.length) throw new CalcError('Expected a closing “|”.', 'दूसरी “|” नहीं मिली।')
      return { kind: 'call', name: 'abs', args: [inner] }
    }
    if (token.type === 'lparen') {
      this.pos += 1
      const bars = this.bars
      this.bars = 0
      const inner = this.expr()
      this.bars = bars
      // Forgive a missing closing bracket at the very end, as calculators do.
      if (this.peek()?.type === 'rparen') this.pos += 1
      else if (this.pos < this.tokens.length) throw new CalcError('Expected “)”.', 'यहाँ “)” होना चाहिए।')
      return inner
    }
    if (token.type === 'name') {
      this.pos += 1
      let name = token.value
      if (JOINING.has(name)) throw unexpected(name)
      if (FUNCTIONS.has(name) || this.own.has(name)) {
        // sin²(x) is (sin x)², and sin⁻¹(x) is the inverse, as they are written in books.
        let power: Node | null = null
        if (this.isOp('^')) {
          this.pos += 1
          const raised = this.unary()
          if (
            INVERSE[name] &&
            raised.kind === 'unary' &&
            raised.op === '-' &&
            raised.arg.kind === 'num' &&
            raised.arg.value === 1
          )
            name = INVERSE[name]
          else power = raised
        }
        const done = (args: Node[]): Node => {
          const call: Node = { kind: 'call', name, args }
          return power ? { kind: 'binary', op: '^', left: call, right: power } : call
        }
        if (this.peek()?.type === 'lparen') {
          this.pos += 1
          const bars = this.bars
          this.bars = 0
          const args: Node[] = []
          if (this.peek()?.type !== 'rparen') {
            args.push(this.expr())
            while (this.peek()?.type === 'comma') {
              this.pos += 1
              args.push(this.expr())
            }
          }
          this.bars = bars
          if (this.peek()?.type === 'rparen') this.pos += 1
          else if (this.pos < this.tokens.length)
            throw new CalcError(`Expected “)” after ${name}.`, `${name} के बाद “)” होना चाहिए।`)
          return done(args)
        }
        // sin 30, sqrt 2: a function applied to the next operand.
        let value = this.power()
        for (;;) {
          const next = this.peek()
          if (!TAKES_PRODUCT.has(name) || next?.type !== 'name') break
          if (JOINING.has(next.value) || FUNCTIONS.has(next.value) || this.own.has(next.value)) break
          value = { kind: 'binary', op: '*', left: value, right: this.power() }
        }
        return done([value])
      }
      return { kind: 'name', name }
    }
    if (token.type === 'rparen') throw UNMATCHED()
    if (token.type === 'comma') throw new CalcError('Unexpected comma.', 'यहाँ अल्पविराम नहीं आ सकता।')
    throw unexpected(token.value)
  }
}

/** Lanczos approximation, accurate to ~15 digits; x! = Γ(x + 1). */
function gamma(x: number): number {
  if (x < 0.5) return Math.PI / (Math.sin(Math.PI * x) * gamma(1 - x))
  const g = 7
  const c = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
    12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
  ]
  const z = x - 1
  let a = c[0]
  const t = z + g + 0.5
  for (let i = 1; i < g + 2; i += 1) a += c[i] / (z + i)
  return Math.sqrt(2 * Math.PI) * t ** (z + 0.5) * Math.exp(-t) * a
}

export function factorial(n: number): number {
  if (n < 0 && Number.isInteger(n))
    throw new CalcError('Factorial is not defined for negative integers.', 'ऋणात्मक संख्या का फ़ैक्टोरियल नहीं होता।')
  if (n > 170) return Infinity
  if (Number.isInteger(n)) {
    let result = 1
    for (let i = 2; i <= n; i += 1) result *= i
    return result
  }
  return gamma(n + 1)
}

function gcd(a: number, b: number): number {
  let x = Math.abs(Math.round(a))
  let y = Math.abs(Math.round(b))
  while (y) [x, y] = [y, x % y]
  return x
}

/** (-8)^(1/3) is -2 and (-8)^(2/3) is 4. Any other broken power of a negative number has no real answer. */
function oddRoot(base: number, exponent: Node): number {
  /** "-1" and "(-1)" are whole numbers too. */
  const whole = (node: Node): number =>
    node.kind === 'num' ? node.value : node.kind === 'unary' ? whole(node.arg) * (node.op === '-' ? -1 : 1) : NaN
  const minus = exponent.kind === 'unary' && exponent.op === '-'
  const share = exponent.kind === 'unary' ? exponent.arg : exponent
  if (share.kind !== 'binary' || share.op !== '/') return NaN
  const [left, right] = [whole(share.left) * (minus ? -1 : 1), whole(share.right)]
  if (!Number.isInteger(left) || !Number.isInteger(right) || right === 0) return NaN
  const shared = gcd(left, right)
  const [top, bottom] = [left / shared, right / shared]
  if (bottom % 2 === 0) return NaN
  const size = (-base) ** (top / bottom)
  return top % 2 ? -size : size
}

export type Scope = {
  ans?: number
  angle?: AngleMode
  vars?: Record<string, number>
  /** Functions the visitor wrote, by name. */
  own?: Record<string, (x: number) => number>
  /** For drawing: a point where there is no answer is NaN, and the curve goes on. */
  gaps?: boolean
}

export function evaluate(node: Node, scope: Required<Pick<Scope, 'angle'>> & Scope): number {
  const toRad = (x: number) => (scope.angle === 'deg' ? (x * Math.PI) / 180 : x)
  const fromRad = (x: number) => (scope.angle === 'deg' ? (x * 180) / Math.PI : x)
  // Trig at exact multiples of 90° should be exact, not 6.1e-17.
  const clean = (x: number) => (Math.abs(x) < 1e-12 ? 0 : x)
  const ev = (n: Node) => evaluate(n, scope)
  const none = (en: string, hi: string): number => {
    if (scope.gaps) return NaN
    throw new CalcError(en, hi)
  }

  const factorialOf = (x: number) => (scope.gaps && x < 0 && Number.isInteger(x) ? NaN : factorial(x))

  switch (node.kind) {
    case 'num':
      return node.value
    case 'name': {
      if (node.name === 'ans') {
        if (scope.ans === undefined)
          throw new CalcError('There is no previous answer yet.', 'अभी कोई पिछला जवाब नहीं है।')
        return scope.ans
      }
      if (Object.hasOwn(CONSTANTS, node.name)) return CONSTANTS[node.name]
      if (scope.vars && Object.hasOwn(scope.vars, node.name)) return scope.vars[node.name]
      if (FUNCTIONS.has(node.name))
        throw new CalcError(
          `${node.name} needs a value, like ${node.name}(2).`,
          `${node.name} के साथ संख्या लिखें, जैसे ${node.name}(2)।`,
        )
      throw new CalcError(`Unknown name “${node.name}”.`, `“${node.name}” नाम की कोई चीज़ नहीं मिली।`)
    }
    case 'unary':
      return node.op === '-' ? -ev(node.arg) : ev(node.arg)
    case 'postfix':
      if (node.op === '%') return ev(node.arg) / 100
      return factorialOf(ev(node.arg))
    case 'binary': {
      // a ± b% means a changed by b percent of itself.
      if ((node.op === '+' || node.op === '-') && node.right.kind === 'postfix' && node.right.op === '%') {
        const base = ev(node.left)
        const pct = ev(node.right.arg) / 100
        return node.op === '+' ? base * (1 + pct) : base * (1 - pct)
      }
      const a = ev(node.left)
      const b = ev(node.right)
      switch (node.op) {
        case '+':
          return a + b
        case '-':
          return a - b
        case '*':
          return a * b
        case '/':
          if (b === 0) return none('Cannot divide by zero.', 'शून्य से भाग नहीं दिया जा सकता।')
          return a / b
        case 'mod':
          if (b === 0) return none('Cannot take mod 0.', '0 से mod नहीं निकलता।')
          return ((a % b) + b) % b
        case '^':
          return a < 0 && !Number.isInteger(b) ? oddRoot(a, node.right) : a ** b
      }
      throw unexpected(node.op)
    }
    case 'call': {
      const args = node.args.map(ev)
      const need = (count: number) => {
        if (args.length !== count) {
          throw new CalcError(
            `${node.name} takes ${count} value${count === 1 ? '' : 's'}.`,
            `${node.name} में ${count} संख्या लिखें।`,
          )
        }
      }
      const one = () => {
        need(1)
        return args[0]
      }
      if (scope.own && Object.hasOwn(scope.own, node.name)) return scope.own[node.name](one())
      switch (node.name) {
        case 'sin':
          return clean(Math.sin(toRad(one())))
        case 'cos':
          return clean(Math.cos(toRad(one())))
        case 'tan': {
          const x = one()
          if (scope.angle === 'deg' && Math.abs(x % 180) === 90)
            return none('tan is undefined at 90°.', '90° पर tan का कोई मान नहीं होता।')
          return clean(Math.tan(toRad(x)))
        }
        case 'sec':
        case 'csc':
        case 'cot': {
          const x = toRad(one())
          const below = clean(node.name === 'sec' ? Math.cos(x) : Math.sin(x))
          if (below === 0) return none(`${node.name} has no value there.`, `यहाँ ${node.name} का कोई मान नहीं होता।`)
          return node.name === 'cot' ? clean(Math.cos(x)) / below : 1 / below
        }
        case 'asin':
          return fromRad(Math.asin(one()))
        case 'acos':
          return fromRad(Math.acos(one()))
        case 'atan':
          return fromRad(Math.atan(one()))
        case 'sinh':
          return Math.sinh(one())
        case 'cosh':
          return Math.cosh(one())
        case 'tanh':
          return Math.tanh(one())
        case 'sqrt': {
          const x = one()
          if (x < 0)
            return none(
              'Square root of a negative number is not real.',
              'ऋणात्मक संख्या का वर्गमूल वास्तविक नहीं होता।',
            )
          return Math.sqrt(x)
        }
        case 'cbrt':
          return Math.cbrt(one())
        case 'root': {
          need(2)
          const [x, n] = args
          if (n === 0) return none('The root cannot be zero.', 'मूल का घात 0 नहीं हो सकता।')
          if (x < 0 && n % 2 === 1) return -(Math.abs(x) ** (1 / n))
          return x ** (1 / n)
        }
        case 'abs':
          return Math.abs(one())
        case 'ln': {
          const x = one()
          if (x <= 0) return none('ln needs a positive number.', 'ln के लिए 0 से बड़ी संख्या चाहिए।')
          return Math.log(x)
        }
        case 'log': {
          if (args.length === 2) {
            const [value, base] = args
            if (!(value > 0)) return none('log needs a positive number.', 'log के लिए 0 से बड़ी संख्या चाहिए।')
            if (!(base > 0) || base === 1)
              return none('log needs a positive base other than 1.', 'log का आधार 0 से बड़ा हो और 1 न हो।')
            return Math.log(value) / Math.log(base)
          }
          const x = one()
          if (x <= 0) return none('log needs a positive number.', 'log के लिए 0 से बड़ी संख्या चाहिए।')
          return Math.log10(x)
        }
        case 'log2':
          return Math.log2(one())
        case 'exp':
          return Math.exp(one())
        case 'floor':
          return Math.floor(one())
        case 'ceil':
          return Math.ceil(one())
        case 'round': {
          if (args.length === 2) {
            const factor = 10 ** args[1]
            return Math.round(args[0] * factor) / factor
          }
          return Math.round(one())
        }
        case 'sign':
          return Math.sign(one())
        case 'fact':
          return factorialOf(one())
        case 'min':
          if (!args.length) throw new CalcError('min needs at least one value.', 'min में कम से कम एक संख्या लिखें।')
          return Math.min(...args)
        case 'max':
          if (!args.length) throw new CalcError('max needs at least one value.', 'max में कम से कम एक संख्या लिखें।')
          return Math.max(...args)
        case 'pow':
          need(2)
          return args[0] ** args[1]
        case 'hypot':
          return Math.hypot(...args)
        case 'ncr':
        case 'npr': {
          need(2)
          const [n, r] = args
          if (!Number.isInteger(n) || !Number.isInteger(r) || r < 0 || n < 0 || r > n) {
            const label = node.name === 'ncr' ? 'nCr' : 'nPr'
            return none(
              `${label} needs whole numbers with 0 ≤ r ≤ n.`,
              `${label} में पूरी संख्याएँ लिखें, और 0 ≤ r ≤ n हो।`,
            )
          }
          let result = 1
          for (let i = 0; i < r; i += 1) result *= n - i
          return node.name === 'npr' ? result : result / factorial(r)
        }
        case 'gcd':
          if (args.length < 2)
            throw new CalcError('gcd needs two or more values.', 'gcd में दो या ज़्यादा संख्याएँ लिखें।')
          return args.reduce((a, b) => gcd(a, b))
        case 'lcm':
          if (args.length < 2)
            throw new CalcError('lcm needs two or more values.', 'lcm में दो या ज़्यादा संख्याएँ लिखें।')
          return args.reduce((a, b) => {
            const left = Math.round(a)
            const right = Math.round(b)
            const divisor = gcd(left, right)
            if (divisor === 0) return 0
            return Math.abs(left * right) / divisor
          })
      }
      throw new CalcError(`Unknown function “${node.name}”.`, `“${node.name}” नाम का फ़ंक्शन नहीं मिला।`)
    }
  }
}

export const parseSum = (expression: string): Node => new Parser(tokenize(expression)).parse()

export function calculate(expression: string, scope: Scope = {}): number {
  const tree = parseSum(expression)
  const value = evaluate(tree, { angle: 'deg', ...scope })
  if (Number.isNaN(value)) throw new CalcError('That has no real answer.', 'इसका कोई वास्तविक उत्तर नहीं है।')
  return value
}

/**
 * Display form: 12 significant digits (which hides binary noise such as
 * 0.1 + 0.2 = 0.30000000000000004), or more where a long whole number needs
 * them, so 12345678901.24 keeps its last digit. Exponent notation for very
 * large or very small magnitudes, and optional digit grouping.
 */
export function formatNumber(value: number, options: { group?: boolean; locale?: string } = {}): string {
  if (!Number.isFinite(value)) return value > 0 ? '∞' : value < 0 ? '−∞' : 'NaN'
  if (value === 0) return '0'
  const abs = Math.abs(value)
  if (abs >= 1e15 || abs < 1e-9) {
    const [mantissa, exponent] = value.toExponential(9).split('e')
    return `${String(Number(mantissa))}e${Number(exponent)}`
  }
  const wholeDigits = Math.floor(Math.log10(abs)) + 1
  const rounded = Number.isSafeInteger(value)
    ? value
    : Number(value.toPrecision(Math.min(15, Math.max(12, wholeDigits + 4))))
  if (!options.group) return String(rounded)
  return showNumber(rounded, { maximumFractionDigits: 20 })
}

/** Whether an expression is complete enough to preview while typing. */
export function tryCalculate(expression: string, scope: Scope = {}): number | null {
  if (!expression.trim()) return null
  try {
    const value = calculate(expression, scope)
    return Number.isFinite(value) ? value : null
  } catch {
    return null
  }
}
