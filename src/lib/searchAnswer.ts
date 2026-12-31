import { formatNumber, tryCalculate } from './calc'
import { rgbToHsl } from './colorPick'
import { plainDigits } from './digits'
import { CATEGORIES, convertUnit, formatSig, isRounded, type Unit, type UnitCategory } from './unitConvert'
import { colourHex } from './pasteKind'
import { fold } from './searchWords'

/**
 * Answers a search that is really a sum, a conversion or a colour: "15% of
 * 480", "10 ft in m", "#1f6f4a". Anything it is not sure about gets no answer,
 * because a wrong one on top of the results is worse than none.
 */

type Line = {
  /** As shown, with commas: "1,234.5 m". */
  shown: string
  /** What the Copy button copies: "1234.5". */
  copy: string
  /** What it is, where that is not plain: "UK gallon". */
  note?: { en: string; hi: string }
}

export type Answer = Line & {
  kind: 'sum' | 'unit' | 'colour'
  /** How the search was read: "15% × 480". */
  asked: string
  /** Shown is not the exact value. */
  rounded: boolean
  /** The same answer in other forms. */
  also: Line[]
  /** The tool that does this in full. */
  toolId: string
  /** #rrggbb, for a colour. */
  hex?: string
}

const LONGEST = 80

/* ---------- Sums ---------- */

