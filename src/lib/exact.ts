/**
 * Exact decimal arithmetic for amounts people check by hand.
 *
 * A value is a fraction of two whole numbers, so 18% of 0.25 is 0.045 and not
 * 0.04499999999999999, and nothing is rounded until it is shown. When a result
 * has to be rounded to fit, `showExact` says so.
 */

export type Exact = { readonly n: bigint; readonly d: bigint }

export type Shown = { text: string; rounded: boolean }

/** Longer input than this is a paste mistake, and huge powers would freeze the page. */
const MAX_LENGTH = 400

/** Digits kept when a result never ends, such as 1 ÷ 3. */
const SIGNIFICANT = 12

/** A result that ends within this many decimals is shown whole. */
const DECIMALS = 15

const pow10 = (power: number) => 10n ** BigInt(power)
const abs = (n: bigint) => (n < 0n ? -n : n)

function gcd(a: bigint, b: bigint): bigint {
  while (b) [a, b] = [b, a % b]
  return a
}

function make(n: bigint, d: bigint): Exact {
  if (d === 0n) throw new Error('Cannot divide by zero.')
  if (d < 0n) {
    n = -n
    d = -d
  }
  const g = gcd(abs(n), d)
  return { n: n / g, d: d / g }
}

/** Reads a typed decimal such as "12345.67", ".5" or "2e3". Returns null when it is not a number. */
export function parseExact(raw: string): Exact | null {
  const text = raw.trim()
  if (text.length > MAX_LENGTH) return null
  const match = /^([+-]?)(?:(\d+)\.?(\d*)|\.(\d+))(?:e([+-]?\d{1,3}))?$/i.exec(text)
  if (!match) return null
  const [, sign, whole = '', after = '', bare = '', power = '0'] = match
  const decimals = after || bare
  const digits = BigInt(`${whole}${decimals}`)
  const shift = Number(power) - decimals.length
  const n = sign === '-' ? -digits : digits
  return shift >= 0 ? make(n * pow10(shift), 1n) : make(n, pow10(-shift))
}

/** An everyday number written in code, taken at the digits it is written with. */
export function exact(value: number): Exact {
  const parsed = parseExact(String(value))
  if (!parsed) throw new Error('That is not a number.')
  return parsed
}

export const add = (a: Exact, b: Exact) => make(a.n * b.d + b.n * a.d, a.d * b.d)
export const subtract = (a: Exact, b: Exact) => make(a.n * b.d - b.n * a.d, a.d * b.d)
export const multiply = (a: Exact, b: Exact) => make(a.n * b.n, a.d * b.d)
export const divide = (a: Exact, b: Exact) => make(a.n * b.d, a.d * b.n)

/** x × 10^places as a whole number, with halves going away from zero as on a bill. */
function scaled(x: Exact, places: number): bigint {
  const n = places >= 0 ? abs(x.n) * pow10(places) : abs(x.n)
  const d = places >= 0 ? x.d : x.d * pow10(-places)
  const whole = (n * 2n + d) / (d * 2n)
  return x.n < 0n ? -whole : whole
}

export function roundTo(x: Exact, places: number): Exact {
  return make(scaled(x, places), pow10(places))
}

/** The nearest ordinary number, for a sum that goes on with sines or roots. */
export function toNumber(x: Exact): number {
  if (x.n === 0n) return 0
  // Seventeen figures are all that a number can hold.
  const places = 17 - magnitude(x)
  return Number(`${scaled(x, places)}e${-places}`)
}

/** Always `places` decimals: 180 with 2 places is "180.00". */
export function toFixedExact(x: Exact, places: number): string {
  const whole = scaled(x, places)
  const digits = abs(whole)
    .toString()
    .padStart(places + 1, '0')
  const sign = whole < 0n ? '-' : ''
  if (places === 0) return sign + digits
  return `${sign}${digits.slice(0, -places)}.${digits.slice(-places)}`
}

/** Money: two decimals, always. */
export const toMoney = (x: Exact) => toFixedExact(x, 2)

const endsWithin = (x: Exact, places: number) => (x.n * pow10(places)) % x.d === 0n

const trimZeros = (text: string) => (text.includes('.') ? text.replace(/\.?0+$/, '') : text)

/** The power of ten of the first digit: 1609 gives 3, 0.02 gives -2. */
function magnitude(x: Exact): number {
  const n = abs(x.n)
  const guess = n.toString().length - x.d.toString().length
  const below = guess >= 0 ? n < x.d * pow10(guess) : n * pow10(-guess) < x.d
  return below ? guess - 1 : guess
}

/**
 * The full value where it can be written out, otherwise `significant` digits
 * with `rounded` set. Whole-number digits are never replaced by zeros.
 */
export function showExact(x: Exact, significant = SIGNIFICANT): Shown {
  if (x.n === 0n) return { text: '0', rounded: false }
  const size = magnitude(x)
  if (size >= 21 || size < -9) {
    const places = significant - 1 - size
    const digits = abs(scaled(x, places)).toString()
    const power = size + digits.length - significant
    const mantissa = trimZeros(`${digits[0]}.${digits.slice(1)}`)
    const whole = places >= 0 ? endsWithin(x, places) : x.n % (x.d * pow10(-places)) === 0n
    return { text: `${x.n < 0n ? '-' : ''}${mantissa}e${power}`, rounded: !whole }
  }
  if (endsWithin(x, DECIMALS)) return { text: trimZeros(toFixedExact(x, DECIMALS)), rounded: false }
  return { text: trimZeros(toFixedExact(x, Math.max(2, significant - 1 - size))), rounded: true }
}
