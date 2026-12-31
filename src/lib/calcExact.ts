import { CalcError, calculate, formatNumber, parseSum, type Node, type Scope } from './calc'
import { add, divide, multiply, parseExact, showExact, subtract, toNumber, type Exact } from './exact'
import { showNumber } from './numberStyle'

/**
 * Works a sum out in whole numbers and fractions where that is possible, so
 * 123456789 × 987654321 keeps every digit and 1 ÷ 3 × 3 is 1. A sum with a sine
 * or a root in it goes to the ordinary calculator.
 */

export type Outcome = {
  value: number
  /** Null when the answer is only known to about 15 digits. */
  exact: Exact | null
}

export type ExactScope = Scope & { ansExact?: Exact | null }

/** 1500! has 4,115 digits. Beyond this the page would stall, and nobody reads them. */
const MOST_DIGITS = 5_000
const MOST_FACTORS = 1_500

const ZERO: Exact = { n: 0n, d: 1n }
const ONE: Exact = { n: 1n, d: 1n }
const whole = (n: bigint): Exact => ({ n, d: 1n })
const isWhole = (x: Exact) => x.d === 1n
const size = (n: bigint) => (n < 0n ? -n : n).toString(16).length * 1.21
const tooLong = (x: Exact) => size(x.n) > MOST_DIGITS || size(x.d) > MOST_DIGITS

function floor(x: Exact): bigint {
  const down = x.n / x.d
  return x.n < 0n && x.n % x.d !== 0n ? down - 1n : down
}

/** The whole square root, or null when there is none. */
function rootOf(n: bigint): bigint | null {
  if (n < 2n) return n
  let guess = 1n << BigInt(Math.ceil(n.toString(2).length / 2))
  for (;;) {
    const next = (guess + n / guess) >> 1n
    if (next >= guess) break
    guess = next
  }
  return guess * guess === n ? guess : null
}

function power(base: Exact, exponent: Exact): Exact | null {
  if (!isWhole(exponent)) return null
  const times = exponent.n < 0n ? -exponent.n : exponent.n
  if (exponent.n < 0n && base.n === 0n) return null
  if (times > 100_000n) return null
  const count = Number(times)
  if (base.n !== 0n && Math.max(size(base.n), size(base.d)) * count > MOST_DIGITS * 1.3) {
    // One to any power stays small.
    if ((base.n !== 1n && base.n !== -1n) || base.d !== 1n) return null
  }
  const raised: Exact = { n: base.n ** times, d: base.d ** times }
  return exponent.n < 0n ? divide(ONE, raised) : raised
}

function product(from: bigint, count: number): bigint {
  let result = 1n
  for (let i = 0; i < count; i += 1) result *= from - BigInt(i)
  return result
}

function factorialOf(x: Exact): Exact | null {
  if (!isWhole(x) || x.n < 0n || x.n > BigInt(MOST_FACTORS)) return null
  return whole(product(x.n, Number(x.n)))
}

function gcd(a: bigint, b: bigint): bigint {
  while (b) [a, b] = [b, a % b]
  return a < 0n ? -a : a
}

const less = (a: Exact, b: Exact) => a.n * b.d < b.n * a.d

/** Halves go up, as Math.round has it. */
function round(x: Exact, places: number): Exact {
  const shift = whole(10n ** BigInt(Math.abs(places)))
  const moved = places >= 0 ? multiply(x, shift) : divide(x, shift)
  const rounded = whole(floor(add(moved, { n: 1n, d: 2n })))
  return places >= 0 ? divide(rounded, shift) : multiply(rounded, shift)
}

function call(name: string, args: Exact[]): Exact | null {
  const [a, b] = args
  switch (name) {
    case 'abs':
      return args.length === 1 ? { n: a.n < 0n ? -a.n : a.n, d: a.d } : null
    case 'sign':
      return args.length === 1 ? whole(a.n > 0n ? 1n : a.n < 0n ? -1n : 0n) : null
    case 'floor':
      return args.length === 1 ? whole(floor(a)) : null
    case 'ceil':
      return args.length === 1 ? whole(-floor({ n: -a.n, d: a.d })) : null
    case 'round':
      if (args.length === 1) return round(a, 0)
      return args.length === 2 && isWhole(b) && b.n > -300n && b.n < 300n ? round(a, Number(b.n)) : null
    case 'min':
      return args.length ? args.reduce((least, x) => (less(x, least) ? x : least)) : null
    case 'max':
      return args.length ? args.reduce((most, x) => (less(most, x) ? x : most)) : null
    case 'pow':
      return args.length === 2 ? power(a, b) : null
    case 'sqrt': {
      if (args.length !== 1 || a.n < 0n) return null
      const top = rootOf(a.n)
      const bottom = rootOf(a.d)
      return top === null || bottom === null ? null : { n: top, d: bottom }
    }
    case 'fact':
      return args.length === 1 ? factorialOf(a) : null
    case 'gcd':
    case 'lcm': {
      if (args.length < 2 || !args.every(isWhole)) return null
      const list = args.map((x) => x.n)
      if (name === 'gcd') return whole(list.reduce(gcd))
      return whole(
        list.reduce((left, right) => {
          const shared = gcd(left, right)
          const both = shared ? (left * right) / shared : 0n
          return both < 0n ? -both : both
        }),
      )
    }
    case 'ncr':
    case 'npr': {
      if (args.length !== 2 || !isWhole(a) || !isWhole(b) || b.n < 0n || b.n > a.n) return null
      // 1000 things taken 998 at a time are the same as 2 left out.
      const taken = name === 'ncr' && b.n * 2n > a.n ? a.n - b.n : b.n
      if (taken > BigInt(MOST_FACTORS) || size(a.n) * Number(taken) > MOST_DIGITS * 1.3) return null
      const count = Number(taken)
      const ways = product(a.n, count)
      return whole(name === 'ncr' ? ways / product(taken, count) : ways)
    }
  }
  return null
}

