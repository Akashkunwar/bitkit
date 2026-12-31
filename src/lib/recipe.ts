import { plainDigits } from './digits'
import { add, divide, exact, multiply, showExact, toNumber, type Exact } from './exact'
import { showNumber } from './numberStyle'

/**
 * Scales the amounts in a recipe: "1 1/2 cups", "½ tsp", "2-3 eggs", "1,000 g",
 * "Flour: 200 g". Fractions stay fractions, so nobody has to weigh 0.333 of a cup.
 */

const GLYPHS: Record<string, readonly [top: number, bottom: number]> = {
  '½': [1, 2],
  '⅓': [1, 3],
  '⅔': [2, 3],
  '¼': [1, 4],
  '¾': [3, 4],
  '⅕': [1, 5],
  '⅖': [2, 5],
  '⅗': [3, 5],
  '⅘': [4, 5],
  '⅙': [1, 6],
  '⅚': [5, 6],
  '⅛': [1, 8],
  '⅜': [3, 8],
  '⅝': [5, 8],
  '⅞': [7, 8],
}
const GLYPH = `[${Object.keys(GLYPHS).join('')}]`

/** Parts of a cup or a spoon that people can measure. */
const KITCHEN_PARTS = [2n, 3n, 4n, 5n, 6n, 8n, 16n]

const DECIMAL = String.raw`\d{1,3}(?:,\d{2,3})*,\d{3}(?![\d,])(?:\.\d+)?|\d+[.,]\d+|\d+|\.\d+`
/** "1 1/2", "1-1/2", "1½", "3/4", "½" or "250". */
const AMOUNT = String.raw`(?:\d+\s*(?:-|\s)\s*\d+\s*[/⁄]\s*\d+|\d+\s*${GLYPH}|\d+\s*[/⁄]\s*\d+|${GLYPH}|${DECIMAL})`
const RANGE = String.raw`(\s*(?:-|–|—|~|to|or|se|से|या)\s*)`

/** Measures, longest first. A count, such as "3 eggs", needs none. */
const SPOONS =
  'tablespoons?|teaspoons?|tbsps?|tbs|tsps?|cups?|pinch(?:es)?|pints?|quarts?|sticks?|cloves?|कप|चम्मच|चुटकी|कटोरी|katoris?'
const WEIGHTS =
  'kilograms?|kilos?|kgs?|milligrams?|mg|grams?|gms?|gm|g|millilit(?:er|re)s?|mls?|ml|lit(?:er|re)s?|ltrs?|l|' +
  'fluid ounces?|fl\\.? ?oz|ounces?|oz|pounds?|lbs?|lb|gallons?|' +
  'किलोग्राम|किलो|किग्रा|ग्राम|मिलीलीटर|मिली|लीटर'
const MEASURE = String.raw`(?:${SPOONS}|${WEIGHTS})(?![\p{L}\p{M}])`

/** A number in front of one of these is not an amount of food. */
const NOT_FOOD = /^\s*(?:%|°|º|degrees?|mins?\b|minutes?|hours?|hrs?\b|seconds?|secs?\b|मिनट|घंट|सेकंड|डिग्री)/iu

const BULLET = /^\s*(?:[-*•▢☐✓–]\s*(?=\S)|\d+[.)]\s+(?=[\d.½⅓⅔¼¾⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞]))?\s*/u
const LEADING = new RegExp(`^(${AMOUNT})(?:${RANGE}(${AMOUNT}))?`, 'iu')
const THEN_MEASURE = new RegExp(`^\\s*-?\\s*${MEASURE}\\.?`, 'iu')
/** "2 cups (240 g)", "1 cup plus 2 tbsp", "1 lb / 450 g": the second amount is part of the first. */
const SAME_AGAIN = new RegExp(
  `^(\\s*(?:\\(|\\+|/|=|,|plus|and|or|about|और|या|~|≈|\\s)+\\s*)(${AMOUNT})(?:${RANGE}(${AMOUNT}))?(?=\\s*-?\\s*${MEASURE})`,
  'iu',
)
/** "2 cups flour (about 250 g)", "3 eggs plus 1 tbsp milk": an amount further on in the line. */
const FURTHER_ON = new RegExp(
  `(\\(\\s*|(?:\\+|(?<![\\p{L}])(?:plus|and|or|और|या))\\s+)((?:about|approx\\.?|around|roughly|लगभग|क़रीब|करीब|~|≈)?\\s*)` +
    `(${AMOUNT})(?:${RANGE}(${AMOUNT}))?(?=\\s*-?\\s*${MEASURE}(.{0,20}))`,
  'giu',
)
/** "(400 g each)" and "or a 400 g tin" are the size of one, whatever the number of people. */
const SIZE_OF_ONE =
  /^[\s.]*(?:each\b|per\b|a piece\b|apiece\b|(?:cans?|tins?|jars?|packs?|packets?|packages?|bags?|box(?:es)?|bottles?|tubs?|bars?|blocks?)\b|वाल|प्रति|हर)/iu
