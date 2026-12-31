/**
 * Spreadsheet number formats: how a stored number is shown in its cell.
 *
 * A spreadsheet keeps 22 December 2026 as 46378 and 18% as 0.18, and says
 * beside it how to show the number, in a small language of its own such as
 * `#,##0.00` or `dd-mmm-yyyy`. This reads that language.
 */

/** Formats every spreadsheet program knows by number, so that files leave them out. */
const BUILT_IN: Record<number, string> = {
  0: 'General',
  1: '0',
  2: '0.00',
  3: '#,##0',
  4: '#,##0.00',
  5: '$#,##0_);($#,##0)',
  6: '$#,##0_);[Red]($#,##0)',
  7: '$#,##0.00_);($#,##0.00)',
  8: '$#,##0.00_);[Red]($#,##0.00)',
  9: '0%',
  10: '0.00%',
  11: '0.00E+00',
  12: '# ?/?',
  13: '# ??/??',
  14: 'SHORTDATE',
  15: 'd-mmm-yy',
  16: 'd-mmm',
  17: 'mmm-yy',
  18: 'h:mm AM/PM',
  19: 'h:mm:ss AM/PM',
  20: 'h:mm',
  21: 'h:mm:ss',
  22: 'SHORTDATE h:mm',
  37: '#,##0_);(#,##0)',
  38: '#,##0_);[Red](#,##0)',
  39: '#,##0.00_);(#,##0.00)',
  40: '#,##0.00_);[Red](#,##0.00)',
  41: '_(* #,##0_);_(* (#,##0);_(* "-"_);_(@_)',
  42: '_($* #,##0_);_($* (#,##0);_($* "-"_);_(@_)',
  43: '_(* #,##0.00_);_(* (#,##0.00);_(* "-"??_);_(@_)',
  44: '_($* #,##0.00_);_($* (#,##0.00);_($* "-"??_);_(@_)',
  45: 'mm:ss',
  46: '[h]:mm:ss',
  47: 'mm:ss.0',
  48: '##0.0E+0',
  49: '@',
}
// The dates of Chinese, Japanese, Korean and Thai versions.
for (const id of [27, 28, 29, 30, 31, 36, 50, 51, 52, 53, 54, 55, 56, 57, 58]) BUILT_IN[id] = 'SHORTDATE'
for (const id of [32, 33, 34, 35]) BUILT_IN[id] = 'h:mm:ss'

export const builtInFormat = (id: number): string => BUILT_IN[id] ?? 'General'

export type CellLocale = {
  /** Writes a day the way the visitor's device does, for the formats that ask for that. */
  shortDate: (date: Date) => string
}

const pad = (value: number, length: number) => String(value).padStart(length, '0')

/** Day, month and year, for when there is no device to ask. */
const PLAIN: CellLocale = {
  shortDate: (date) => `${pad(date.getUTCDate(), 2)}/${pad(date.getUTCMonth() + 1, 2)}/${date.getUTCFullYear()}`,
}

const MONTHS = 'January February March April May June July August September October November December'.split(' ')
const DAYS = 'Sunday Monday Tuesday Wednesday Thursday Friday Saturday'.split(' ')

type Token =
  | { kind: 'text'; text: string }
  /** 0, #, ? */
  | { kind: 'digit'; text: string }
  | { kind: 'point' | 'percent' | 'comma' | 'slash' | 'general' | 'at' | 'shortdate' }
  | { kind: 'exponent'; plus: boolean }
  | { kind: 'date'; text: string }
  | { kind: 'elapsed'; text: string }
  | { kind: 'ampm'; short: boolean }

type Condition = { op: string; value: number }
type Section = { tokens: Token[]; condition: Condition | null; isDate: boolean }

