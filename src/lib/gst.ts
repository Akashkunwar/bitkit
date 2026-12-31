import { add, divide, exact, multiply, roundTo, subtract, toFixedExact, type Exact } from './exact'
import { readTyped } from './typedNumber'
import { addTax, extractTax } from './units'

/** The rates most goods and services in India carry: gold and jewellery at 3, then the three main ones. */
export const GST_RATES = ['3', '5', '18', '40'] as const

export type GstBill = {
  /** The price without tax. */
  base: Exact
  tax: Exact
  total: Exact
  /** CGST and SGST are this much each. Null for a sale to another state, where all of it is IGST. */
  half: Exact | null
}

const TWO = exact(2)
const HUNDRED = exact(100)

/** An amount as people type or paste it: 1,00,000 or ₹ 1200.50. Null when it is not a number from 0 up. */
export function readAmount(typed: string): Exact | null {
  // 1e9 is a number, but on a bill it is a slip.
  const value = /\de/i.test(typed) ? null : readTyped(typed)
  return value && value.n >= 0n ? value : null
}

export function readRate(typed: string): Exact | null {
  const value = readAmount(typed.replace(/%\s*$/, ''))
  return value && value.n <= 100n * value.d ? value : null
}

/**
 * GST on a price, or the GST already inside one. Everything is rounded to the
 * paisa. Within a state the two halves are rounded first and the rest follows,
 * so the lines on the bill always add up to its total.
 */
export function gstBill(amount: Exact, rate: Exact, options: { inside: boolean; sameState: boolean }): GstBill {
  const price = roundTo(amount, 2)
  const { inside, sameState } = options
  if (!sameState) return { base: price, ...(inside ? extractTax(price, rate) : addTax(price, rate)), half: null }
  const whole = divide(multiply(price, rate), inside ? add(HUNDRED, rate) : HUNDRED)
  const half = roundTo(divide(whole, TWO), 2)
  const tax = add(half, half)
  return inside
    ? { base: subtract(price, tax), tax, total: price, half }
    : { base: price, tax, total: add(price, tax), half }
}

/** 1234567.5 as ₹12,34,567.50, whatever its length. */
export function rupees(value: Exact): string {
  const [whole, paise] = toFixedExact(value, 2).split('.')
  const last = whole.slice(-3)
  const rest = whole.slice(0, -3).replace(/\B(?=(?:\d{2})+$)/g, ',')
  return `₹${rest ? `${rest},` : ''}${last}.${paise}`
}