/** "9x13 inch pan" is a size. "2 x 400 g tins" is a count. */
const DIMENSIONS = /^\s*[x×*]\s*[\d.]+(?:\s*[x×*]\s*[\d.]+)?\s*-?\s*(?:inch(?:es)?|in\b|cm\b|mm\b|"|″|इंच|सेमी)/iu
/** 7up, 5spice: part of a name. T, t and c are short for spoons and cups. */
const PART_OF_A_NAME = new RegExp(`^(?!${MEASURE}|[tc]\\b)\\p{L}`, 'iu')
const MEASURED = new RegExp(`(?<![\\p{L}\\d.,/⁄])(${AMOUNT})(?:${RANGE}(${AMOUNT}))?(?=\\s*-?\\s*${MEASURE})`, 'giu')
/** What comes before the amount in "Tomatoes: 2 cans (400 g)". */
const NAME_FIRST = /^[^\d:=½⅓⅔¼¾⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞]*[\p{L}\p{M})]\s*(?::|=|\s[-–—])\s*(?=[\d.½⅓⅔¼¾⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞])/u
const LAST = new RegExp(`([:=x×–-]\\s*)(${AMOUNT})(?:${RANGE}(${AMOUNT}))?(\\s*)$`, 'iu')

type Amount = {
  value: Exact
  /** How it was written, so the answer is written the same way. */
  style: 'glyph' | 'fraction' | 'whole' | 'decimal'
}

const part = (top: number, bottom: number) => divide(exact(top), exact(bottom))

function readDecimal(text: string): number {
  // 1,000 is a thousand. 0,125 and 1,5 have a decimal comma.
  if (/^\d+,\d+$/.test(text) && !/^[1-9]\d{0,2},\d{3}$/.test(text)) return Number(text.replace(',', '.'))
  return Number(text.replace(/,/g, ''))
}

export function readAmount(text: string): Amount | null {
  const typed = plainDigits(text).trim()
  const glyph = new RegExp(`^(\\d*)\\s*(${GLYPH})$`).exec(typed)
  if (glyph) {
    const [top, bottom] = GLYPHS[glyph[2]]
    return { value: add(exact(Number(glyph[1] || 0)), part(top, bottom)), style: 'glyph' }
  }
  const fraction = /^(?:(\d+)\s*(?:-|\s)\s*)?(\d+)\s*[/⁄]\s*(\d+)$/.exec(typed)
  if (fraction) {
    const [whole, top, bottom] = [fraction[1] ?? 0, fraction[2], fraction[3]].map(Number)
    if (!bottom) return null
    return { value: add(exact(whole), part(top, bottom)), style: 'fraction' }
  }
  const value = readDecimal(typed)
  if (!typed || !Number.isFinite(value)) return null
  return { value: exact(value), style: Number.isInteger(value) && !typed.includes('.') ? 'whole' : 'decimal' }
}

const asDecimal = (value: Exact) => {
  const number = toNumber(value)
  if (number !== 0 && number < 0.001) return showExact(value, 3).text
  // Three figures are plenty, and 0.003 g of saffron must not turn into 0.
  const places = number < 1 ? Math.min(6, 2 - Math.floor(Math.log10(number || 1))) : 2
  return showNumber(number, { maximumFractionDigits: places })
}

/** 9/4 as "2 1/4" or "2¼". Null when no spoon or cup has that size. */
function asFraction(value: Exact, glyph: boolean): string | null {
  const whole = value.n / value.d
  const rest = value.n % value.d
  if (rest === 0n) return showNumber(whole)
  if (!KITCHEN_PARTS.includes(value.d) || whole > 999n) return null
  const sign = glyph
    ? Object.keys(GLYPHS).find((key) => GLYPHS[key][0] === Number(rest) && GLYPHS[key][1] === Number(value.d))
    : undefined
  if (sign) return `${whole || ''}${sign}`
  return `${whole ? `${whole} ` : ''}${rest}/${value.d}`
}

function scaled(text: string, factor: Exact, weighed: boolean): string {
  const amount = readAmount(text)
  if (!amount) return text
  const value = multiply(amount.value, factor)
  const { style } = amount
  // 1 egg becomes 1 1/2 eggs, but 150 g becomes 187.5 g.
  if (style === 'decimal' || (style === 'whole' && weighed)) return asDecimal(value)
  return asFraction(value, style === 'glyph') ?? asDecimal(value)
}