/** `[$₹-4009]` is a sign with a language behind it, `[Red]` a colour, `[>=100]` a condition and `[h]` hours that go past 24. */
function readBracket(inside: string, section: Section): void {
  if (/^(?:h+|m+|s+)$/i.test(inside)) {
    section.tokens.push({ kind: 'elapsed', text: inside.toLowerCase() })
    section.isDate = true
    return
  }
  const condition = /^(<=|>=|<>|=|<|>)\s*(-?[\d.]+(?:e[+-]?\d+)?)$/i.exec(inside)
  if (condition) {
    section.condition = { op: condition[1], value: Number(condition[2]) }
    return
  }
  if (!inside.startsWith('$')) return
  // The codes F800 and F400 mean "as this device writes a long date" and "a time".
  if (/-F800$/i.test(inside)) section.tokens.push({ kind: 'shortdate' })
  const sign = inside.slice(1).replace(/-[^-]*$/, '')
  if (sign) section.tokens.push({ kind: 'text', text: sign })
}

function readSection(code: string): Section {
  const section: Section = { tokens: [], condition: null, isDate: false }
  const { tokens } = section
  const text = (value: string) => tokens.push({ kind: 'text', text: value })
  for (let i = 0; i < code.length;) {
    const ch = code[i]
    const rest = code.slice(i)
    const word = /^(?:general|am\/pm|a\/p|shortdate)/i.exec(rest)?.[0].toLowerCase()
    if (word) {
      if (word === 'general') tokens.push({ kind: 'general' })
      else if (word === 'shortdate') tokens.push({ kind: 'shortdate' })
      else tokens.push({ kind: 'ampm', short: word === 'a/p' })
      if (word !== 'general') section.isDate = true
      i += word.length
    } else if (ch === '"') {
      const end = code.indexOf('"', i + 1)
      text(code.slice(i + 1, end < 0 ? undefined : end))
      i = end < 0 ? code.length : end + 1
    } else if (ch === '\\' || ch === '!') {
      text(code[i + 1] ?? '')
      i += 2
    } else if (ch === '_') {
      // Room as wide as the next letter.
      text(' ')
      i += 2
    } else if (ch === '*') {
      i += 2
    } else if (ch === '[') {
      const end = code.indexOf(']', i)
      if (end < 0) {
        i = code.length
      } else {
        readBracket(code.slice(i + 1, end), section)
        if (tokens[tokens.length - 1]?.kind === 'shortdate') section.isDate = true
        i = end + 1
      }
    } else if (/[0#?]/.test(ch)) {
      tokens.push({ kind: 'digit', text: ch })
      i += 1
    } else if (/^e[+-]/i.test(rest)) {
      tokens.push({ kind: 'exponent', plus: rest[1] === '+' })
      i += 2
    } else if (/[ymdhse]/i.test(ch) || /^[bg](?=[bgeym\d]|$)/i.test(rest)) {
      const run = new RegExp(`^${ch}+`, 'i').exec(rest)![0]
      if (!/[bg]/i.test(ch)) tokens.push({ kind: 'date', text: ch.toLowerCase() === 'e' ? 'yyyy' : run.toLowerCase() })
      section.isDate = true
      i += run.length
    } else {
      if (ch === '.') tokens.push({ kind: 'point' })
      else if (ch === ',') tokens.push({ kind: 'comma' })
      else if (ch === '%') tokens.push({ kind: 'percent' })
      else if (ch === '/') tokens.push({ kind: 'slash' })
      else if (ch === '@') tokens.push({ kind: 'at' })
      else text(ch)
      i += 1
    }
  }
  return section
}

function splitSections(code: string): string[] {
  const out = ['']
  let quoted = false
  for (let i = 0; i < code.length; i += 1) {
    const ch = code[i]
    if (ch === '\\' && !quoted) {
      out[out.length - 1] += ch + (code[i + 1] ?? '')
      i += 1
      continue
    }
    if (ch === '"') quoted = !quoted
    if (ch === ';' && !quoted) out.push('')
    else out[out.length - 1] += ch
  }
  return out
}

const read = new Map<string, Section[]>()

function sectionsOf(code: string): Section[] {
  let sections = read.get(code)
  if (!sections) {
    sections = splitSections(code).map(readSection)
    read.set(code, sections)
  }
  return sections
}

/** True when the format shows a day or a time, and not an amount. */
export function isDateFormat(code: string): boolean {
  return sectionsOf(code)[0].isDate
}

/** True for a format with hours in it, false for a plain day. */
export function hasTime(code: string): boolean {
  return sectionsOf(code)[0].tokens.some(
    (token) => token.kind === 'ampm' || token.kind === 'elapsed' || (token.kind === 'date' && /^[hs]/.test(token.text)),
  )
}

/** True for a format with a day, month or year in it, false for a time of day. */
export function hasDay(code: string): boolean {
  const { tokens } = sectionsOf(code)[0]
  return tokens.some(
    (token, i) =>
      token.kind === 'shortdate' || (token.kind === 'date' && /^[yd]/.test(token.text)) || isMonth(tokens, i),
  )
}

/** `m` is minutes right after hours or right before seconds, and a month everywhere else. */
function isMonth(tokens: Token[], at: number): boolean {
  const token = tokens[at]
  if (token.kind !== 'date' || token.text[0] !== 'm') return false
  if (token.text.length > 2) return true
  const near = (step: number) => {
    for (let i = at + step; i >= 0 && i < tokens.length; i += step) {
      const other = tokens[i]
      if (other.kind === 'date' || other.kind === 'elapsed') return other.text[0]
    }
    return ''
  }
  return near(-1) !== 'h' && near(1) !== 's'
}

/**
 * The day and time a serial number stands for, as a UTC date so that no time
 * zone gets in between. Null when it is before the calendar starts.
 */
export function serialToDate(serial: number, date1904 = false): Date | null {
  if (!Number.isFinite(serial) || serial < 0 || serial > 2958466) return null
  let days = serial
  if (date1904) days += 1462
  // Excel believes there was a 29 February 1900. Days before it are one off.
  else if (days < 60) days += 1
  return new Date(Date.UTC(1899, 11, 30) + Math.round(days * 86_400_000))
}

function showDate(serial: number, section: Section, date1904: boolean, locale: CellLocale): string | null {
  const { tokens } = section
  const fraction = tokens.reduce((most, token, i) => {
    if (token.kind !== 'point') return most
    let length = 0
    while (tokens[i + 1 + length]?.kind === 'digit') length += 1
    return Math.max(most, length)
  }, 0)
  // Rounded to what is shown, so that 11:59:59.9999 is 12:00 and not 11:59.
  const unit = 86_400 * 10 ** Math.min(3, fraction)
  const rounded = Math.round(serial * unit) / unit
  const date = serialToDate(rounded, date1904)
  if (!date) return null
  const half = tokens.some((token) => token.kind === 'ampm')
  const hours = date.getUTCHours()
  const seconds = Math.round(rounded * 86_400)
  let out = ''
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i]
    if (token.kind === 'text') out += token.text
    else if (token.kind === 'shortdate') out += locale.shortDate(date)
    else if (token.kind === 'ampm') out += token.short ? (hours < 12 ? 'A' : 'P') : hours < 12 ? 'AM' : 'PM'
    else if (token.kind === 'elapsed') {
      const size = token.text[0] === 'h' ? 3600 : token.text[0] === 'm' ? 60 : 1
      out += pad(Math.floor(seconds / size), token.text.length)
    } else if (token.kind === 'point' && tokens[i + 1]?.kind === 'digit') {
      let length = 0
      while (tokens[i + 1]?.kind === 'digit') {
        length += 1
        i += 1
      }
      out += `.${pad(date.getUTCMilliseconds(), 3).padEnd(length, '0').slice(0, length)}`
    } else if (token.kind === 'date') {
      const { text } = token
      const day = date.getUTCDay()
      if (text[0] === 'y') out += text.length > 2 ? String(date.getUTCFullYear()) : pad(date.getUTCFullYear() % 100, 2)
      else if (text[0] === 'd') {
        if (text.length > 3) out += DAYS[day]
        else if (text.length === 3) out += DAYS[day].slice(0, 3)
        else out += pad(date.getUTCDate(), text.length)
      } else if (text[0] === 'h') out += pad(half ? hours % 12 || 12 : hours, Math.min(2, text.length))
      else if (text[0] === 's') out += pad(date.getUTCSeconds(), Math.min(2, text.length))
      else if (!isMonth(tokens, i)) out += pad(date.getUTCMinutes(), Math.min(2, text.length))
      else {
        const name = MONTHS[date.getUTCMonth()]
        if (text.length === 5) out += name[0]
        else if (text.length > 3) out += name
        else if (text.length === 3) out += name.slice(0, 3)
        else out += pad(date.getUTCMonth() + 1, text.length)
      }
    } else out += { point: '.', comma: ',', slash: '/', percent: '%' }[token.kind as string] ?? ''
  }
  return out.trim()
}

