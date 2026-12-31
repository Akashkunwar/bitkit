import { plainDigits } from './digits'
import { add, divide, exact, multiply, parseExact, roundTo, subtract, toMoney, toNumber, type Exact } from './exact'

export const GRADE_POINTS: Record<string, number> = {
  'A+': 4,
  A: 4,
  'A-': 3.7,
  'B+': 3.3,
  B: 3,
  'B-': 2.7,
  'C+': 2.3,
  C: 2,
  'C-': 1.7,
  'D+': 1.3,
  D: 1,
  'D-': 0.7,
  F: 0,
}

export function gpa(rows: { credits: number; grade: string }[]): number {
  let points = 0
  let credits = 0
  for (const row of rows) {
    if (!(row.grade in GRADE_POINTS)) throw new Error(`Unknown grade ${row.grade}.`)
    if (!(row.credits > 0)) throw new Error('Credits must be above zero.')
    points += GRADE_POINTS[row.grade] * row.credits
    credits += row.credits
  }
  if (!credits) throw new Error('Add at least one course.')
  return Math.round((points / credits) * 100) / 100
}

/** The ten-point letters of the UGC, which most Indian universities use. */
export const TEN_POINTS: Record<string, number> = {
  O: 10,
  'A+': 9,
  A: 8,
  'B+': 7,
  B: 6,
  C: 5,
  P: 4,
  F: 0,
}

export type Weighted = {
  /** Two decimals, always, as on a marksheet. */
  average: string
  credits: number
  counted: number
  /** False when no credits were given and every row counted the same. */
  weighted: boolean
}

export type GradeProblem =
  /** Nothing has been filled in yet. */
  | 'empty'
  /** A grade is missing, is not a number, or is outside the scale. */
  | 'points'
  /** Credits are not a number above zero. */
  | 'credits'
  /** Credits for some rows and not for others. */
  | 'some-credits'

/** A grade point or a number of credits. Null for anything else, also for 8,5, which is not guessed at. */
export function readPoint(typed: string): Exact | null {
  const value = parseExact(plainDigits(typed))
  return value && value.n >= 0n ? value : null
}

const over = (value: Exact, limit: number) => subtract(value, exact(limit)).n > 0n

/**
 * The average of grade points, each counted as often as it has credits: a GPA or
 * SGPA from courses, a CGPA from semesters. Rows with both boxes empty are left
 * out. With `credits: 'optional'` no row needs credits, and then all count the same.
 */
export function weightedAverage(
  rows: readonly { points: string; credits: string }[],
  top: number,
  credits: 'needed' | 'optional' = 'needed',
): Weighted | GradeProblem {
  const used = rows.filter((row) => row.credits.trim() || (credits === 'optional' && row.points.trim()))
  if (!used.length) return 'empty'
  const weighted = credits === 'needed' || used.some((row) => row.credits.trim())
  let sum = exact(0)
  let all = exact(0)
  for (const row of used) {
    const points = readPoint(row.points)
    if (!points || over(points, top)) return 'points'
    if (weighted && !row.credits.trim()) return 'some-credits'
    const weight = weighted ? readPoint(row.credits) : exact(1)
    if (!weight || weight.n === 0n) return 'credits'
    sum = add(sum, multiply(points, weight))
    all = add(all, weight)
  }
  return {
    average: toMoney(divide(sum, all)),
    credits: weighted ? toNumber(all) : 0,
    counted: used.length,
    weighted,
  }
}

/* ---------- CGPA and percentage ---------- */

/** percent = (cgpa - minus) x times + plus */
export type PercentRule = { minus: string; times: string; plus: string }

export const PERCENT_RULES = {
  /** What CBSE printed on its ten-point marksheets. */
  cbse: { minus: '0', times: '9.5', plus: '0' },
  ten: { minus: '0', times: '10', plus: '0' },
  /** Known as the AICTE rule: 6.25 is 55% and 6.75 is 60%. */
  aicte: { minus: '0.75', times: '10', plus: '0' },
} satisfies Record<string, PercentRule>

export type RuleName = keyof typeof PERCENT_RULES | 'own'

/** Null when the rule is not made of numbers, or multiplies by zero. */
function readRule(rule: PercentRule): { minus: Exact; times: Exact; plus: Exact } | null {
  // A box left empty adds or takes away nothing.
  const [minus, times, plus] = [rule.minus, rule.times, rule.plus].map((text) =>
    parseExact(plainDigits(text).trim().replace(/[−–]/, '-') || '0'),
  )
  return minus && times && plus && times.n > 0n ? { minus, times, plus } : null
}

export type Converted = Exact | 'number' | 'rule' | 'low' | 'high'

/** `low` and `high`: the rule gives something below 0 or above the top, so it does not fit this number. */
export function cgpaToPercent(typed: string, rule: PercentRule): Converted {
  const cgpa = readPoint(typed)
  if (!cgpa || over(cgpa, 10)) return 'number'
  const by = readRule(rule)
  if (!by) return 'rule'
  const percent = add(multiply(subtract(cgpa, by.minus), by.times), by.plus)
  return percent.n < 0n ? 'low' : over(percent, 100) ? 'high' : percent
}

export function percentToCgpa(typed: string, rule: PercentRule): Converted {
  const percent = readPoint(typed.replace(/%\s*$/, ''))
  if (!percent || over(percent, 100)) return 'number'
  const by = readRule(rule)
  if (!by) return 'rule'
  const cgpa = add(divide(subtract(percent, by.plus), by.times), by.minus)
  return cgpa.n < 0n ? 'low' : over(cgpa, 10) ? 'high' : cgpa
}

/** Two decimals at most: 74.5, 77.9, 8. */
export const shortPoint = (value: Exact) => String(toNumber(roundTo(value, 2)))

function gcd(a: number, b: number): number {
  return b ? gcd(b, a % b) : a
}

const KNOWN: [number, number][] = [
  [16, 9],
  [9, 16],
  [4, 3],
  [3, 2],
  [1, 1],
  [21, 9],
  [5, 4],
]

export function reduceRatio(width: number, height: number): { width: number; height: number; label: string } {
  if (!(width > 0) || !(height > 0)) throw new Error('Width and height must be above zero.')
  const w = Math.round(width)
  const h = Math.round(height)
  const divisor = gcd(w, h) || 1
  const decimal = w / h
  const near = KNOWN.find(([a, b]) => Math.abs(a / b - decimal) < 0.02)
  return {
    width: w / divisor,
    height: h / divisor,
    label: near ? `${near[0]}:${near[1]}` : `${w / divisor}:${h / divisor}`,
  }
}