function exactly(node: Node, ans: Exact | null): Exact | null {
  const result = step(node, ans)
  return result && !tooLong(result) ? result : null
}

function step(node: Node, ans: Exact | null): Exact | null {
  switch (node.kind) {
    case 'num':
      return parseExact(node.text)
    case 'name':
      return node.name === 'ans' ? ans : null
    case 'unary': {
      const x = exactly(node.arg, ans)
      return x && node.op === '-' ? subtract(ZERO, x) : x
    }
    case 'postfix': {
      const x = exactly(node.arg, ans)
      if (!x) return null
      return node.op === '%' ? divide(x, whole(100n)) : factorialOf(x)
    }
    case 'binary': {
      const a = exactly(node.left, ans)
      const b = a && exactly(node.right, ans)
      if (!a || !b) return null
      const share = node.right.kind === 'postfix' && node.right.op === '%' ? multiply(a, b) : b
      switch (node.op) {
        case '+':
          return add(a, share)
        case '-':
          return subtract(a, share)
        case '*':
          return multiply(a, b)
        case '/':
          return b.n === 0n ? null : divide(a, b)
        case 'mod':
          return b.n === 0n ? null : subtract(a, multiply(b, whole(floor(divide(a, b)))))
        case '^':
          return power(a, b)
      }
      return null
    }
    case 'call': {
      const args: Exact[] = []
      for (const item of node.args) {
        const x = exactly(item, ans)
        if (!x) return null
        args.push(x)
      }
      return call(node.name, args)
    }
  }
}

export function workOut(expression: string, scope: ExactScope = {}): Outcome {
  const exact = exactly(parseSum(expression), scope.ansExact ?? null)
  if (exact) return { value: toNumber(exact), exact }
  const value = calculate(expression, scope)
  if (!Number.isFinite(value))
    throw new CalcError('That number is too large to show.', 'यह संख्या दिखाने के लिए बहुत बड़ी है।')
  return { value, exact: null }
}

/** For the answer shown while typing: null until the sum is complete. */
export function tryWorkOut(expression: string, scope: ExactScope = {}): Outcome | null {
  if (!expression.trim()) return null
  try {
    return workOut(expression, scope)
  } catch {
    return null
  }
}

/** Whole numbers up to this length are always written out. */
const SHORT = 21

export type ShownOutcome = {
  text: string
  /** The answer goes on beyond what is shown. */
  rounded: boolean
  /** There is a longer way to write it: how many digits, or 0 when it never ends. */
  more: number | null
}

const plain = (text: string, group: boolean) => {
  const parts = !group || text.includes('e') ? null : /^(-?)(\d+)(.*)$/.exec(text)
  return parts ? parts[1] + showNumber(BigInt(parts[2])) + parts[3] : text
}

/** `full` writes every digit of a long whole number, or 40 of one that never ends. */
export function showOutcome(outcome: Outcome, { group = false, full = false } = {}): ShownOutcome {
  const { exact, value } = outcome
  if (!exact) {
    const text = formatNumber(value)
    const longer = String(Number(value.toPrecision(15)))
    const rounded = Math.abs(Number(text) - value) > Math.abs(value) * 1e-14
    const more = rounded && !longer.includes('e') && longer.length > text.length ? 0 : null
    return { text: plain(full && more !== null ? longer : text, group), rounded, more }
  }
  if (isWhole(exact)) {
    const digits = String(exact.n < 0n ? -exact.n : exact.n).length
    if (digits <= SHORT || full) {
      return { text: plain(String(exact.n), group), rounded: false, more: digits > SHORT ? digits : null }
    }
    return { text: showExact(exact).text, rounded: true, more: digits }
  }
  const short = showExact(exact)
  if (!short.rounded) return { text: plain(short.text, group), rounded: false, more: null }
  const { text, rounded } = full ? showExact(exact, 40) : short
  return { text: plain(text, group), rounded, more: 0 }
}

/** Memory: adds an answer to what is there, or takes it away. */
export function combine(a: Outcome, b: Outcome, op: '+' | '-'): Outcome {
  const exact = a.exact && b.exact ? (op === '+' ? add(a.exact, b.exact) : subtract(a.exact, b.exact)) : null
  if (exact) return { value: toNumber(exact), exact }
  return { value: op === '+' ? a.value + b.value : a.value - b.value, exact: null }
}

/** For keeping an answer with the history. */
export const packExact = (exact: Exact | null): string | undefined => {
  const text = exact ? `${exact.n}/${exact.d}` : ''
  return text && text.length <= 2_000 ? text : undefined
}

export function unpackExact(text: unknown): Exact | null {
  const parts = typeof text === 'string' ? /^(-?\d{1,2000})\/(\d{1,2000})$/.exec(text) : null
  const d = parts ? BigInt(parts[2]) : 0n
  return parts && d ? { n: BigInt(parts[1]), d } : null
}