/** Rounds the way people do on paper: 1.005 with two decimals is 1.01, although it is stored as slightly less. */
function roundTo(value: number, decimals: number): string {
  if (value >= 1e21) return BigInt(Math.round(value)).toString()
  const plain = String(value)
  if (!/e/i.test(plain)) {
    const [whole, part = ''] = plain.split('.')
    if (part.length <= decimals) return decimals ? `${whole}.${part.padEnd(decimals, '0')}` : whole
    if (whole.length + part.length <= 17) {
      const digits = BigInt(whole + part.slice(0, decimals)) + (part[decimals] >= '5' ? 1n : 0n)
      const text = digits.toString().padStart(decimals + 1, '0')
      return decimals ? `${text.slice(0, -decimals)}.${text.slice(-decimals)}` : text
    }
  }
  return value.toFixed(Math.min(100, decimals))
}

/** What a cell without a format shows: up to eleven digits, and powers of ten for the rest. */
export function showGeneral(value: number): string {
  if (!Number.isFinite(value)) return ''
  const size = Math.abs(value)
  if (size !== 0 && (size >= 1e11 || size < 1e-9)) {
    if (size >= 1e11 && size < 1e15 && Number.isInteger(value)) return String(value)
    const [digits, power] = value.toExponential(5).split('e')
    const sign = power[0] === '-' ? '-' : '+'
    return `${digits.replace(/\.?0+$/, '')}E${sign}${power.replace(/[+-]/, '').padStart(2, '0')}`
  }
  const whole = Math.trunc(size).toString().length
  const text = roundTo(size, Math.max(0, 10 - whole))
    .replace(/(\.\d*?)0+$/, '$1')
    .replace(/\.$/, '')
  return value < 0 && Number(text) !== 0 ? `-${text}` : text
}