const LEAD_IN =
  /^(?:(?:what(?:'s| is| are)|how much is|calculate|compute|solve|work out|find|kitna hai|कितना है|निकालें|निकालो)\s+)+(?:the\s+)?/
const TAIL = /\s*(?:=|\?|equals|kitna (?:hai|hota hai|hoga|hua)|कितना (?:है|होता है|होगा|हुआ))+\s*$/

/** Prices are typed with a sign in front: "₹1,200 + 18%". */
const MONEY = /(?:₹|\$|€|£|\b(?:rs|inr|usd)\.?\s*)(?=\d)/g

/** "2 lakh" and "1.5 crore", as money is counted here. */
const BIG = /(\d+(?:\.\d+)?)\s*(lakhs?|lacs?|crores?|cr|लाख|करोड़|करोड़)(?![\p{L}\p{M}])/giu

function readSum(text: string): string | null {
  // A date, a telephone number, or a ratio of screen sizes is not a sum.
  if (/^\d{1,4}([-/.])\d{1,2}\1\d{1,4}$/.test(text) || text === '24/7') return null
  if (/^\+?[\d\s()-]+$/.test(text) && text.replace(/\D/g, '').length >= 10 && !/ - /.test(text)) return null
  let sum = text
    .replace(MONEY, '')
    .replace(/(\d)\s*(?:rs|rupees?|रुपये|रुपए)(?![a-z])/g, '$1')
    .replace(/\s*(?:percent|per cent|pct|प्रतिशत|फीसदी|परसेंट)(?![a-z])/g, '%')
    .replace(/\b(?:plus|और जोड़)\b/g, '+')
    .replace(/\bminus\b/g, '-')
    .replace(/\b(?:times|multiplied by)\b/g, '*')
    .replace(/\bdivided by\b/g, '/')
    .replace(/(\d)\s+[x×]\s+(?=\d)/g, '$1 * ')
    .replace(/\b(?:square root|sqrt|root)(?: of)?\s+(\d+(?:\.\d+)?)/g, 'sqrt($1)')
    .replace(/\bcube root of\s+(\d+(?:\.\d+)?)/g, 'cbrt($1)')
    .replace(/(\d)\s+squared\b/g, '$1^2')
    .replace(/(\d)\s+cubed\b/g, '$1^3')
    // "1000 + 18% gst"
    .replace(/%\s*(?:gst|tax|vat|tip|discount|जीएसटी|टैक्स|छूट)\s*$/, '%')
    // "2 lakh", "1.5 cr", "२ करोड़"
    .replace(BIG, (_, count: string, name: string) =>
      String(Number((Number(count) * (/^[lल]/.test(name) ? 1e5 : 1e7)).toPrecision(12))),
    )
  // "1.234,56" is a decimal comma to some and a slip to others, so it is left alone.
  if (/\d\.\d+,\d/.test(sum) && !/[a-z]\s*\(/.test(sum)) return null
  // "1,20,000" and "1,200". Inside max(1,200) the comma separates two numbers.
  if (!/[a-z]\s*\(/.test(sum)) sum = sum.replace(/(\d),(?=\d{2,3}(?:\D|$))/g, '$1')
  const number = String.raw`(\d+(?:\.\d+)?)`
  sum = sum
    .replace(new RegExp(`^${number}\\s*%\\s*off\\s+(?:of\\s+)?${number}$`), '$2 - $1%')
    .replace(new RegExp(`^${number}\\s*(?:is|=)\\s*what\\s*%\\s*of\\s*${number}$`), '$1 / $2 * 100')
    .replace(new RegExp(`^what\\s*%\\s*of\\s*${number}\\s*is\\s*${number}$`), '$2 / $1 * 100')
    .replace(new RegExp(`^${number}\\s*(?:ka|ki|ke|का|की|के)\\s*${number}\\s*%$`), '$2% * $1')
    .replace(/%\s*of\s+/g, '% * ')
  // One operator or function at least, so that "2048", "5%" and "100 kb" stay searches.
  if (!/\d/.test(sum) || !(/[\d)%!]\s*(?:\*\*|[-+*/^×÷−])\s*[\d(.a-zπ√-]/.test(sum) || /[a-z√]\s*\(|√|\d!/.test(sum)))
    return null
  return sum.replace(/\s+/g, ' ').trim()
}

type Share = { of: string; percent: string; takenOff: boolean }

const KIND_OF_SHARE = '(gst|tax|vat|tip|discount|off|commission|interest|जीएसटी|टैक्स|छूट)?'
const SHARE_FIRST = new RegExp(
  String.raw`^(?<percent>\d+(?:\.\d+)?)\s*%\s*${KIND_OF_SHARE}\s*(?:on|over|पर|par)\s+(?<of>\d+(?:\.\d+)?)$`,
)
/** Hindi names the price first: "1500 पर 20% छूट". */
const PRICE_FIRST = new RegExp(
  String.raw`^(?<of>\d+(?:\.\d+)?)\s*(?:पर|par|pe)\s+(?<percent>\d+(?:\.\d+)?)\s*%\s*${KIND_OF_SHARE}$`,
)

/** "18% gst on 2500", "20% discount on 1500", "15% tip on 480". */
function readShare(text: string): Share | null {
  const plain = text
    .replace(MONEY, '')
    .replace(/\s*(?:percent|per cent|प्रतिशत)(?![a-z])/, '%')
    .replace(/(\d),(?=\d{2,3}(?:\D|$))/g, '$1')
  const found = SHARE_FIRST.exec(plain) ?? PRICE_FIRST.exec(plain)
  if (!found?.groups) return null
  const { percent, of } = found.groups
  return { percent, of, takenOff: /(?:discount|off|छूट)/.test(plain) }
}

function answerShare({ of, percent, takenOff }: Share): Answer | null {
  const part = tryCalculate(`${of} * ${percent} / 100`)
  const rest = tryCalculate(`${of} ${takenOff ? '-' : '+'} ${percent}%`)
  if (part === null || rest === null) return null
  const line = (value: number): Line => ({ shown: formatNumber(value, { group: true }), copy: formatNumber(value) })
  return {
    kind: 'sum',
    asked: `${percent}% × ${formatNumber(Number(of), { group: true })}`,
    ...line(part),
    rounded: isRounded(part, 12),
    also: [
      {
        ...line(rest),
        note: takenOff
          ? { en: 'after it is taken off', hi: 'घटाने के बाद' }
          : { en: 'with it added', hi: 'जोड़ने के बाद' },
      },
    ],
    toolId: 'calculator',
  }
}

function answerSum(text: string): Answer | null {
  const share = readShare(text)
  if (share) return answerShare(share)
  const sum = readSum(text)
  const value = sum === null ? null : tryCalculate(sum)
  if (sum === null || value === null) return null
  const percent = /^\d+(?:\.\d+)? \/ \d+(?:\.\d+)? \* 100$/.test(sum) && /%/.test(text.replace(/percent/g, '%'))
  const sign = percent ? '%' : ''
  return {
    kind: 'sum',
    asked: sum.replace(/\*\*/g, '^').replace(/\*/g, '×').replace(/\//g, '÷').replace(/ - /g, ' − '),
    shown: formatNumber(value, { group: true }) + sign,
    copy: formatNumber(value) + sign,
    rounded: isRounded(value, 12) || Math.abs(value) >= 1e15,
    also: [],
    toolId: 'calculator',
  }
}

/* ---------- Units ---------- */

/** Names that mean more than one unit. The first is the answer, the others are shown under it. */
const SEVERAL: Record<string, string[]> = {
  ton: ['t', 'ton', 'lt'],
  gallon: ['usgal', 'ukgal'],
  gal: ['usgal', 'ukgal'],
  pint: ['pt', 'ukpt'],
  mpg: ['mpgus', 'mpguk'],
  ounce: ['oz', 'floz'],
  oz: ['oz', 'floz'],
}

/** Everyday and Hindi names the unit converter does not list. */
const ALSO_CALLED = `
kg: kilogramme किलो किलोग्राम किग्रा
g: gramme ग्राम
lb: पाउंड पौंड
q: कुंतल क्विंटल kuntal
m: मीटर mtr
km: किलोमीटर किमी kms
cm: सेंटीमीटर सेमी cms
mm: मिलीमीटर मिमी
in: इंच
ft: फुट फीट फिट
yd: गज
mi: मील
l: लीटर ltr lt
ml: मिलीलीटर
acre: एकड़ ekad
ha: हेक्टेयर
sec: सेकंड
min: मिनट mins
h: घंटा घंटे ghanta ghante hrs
d: दिन din
kmh: kmph kmhr
l100: lphk
kml: kmpl
hp: horse power
t: tonne टन
f: फारेनहाइट
c: सेल्सियस
`

/** One spelling per unit name: "Metres", "meter" and "METRE" are the same. */
const plainName = (name: string) =>
  fold(name)
    .replace(/[.\s]+/g, ' ')
    .replace(/^(?:°\s*|degrees? )(?=[a-z])/, '')
    .replace(/metre/g, 'meter')
    .replace(/litre/g, 'liter')
    .replace(/\bfeet\b/, 'foot')
    .replace(/\binches\b/, 'inch')
    .replace(/²/g, '2')
    .replace(/³/g, '3')
    .replace(/^square /, 'sq ')
    .trim()

type Place = { category: UnitCategory; unit: Unit }
let index: Map<string, Place[]> | undefined

function unitIndex(): Map<string, Place[]> {
  if (index) return index
  const list = new Map<string, Place[]>()
  const extra = new Map(
    ALSO_CALLED.trim()
      .split('\n')
      .map((line) => line.split(': '))
      .map(([id, called]) => [id, called.split(' ')]),
  )
  for (const category of CATEGORIES) {
    for (const unit of category.units) {
      const names = [
        ...[unit.symbol, unit.id, unit.label, unit.label.replace(/\s*\([^)]*\)/, '')],
        ...[...(unit.aliases ?? []), ...(extra.get(unit.id) ?? [])],
      ].map(plainName)
      for (const name of new Set(names)) list.set(name, [...(list.get(name) ?? []), { category, unit }])
    }
  }
  index = list
  return list
}

function unitsCalled(typed: string): Place[] {
  const names = unitIndex()
  const name = plainName(typed)
  const singular = name.replace(/ies$/, 'y').replace(/s$/, '')
  const several = SEVERAL[singular] ?? SEVERAL[name]
  const found = names.get(name) ?? names.get(singular) ?? names.get(singular.replace(/e$/, '')) ?? []
  if (!several) return found
  const places = CATEGORIES.flatMap((category) => category.units.map((unit) => ({ category, unit })))
  return several.flatMap((id) => places.filter((place) => place.unit.id === id))
}

/** "1/2", "1 1/2" and "2.5". */
function amount(text: string): number {
  return text.split(/\s+/).reduce((sum, part) => {
    const [top, bottom] = part.split('/').map(Number)
    return sum + (bottom === undefined ? top : top / bottom)
  }, 0)
}

const AMOUNT = String.raw`\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:\.\d+)?|\.\d+`
/** Takes only the space before it, so that "10 in to cm" still has one left for the "to". */
const TOWARDS = /\s(?:to|in|into|as|se|ko|me|mein|में|से|को)(?=\s)|=|→|->/g

type Quantity = { value: number; places: Place[] }

/** "5 ft 10 in", "5'10"", "72 kg". Null when any part of it is something else. */
function quantities(text: string): Quantity[] | null {
  const typed = text
    .replace(/^(\d+)\s*(?:'|′|’)\s*(?:(\d+(?:\.\d+)?)\s*(?:"|″|”|'')?)?$/, (_, feet, inches) =>
      inches ? `${feet} ft ${inches} in` : `${feet} ft`,
    )
    .replace(/(\d),(?=\d{2,3}(?:\D|$))/g, '$1')
    .replace(/^(?:a|an|one|ek|एक)\s+/, '1 ')
    .replace(/^half (?:a |an )?/, '0.5 ')
  const part = new RegExp(`(-?)(${AMOUNT})\\s*([^\\d\\s-][^\\d]*?\\d?)(?=\\s+(?:and\\s+)?\\d|$)`, 'gy')
  const found: Quantity[] = []
  let at = 0
  while (at < typed.length) {
    part.lastIndex = at
    const match = part.exec(typed)
    if (!match || (match[1] && found.length)) return null
    const places = unitsCalled(match[3].replace(/\s+and$/, ''))
    if (!places.length) return null
    found.push({ value: amount(match[2]) * (match[1] ? -1 : 1), places })
    at = part.lastIndex
    while (/\s/.test(typed[at] ?? '')) at += 1
    if (typed.startsWith('and ', at)) at += 4
  }
  return found.length && found.length <= 3 ? found : null
}

/** For the units in SEVERAL, which have to be told apart. */
const TOLD_APART: Record<string, string> = {
  t: 'टन (मीट्रिक, 1000 kg)',
  ton: 'छोटा टन (अमेरिका)',
  lt: 'बड़ा टन (ब्रिटेन)',
  usgal: 'गैलन (अमेरिका)',
  ukgal: 'गैलन (ब्रिटेन)',
  pt: 'पिंट (अमेरिका)',
  ukpt: 'पिंट (ब्रिटेन)',
  mpgus: 'मील प्रति गैलन (अमेरिका)',
  mpguk: 'मील प्रति गैलन (ब्रिटेन)',
}

const name = (unit: Unit) => ({ en: unit.label, hi: TOLD_APART[unit.id] ?? unit.label })

/** 1.7907 m is 5 ft 10.5 in to anybody who measures people in feet. */
function feetAndInches(metres: number): Line | null {
  const inches = metres / 0.0254
  if (inches < 12 || inches > 12_000) return null
  let feet = Math.floor(inches / 12)
  let rest = Number((inches - feet * 12).toFixed(1))
  if (rest >= 12) {
    feet += 1
    rest = 0
  }
  const text = `${feet} ft ${rest} in`
  return { shown: text, copy: text }
}

/** Hindi puts "in" last: "5 किलो पाउंड में", "5 kilo mein kitne gram hote hain". */
function hindiOrder(text: string): string {
  const typed = text
    .replace(/\s+(?:hote hain|hota hai|hote h|होते हैं|होता है)$/, '')
    .replace(/\s(?:kitne|kitna|कितने|कितना)(?=\s)/, '')
  const turned = /^(.+)\s(?:me|mein|में)$/.exec(typed)
  if (!turned) return typed
  return /\s(?:ko|को)\s/.test(turned[1]) ? turned[1] : turned[1].replace(/\s(\S+)$/, ' to $1')
}

function answerUnits(query: string): Answer | null {
  // The only unit with a number inside its name.
  const text = query.replace(/\b(?:l|lit(?:er|re)s?)\s*(?:\/|per)\s*100\s*km\b/g, 'lphk')
  // "how many cm in 10 ft"
  const asked = /^how (?:many|much) (.+?) (?:are |is )?(?:there )?(?:in|=) (.+)$/.exec(text)
  const typed = hindiOrder((asked ? `${asked[2]} to ${asked[1]}` : text).replace(/^(?:convert|change)\s+/, ''))
  // From the end, because an inch is an "in" as well: "10 in in cm".
  for (const match of [...typed.matchAll(TOWARDS)].reverse()) {
    const from = quantities(typed.slice(0, match.index).trim())
    const targets = unitsCalled(typed.slice(match.index + match[0].length).trim())
    if (!from || !targets.length) continue
    const target = targets.find(({ category }) =>
      from.every(({ places }) => places.some((place) => place.category === category)),
    )
    if (!target) continue
    const { category } = target
    const inside = from.map(({ value, places }) => ({
      value,
      units: places.filter((place) => place.category === category).map((place) => place.unit),
    }))
    const goals = targets.filter((place) => place.category === category).map((place) => place.unit)
    const total = (choice: number, goal: Unit) =>
      inside.reduce(
        (sum, { value, units }) => sum + convertUnit(category.id, value, (units[choice] ?? units[0]).id, goal.id),
        0,
      )
    const line = (value: number, unit: Unit): Line => ({
      shown: `${formatSig(value, 8)} ${unit.symbol}`,
      copy: String(Number(value.toPrecision(12))),
    })
    // Adding up a temperature, or a distance per litre, means nothing.
    if (inside.length > 1 && inside.some(({ units }) => !units[0].factor)) return null
    const value = total(0, goals[0])
    if (!Number.isFinite(value) || (category.id === 'temperature' && total(0, category.units[0]) < -273.15)) return null
    const [first] = inside
    const also: Line[] = []
    if (goals[0].id === 'ft') {
      const spoken = feetAndInches(
        total(
          0,
          category.units.find((unit) => unit.id === 'm')!,
        ),
      )
      if (spoken) also.push(spoken)
    }
    if (inside.length === 1) {
      for (let i = 1; i < first.units.length; i += 1)
        also.push({ ...line(total(i, goals[0]), goals[0]), note: name(first.units[i]) })
    }
    for (const goal of goals.slice(1)) also.push({ ...line(total(0, goal), goal), note: name(goal) })
    const several = first.units.length > 1 || goals.length > 1
    return {
      kind: 'unit',
      asked: `${inside.map(({ value: n, units }) => `${formatSig(n)} ${units[0].symbol}`).join(' ')}`,
      ...line(value, goals[0]),
      note: several ? name(first.units.length > 1 ? first.units[0] : goals[0]) : undefined,
      rounded: isRounded(value, 8),
      also: also.slice(0, 3),
      toolId: 'units',
    }
  }
  return null
}

/* ---------- Colours ---------- */

function answerColour(text: string): Answer | null {
  const hex = colourHex(text)
  if (!hex) return null
  const [r, g, b] = [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16))
  const { h, s, l } = rgbToHsl({ r, g, b })
  const line = (value: string): Line => ({ shown: value, copy: value })
  const forms = [
    hex,
    `rgb(${r}, ${g}, ${b})`,
    `hsl(${Math.round(h)}, ${Math.round(s * 100)}%, ${Math.round(l * 100)}%)`,
  ]
  // What was typed already needs no copying, so another form leads.
  const [first, ...others] = text.startsWith('#') ? [forms[1], forms[0], forms[2]] : forms
  return {
    kind: 'colour',
    asked: hex,
    ...line(first),
    rounded: false,
    also: others.map(line),
    toolId: 'picker',
    hex,
  }
}

export function answerFor(query: string): Answer | null {
  const text = plainDigits(query).trim().toLowerCase().replace(/\s+/g, ' ')
  if (!text || text.length > LONGEST) return null
  const colour = answerColour(text)
  if (colour) return colour
  const asked = text.replace(TAIL, '').replace(LEAD_IN, '')
  return answerUnits(asked) ?? answerSum(asked)
}