function scaledRange(
  low: string,
  between: string | undefined,
  high: string | undefined,
  factor: Exact,
  weighed: boolean,
) {
  const first = scaled(low, factor, weighed)
  if (between === undefined || high === undefined) return first
  const second = scaled(high, factor, weighed)
  // "3-4 1/2" could be read as 3 to 4 and a half more.
  const gap = /^[-–—]$/.test(between) && /\s/.test(first + second) ? ` ${between} ` : between
  return first + gap + second
}

const weighedAfter = (rest: string) =>
  THEN_MEASURE.test(rest) && !new RegExp(`^\\s*-?\\s*(?:${SPOONS})(?![\\p{L}\\p{M}])`, 'iu').test(rest)

/** Zero, or something like 1/0 that is no amount at all. */
const isNothing = (text: string) => !readAmount(text)?.value.n

/** The other amounts in a line that begins with one. `total` is true when it began with a measure. */
const scaleFurtherOn = (rest: string, factor: Exact, total: boolean) =>
  rest.replace(
    FURTHER_ON,
    (
      all: string,
      joint: string,
      about: string,
      low: string,
      between: string,
      high: string,
      after: string,
      at: number,
    ) => {
      const added = /^(?:\+|plus|and|और)/iu.test(joint)
      if (isNothing(low) || (!total && !added) || SIZE_OF_ONE.test(after)) return all
      return joint + about + scaledRange(low, between, high, factor, weighedAfter(rest.slice(at + all.length)))
    },
  )

/** "180 C" is an oven. "2 c" is two cups. */
const isHeat = (low: string, rest: string) => /^\s*[cf]\b/i.test(rest) && toNumber(readAmount(low)!.value) >= 100

/** One line. `changed` is false when there was no amount to scale. */
export function scaleLine(line: string, factor: Exact): { text: string; changed: boolean } {
  // Hindi and Arabic digits come out as 0 to 9 on the lines that change.
  const typed = plainDigits(line)
  const start = BULLET.exec(typed)?.[0] ?? ''
  return scaleFrom(typed, start, factor) ?? scaleNamed(line, typed, factor)
}

/** A line that begins with an amount, after `start`. Null when it does not. */
function scaleFrom(typed: string, start: string, factor: Exact): { text: string; changed: boolean } | null {
  const body = typed.slice(start.length)
  const lead = LEADING.exec(body)
  let rest = body.slice(lead?.[0].length ?? 0)
  const other = [NOT_FOOD, DIMENSIONS, PART_OF_A_NAME].some((kind) => kind.test(rest))
  if (lead && !isNothing(lead[1]) && !other && !isHeat(lead[1], rest)) {
    const total = THEN_MEASURE.test(rest)
    let text = start + scaledRange(lead[1], lead[2], lead[3], factor, weighedAfter(rest))
    // In "2 cans (400 g)" the 400 g is one can, so only a measure can be followed by another.
    for (let unit = THEN_MEASURE.exec(rest); unit; unit = THEN_MEASURE.exec(rest)) {
      text += unit[0]
      rest = rest.slice(unit[0].length)
      const again = SAME_AGAIN.exec(rest)
      if (!again) break
      rest = rest.slice(again[0].length)
      text += again[1] + scaledRange(again[2], again[3], again[4], factor, weighedAfter(rest))
    }
    return { text: text + scaleFurtherOn(rest, factor, total), changed: true }
  }
  return null
}

/** "Flour: 200 g", "Flour 200 g" and "Eggs x 3". */
function scaleNamed(line: string, typed: string, factor: Exact): { text: string; changed: boolean } {
  const named = NAME_FIRST.exec(typed)
  const after = named && scaleFrom(typed, named[0], factor)
  if (after) return after
  let changed = false
  let text = typed.replace(MEASURED, (all: string, low: string, between: string, high: string, at: number) => {
    if (isNothing(low) || DIMENSIONS.test(typed.slice(at + all.length))) return all
    changed = true
    return scaledRange(low, between, high, factor, weighedAfter(typed.slice(at + all.length)))
  })
  if (!changed) {
    text = typed.replace(LAST, (all: string, sign: string, low: string, between: string, high: string, end: string) => {
      if (isNothing(low)) return all
      changed = true
      return sign + scaledRange(low, between, high, factor, false) + end
    })
  }
  return changed ? { text, changed } : { text: line, changed }
}

export type ScaledRecipe = {
  lines: string[]
  /** Lines with a number in them that were left alone, for a second look. */
  untouched: string[]
}

export function scaleRecipe(recipe: string, factor: Exact): ScaledRecipe {
  const untouched: string[] = []
  const lines = recipe.split(/\r?\n/).map((line) => {
    const { text, changed } = scaleLine(line, factor)
    if (!changed && new RegExp(`\\d|${GLYPH}`).test(plainDigits(line))) untouched.push(line.trim())
    return text
  })
  return { lines, untouched }
}