const isDigit = (token?: Token): token is Extract<Token, { kind: 'digit' }> => token?.kind === 'digit'

/** Puts the digits of a whole number into the places of the format, from the right, with any text that stands between them. */
function fillWhole(tokens: Token[], digits: string, grouped: boolean): string {
  const places = tokens.filter(isDigit).length
  let left = digits === '0' ? '' : digits
  if (!places) return left
  let out = ''
  let seen = 0
  const put = (ch: string) => {
    if (grouped && seen > 0 && seen % 3 === 0 && ch !== ' ') out = `,${out}`
    out = ch + out
    seen += 1
  }
  let place = places
  for (let i = tokens.length - 1; i >= 0; i -= 1) {
    const token = tokens[i]
    if (!isDigit(token)) {
      if (token.kind === 'text') {
        // `##\,##\,##0` is how lakhs are written, and the commas before the first digit stay away.
        const between = tokens.slice(0, i).some(isDigit)
        if (!between || left || tokens.slice(0, i).some((other) => isDigit(other) && other.text === '0')) {
          out = token.text + out
        }
      }
      continue
    }
    place -= 1
    if (left) {
      put(left[left.length - 1])
      left = left.slice(0, -1)
      // The first place takes everything that is left over.
      if (place === 0) for (; left; left = left.slice(0, -1)) put(left[left.length - 1])
    } else if (token.text === '0') put('0')
    else if (token.text === '?') put(' ')
  }
  return out
}

