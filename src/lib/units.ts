import { add, divide, exact, multiply, roundTo, subtract, type Exact } from './exact'

const HUNDRED = exact(100)

export function percentOf(percent: Exact, of: Exact): Exact {
  return divide(multiply(of, percent), HUNDRED)
}

export function whatPercent(part: Exact, whole: Exact): Exact {
  return multiply(divide(part, whole), HUNDRED)
}

/** Against the size of the first number, so going from −40 up to 20 is a rise. */
export function percentChange(from: Exact, to: Exact): Exact {
  const size = from.n < 0n ? subtract(exact(0), from) : from
  return multiply(divide(subtract(to, from), size), HUNDRED)
}

/** Every amount comes back rounded to two decimals, the way it is billed. */
export function addTax(amount: Exact, rate: Exact): { tax: Exact; total: Exact } {
  const tax = percentOf(rate, amount)
  return { tax: roundTo(tax, 2), total: roundTo(add(amount, tax), 2) }
}

/** Reverse GST: amount already includes tax. The tax is what is left after the base, so the two always add up. */
export function extractTax(inclusive: Exact, rate: Exact): { base: Exact; tax: Exact; total: Exact } {
  const total = roundTo(inclusive, 2)
  const base = roundTo(divide(multiply(inclusive, HUNDRED), add(HUNDRED, rate)), 2)
  return { base, tax: subtract(total, base), total }
}

/**
 * `left` is what the rounded shares miss: 100 between 3 is 33.33 each with 0.01
 * still to pay, and 200 between 3 is 66.67 each, 0.01 too much.
 */
export function splitBill(
  total: Exact,
  people: Exact,
  tipPercent: Exact,
): { tip: Exact; grand: Exact; each: Exact; left: Exact } {
  if (people.n < people.d) throw new Error('Need at least one person.')
  const { tax: tip, total: grand } = addTax(total, tipPercent)
  const each = roundTo(divide(grand, people), 2)
  return { tip, grand, each, left: subtract(grand, multiply(each, people)) }
}

export function fluidClamp(minPx: number, maxPx: number, minVw = 360, maxVw = 1240, root = 16): string {
  if (maxVw === minVw) throw new Error('Viewport range cannot be zero.')
  const slope = (maxPx - minPx) / (maxVw - minVw)
  const intercept = minPx - slope * minVw
  const vw = (slope * 100).toFixed(4)
  const rem = (intercept / root).toFixed(4)
  const min = (minPx / root).toFixed(4)
  const max = (maxPx / root).toFixed(4)
  return `clamp(${min}rem, ${rem}rem + ${vw}vw, ${max}rem)`
}