function fillPart(tokens: Token[], digits: string): string {
  let at = 0
  let keep = digits.length
  const places = tokens.filter(isDigit)
  // A # at the end shows nothing for a zero.
  while (keep > 0 && digits[keep - 1] === '0' && places[keep - 1]?.text !== '0') keep -= 1
  return tokens
    .map((token) => {
      if (token.kind === 'text') return token.text
      if (!isDigit(token)) return ''
      at += 1
      if (at <= keep) return digits[at - 1] ?? ''
      return token.text === '?' ? ' ' : ''
    })
    .join('')
}

/** The nearest fraction whose lower number has at most `places` digits. */
function nearestFraction(value: number, places: number, fixed: number | null): [number, number] {
  if (fixed) return [Math.round(value * fixed), fixed]
  const most = Math.min(9999, 10 ** places - 1)
  let best: [number, number] = [Math.round(value), 1]
  let miss = Math.abs(value - best[0])
  for (let under = 2; under <= most && miss > 1e-12; under += 1) {
    const over = Math.round(value * under)
    const off = Math.abs(value - over / under)
    if (off < miss - 1e-12) {
      best = [over, under]
      miss = off
    }
  }
  return best
}

function showFraction(value: number, tokens: Token[], slash: number): string {
  let from = slash
  while (from > 0 && isDigit(tokens[from - 1])) from -= 1
  let to = slash + 1
  let fixed = ''
  while (to < tokens.length) {
    const token = tokens[to]
    if (isDigit(token)) fixed += token.text === '0' ? '0' : ''
    else if (token.kind === 'text' && /^\d$/.test(token.text)) fixed += token.text
    else break
    to += 1
  }
  const under = /[1-9]/.test(fixed) ? Number(fixed) : null
  const places = to - slash - 1
  const before = tokens.slice(0, from)
  const mixed = before.some(isDigit)
  const whole = mixed ? Math.trunc(value) : 0
  const [over, below] = nearestFraction(value - whole, places, under)
  const carried = mixed && over === below && below > 0
  const units = whole + (carried ? 1 : 0)
  const after = tokens
    .slice(to)
    .map((token) => (token.kind === 'text' ? token.text : ''))
    .join('')
  const lead = mixed
    ? fillWhole(before, String(units), false).trim()
    : before.map((token) => (token.kind === 'text' ? token.text : '')).join('')
  if (mixed && (carried || over === 0)) return `${lead || String(units)}${after}`.trim()
  return `${lead}${lead && mixed ? ' ' : ''}${over}/${below}${after}`.trim()
}

function showAmount(size: number, tokens: Token[]): string {
  const slash = tokens.findIndex((token) => token.kind === 'slash')
  if (slash > 0 && isDigit(tokens[slash - 1])) return showFraction(size, tokens, slash)
  let value = size * 100 ** tokens.filter((token) => token.kind === 'percent').length
  if (value !== size) value = Number(value.toPrecision(15))

  const first = tokens.findIndex((token) => isDigit(token) || token.kind === 'point')
  if (first < 0) {
    return tokens
      .map((token) =>
        token.kind === 'text'
          ? token.text
          : token.kind === 'percent'
            ? '%'
            : token.kind === 'general'
              ? showGeneral(value)
              : '',
      )
      .join('')
  }
  let last = tokens.length - 1
  while (!isDigit(tokens[last]) && tokens[last].kind !== 'point') last -= 1

  const exponentAt = tokens.findIndex((token) => token.kind === 'exponent')
  const point = tokens.findIndex((token) => token.kind === 'point')
  const wholeEnd = point >= 0 ? point : exponentAt >= 0 ? exponentAt : last + 1
  // Commas between digits group them; commas right after them divide by a thousand each.
  let scale = 0
  for (let i = last + 1; tokens[i]?.kind === 'comma'; i += 1) scale += 1
  if (point >= 0) for (let i = point - 1; tokens[i]?.kind === 'comma'; i -= 1) scale += 1
  const wholeTokens = tokens.slice(first, wholeEnd)
  while (wholeTokens[wholeTokens.length - 1]?.kind === 'comma') wholeTokens.pop()
  const grouped = wholeTokens.some((token) => token.kind === 'comma')
  if (scale) value /= 1000 ** scale

  const partEnd = exponentAt >= 0 ? exponentAt : last + 1
  const partTokens = point >= 0 ? tokens.slice(point + 1, partEnd) : []
  const decimals = partTokens.filter(isDigit).length

  let power = 0
  if (exponentAt >= 0) {
    const step = Math.max(1, wholeTokens.filter(isDigit).length)
    if (value) {
      power = Math.floor(Math.log10(value))
      if (step > 1) power = Math.floor(power / step) * step
      if (Number(roundTo(value / 10 ** power, decimals)) >= 10 ** step) power += step
      value /= 10 ** power
    }
  }
  const [whole, part = ''] = roundTo(value, decimals).split('.')
  let number = fillWhole(wholeTokens, whole, grouped)
  if (point >= 0) number += `.${fillPart(partTokens, part)}`
  if (exponentAt >= 0) {
    const token = tokens[exponentAt] as Extract<Token, { kind: 'exponent' }>
    const places = tokens.slice(exponentAt + 1, last + 1).filter(isDigit).length
    number += `E${power < 0 ? '-' : token.plus ? '+' : ''}${pad(Math.abs(power), places)}`
  }
  const around = (list: Token[]) =>
    list
      .map((token) =>
        token.kind === 'text' ? token.text : token.kind === 'percent' ? '%' : token.kind === 'slash' ? '/' : '',
      )
      .join('')
  return around(tokens.slice(0, first)) + number + around(tokens.slice(last + 1))
}

function fits(value: number, { op, value: limit }: Condition): boolean {
  if (op === '=') return value === limit
  if (op === '<>') return value !== limit
  if (op === '<') return value < limit
  if (op === '<=') return value <= limit
  return op === '>' ? value > limit : value >= limit
}

export type ShowOptions = { date1904?: boolean; locale?: CellLocale }

/** A number as its cell shows it. */
export function showCell(value: number, code: string, { date1904 = false, locale = PLAIN }: ShowOptions = {}): string {
  if (!Number.isFinite(value)) return String(value)
  const all = sectionsOf(code || 'General')
  // The last of four sections is for words.
  const sections =
    all.length > 3
      ? all.slice(0, 3)
      : all.filter((section, i) => i === 0 || !section.tokens.some((t) => t.kind === 'at'))
  const conditional = sections.some((section) => section.condition)
  let at = 0
  if (conditional) {
    at = sections.findIndex((section, i) =>
      section.condition ? fits(value, section.condition) : i === sections.length - 1 || (i === 1 && value < 0),
    )
    if (at < 0) return showGeneral(value)
  } else if (value < 0 && sections.length > 1) at = 1
  else if (value === 0 && sections.length > 2) at = 2
  const section = sections[at]
  if (section.isDate) return showDate(value, section, date1904, locale) ?? showGeneral(value)
  if (section.tokens.some((token) => token.kind === 'at')) return showGeneral(value)
  // A section of its own for negative numbers brings its own minus sign or brackets.
  const ownSign = !conditional && at === 1
  const text = showAmount(Math.abs(value), section.tokens)
  const minus = value < 0 && !ownSign && /[1-9]/.test(text) ? '-' : ''
  return (minus + text).trim()
}

/** Words can have a format too, such as `"Room "@`. */
export function showWords(value: string, code: string): string {
  const sections = sectionsOf(code || 'General')
  const section = sections[3] ?? sections.find((one) => one.tokens.some((token) => token.kind === 'at'))
  if (!section?.tokens.some((token) => token.kind === 'at')) return value
  return section.tokens
    .map((token) => (token.kind === 'at' ? value : token.kind === 'text' ? token.text : ''))
    .join('')
    .replace(/^ +| +$/g, '')
}
