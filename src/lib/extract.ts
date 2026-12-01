/**
 * Pulling things out of text, redacting them, and small clean-ups.
 *
 * Everything here is pure and works on plain strings, so it can be tested
 * directly. Patterns favour precision: a phone or card number that fails its
 * own checks is left alone rather than guessed at.
 */

import { extractEmails, extractUrls } from './glyphs'
import { applyStyle, STYLES, type StyleId } from './unicodeStyle'

// --- extract ---

export type ExtractTarget = 'hashtags' | 'mentions' | 'phones' | 'numbers' | 'emails' | 'urls'

export const EXTRACT_TARGETS: { id: ExtractTarget; label: string }[] = [
  { id: 'hashtags', label: 'Hashtags' },
  { id: 'mentions', label: '@mentions' },
  { id: 'phones', label: 'Phone numbers' },
  { id: 'numbers', label: 'Numbers' },
  { id: 'emails', label: 'Emails' },
  { id: 'urls', label: 'URLs' },
]

/** A found item with an optional parsed or normalised form. */
export type Found = { value: string; parsed?: string; kind?: string }

/** Hashtags in any script. Letters and combining marks count, so Hindi tags survive whole. */
export function extractHashtags(text: string): Found[] {
  const out: Found[] = []
  for (const m of text.matchAll(/(?<![\p{L}\p{M}\p{N}_&#/])#([\p{L}\p{M}\p{N}_]+)/gu)) {
    if (/\p{L}/u.test(m[1])) out.push({ value: `#${m[1]}` })
  }
  return out
}

/** @handles: letters, digits, underscores and inner dots. Emails are skipped. */
export function extractMentions(text: string): Found[] {
  const out: Found[] = []
  for (const m of text.matchAll(/(?<![\p{L}\p{N}_.@/])@([A-Za-z0-9_](?:[A-Za-z0-9_.]*[A-Za-z0-9_])?)/gu)) {
    out.push({ value: `@${m[1]}` })
  }
  return out
}

export type PhoneKind = 'India' | 'US' | 'International'

/** Classifies a phone-like string and returns it in E.164, or null if it is not a phone. */
export function normalizePhone(raw: string): { e164: string; kind: PhoneKind } | null {
  const trimmed = raw.trim()
  const plus = trimmed.startsWith('+') || trimmed.startsWith('00')
  let digits = trimmed.replace(/\D/g, '')
  if (trimmed.startsWith('00')) digits = digits.slice(2)
  if (plus) {
    if (digits.startsWith('91')) {
      const rest = digits.slice(2)
      return /^[6-9]\d{9}$/.test(rest) ? { e164: `+91${rest}`, kind: 'India' } : null
    }
    if (digits.startsWith('1')) {
      const rest = digits.slice(1)
      return /^[2-9]\d{2}[2-9]\d{6}$/.test(rest) ? { e164: `+1${rest}`, kind: 'US' } : null
    }
    return digits.length >= 8 && digits.length <= 15 && digits[0] !== '0'
      ? { e164: `+${digits}`, kind: 'International' }
      : null
  }
  // US layouts: (415) 555-0123, 415-555-0123, 415.555.0123, 1-415-555-0123.
  const usLayout = /^(?:1[\s.-]?)?(?:\(\d{3}\)\s?|\d{3}[\s.-])\d{3}[\s.-]\d{4}$/.test(trimmed)
  const indianMobile = (d: string) => /^[6-9]\d{9}$/.test(d)
  if (usLayout) {
    const rest = digits.length === 11 ? digits.slice(1) : digits
    if (/^[2-9]\d{2}[2-9]\d{6}$/.test(rest)) return { e164: `+1${rest}`, kind: 'US' }
  }
  if (digits.length === 10 && indianMobile(digits)) return { e164: `+91${digits}`, kind: 'India' }
  if (digits.length === 11 && digits[0] === '0' && indianMobile(digits.slice(1)))
    return { e164: `+91${digits.slice(1)}`, kind: 'India' }
  if (digits.length === 12 && digits.startsWith('91') && indianMobile(digits.slice(2)))
    return { e164: `+${digits}`, kind: 'India' }
  return null
}

const PHONE_CANDIDATE = /(?<![\p{L}\p{N}+])(?:\+|00)?\(?\d[\d\s().-]{6,18}\d(?![\p{L}\p{N}])/gu

type Span = { start: number; end: number }

type PhoneSpan = Span & { value: string; e164: string; kind: PhoneKind }

function phoneSpans(text: string): PhoneSpan[] {
  const out: PhoneSpan[] = []
  for (const m of text.matchAll(PHONE_CANDIDATE)) {
    const value = m[0].trim()
    const base = (m.index ?? 0) + m[0].indexOf(value)
    const phone = normalizePhone(value)
    if (phone) {
      out.push({ start: base, end: base + value.length, value, ...phone })
      continue
    }
    // The run may join two things ("Order 12345 9876543210"); try windows of its pieces.
    const pieces = [...value.matchAll(/\S+/g)].map((p) => ({ start: p.index ?? 0, end: (p.index ?? 0) + p[0].length }))
    for (let i = 0; i < pieces.length;) {
      let found = false
      for (let j = Math.min(pieces.length - 1, i + 4); j >= i; j -= 1) {
        const piece = value.slice(pieces[i].start, pieces[j].end)
        const hit = normalizePhone(piece)
        if (hit && /\d$/.test(piece)) {
          out.push({ start: base + pieces[i].start, end: base + pieces[j].end, value: piece, ...hit })
          i = j + 1
          found = true
          break
        }
      }
      if (!found) i += 1
    }
  }
  return out
}

export function extractPhones(text: string): Found[] {
  return phoneSpans(text).map((p) => ({ value: p.value, parsed: p.e164, kind: p.kind }))
}

const NUMBER_PATTERN =
  /(?<![\p{L}\p{N}.,])([-−])?(?:([$€£₹¥])\s?)?([-−])?((?:\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3}|\d+)(?:\.\d+)?|\.\d+)(%)?(?![\p{L}\p{N}]|[.,]\d)/gu

/** Numbers with signs, decimals, thousands separators (Western or Indian), currency and %. */
export function extractNumbers(text: string): Found[] {
  const out: Found[] = []
  for (const m of text.matchAll(NUMBER_PATTERN)) {
    const [whole, sign1, currency, sign2, digits, percent] = m
    const n = Number(digits.replaceAll(',', '')) * (sign1 || sign2 ? -1 : 1)
    const kind = percent ? '%' : currency
    out.push({ value: whole, parsed: String(n), kind })
  }
  return out
}

export function extractTarget(text: string, target: ExtractTarget): Found[] {
  switch (target) {
    case 'hashtags':
      return extractHashtags(text)
    case 'mentions':
      return extractMentions(text)
    case 'phones':
      return extractPhones(text)
    case 'numbers':
      return extractNumbers(text)
    case 'emails':
      return withRepeats(text, extractEmails(text))
    case 'urls':
      return withRepeats(text, extractUrls(text))
  }
}

/** glyphs.ts returns each email or URL once; count them back in so counts are honest. */
function withRepeats(text: string, joined: string): Found[] {
  if (!joined) return []
  const lower = text.toLowerCase()
  const out: Found[] = []
  for (const value of joined.split('\n')) {
    const needle = value.toLowerCase()
    let from = 0
    let hits = 0
    for (;;) {
      const at = lower.indexOf(needle, from)
      if (at === -1) break
      hits += 1
      from = at + needle.length
    }
    for (let i = 0; i < Math.max(1, hits); i += 1) out.push({ value })
  }
  return out
}

export type ListRow = Found & { count: number }

export function summarize(items: Found[], options: { unique: boolean; sort: boolean }): ListRow[] {
  let rows: ListRow[]
  if (options.unique) {
    const map = new Map<string, ListRow>()
    for (const item of items) {
      const phone = item.kind === 'India' || item.kind === 'US' || item.kind === 'International'
      const key = phone && item.parsed ? item.parsed : item.value.toLowerCase()
      const hit = map.get(key)
      if (hit) hit.count += 1
      else map.set(key, { ...item, count: 1 })
    }
    rows = [...map.values()]
  } else rows = items.map((item) => ({ ...item, count: 1 }))
  if (options.sort) {
    const numeric = rows.every((row) => row.parsed != null && !Number.isNaN(Number(row.parsed)))
    rows.sort((a, b) =>
      numeric
        ? Number(a.parsed) - Number(b.parsed)
        : a.value.localeCompare(b.value, undefined, { sensitivity: 'base' }),
    )
  }
  return rows
}

function csvCell(value: string): string {
  return /[",\n\r]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value
}

export function listToCsv(rows: ListRow[], counts: boolean): string {
  const hasParsed = rows.some((row) => row.parsed != null)
  const hasKind = rows.some((row) => row.kind != null)
  const head = ['value', ...(hasParsed ? ['parsed'] : []), ...(hasKind ? ['kind'] : []), ...(counts ? ['count'] : [])]
  const body = rows.map((row) =>
    [
      row.value,
      ...(hasParsed ? [row.parsed ?? ''] : []),
      ...(hasKind ? [row.kind ?? ''] : []),
      ...(counts ? [String(row.count)] : []),
    ]
      .map(csvCell)
      .join(','),
  )
  return `${[head.join(','), ...body].join('\n')}\n`
}

export function listToText(rows: ListRow[], counts: boolean): string {
  return rows.map((row) => (counts ? `${row.value}\t${row.count}` : row.value)).join('\n')
}

// --- checksums used by redaction ---

export function luhnValid(digits: string): boolean {
  const clean = digits.replace(/\D/g, '')
  if (clean.length < 12 || clean.length > 19) return false
  let sum = 0
  let double = false
  for (let i = clean.length - 1; i >= 0; i -= 1) {
    let d = clean.charCodeAt(i) - 48
    if (double) {
      d *= 2
      if (d > 9) d -= 9
    }
    sum += d
    double = !double
  }
  return sum % 10 === 0
}

const VERHOEFF_D = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 2, 3, 4, 0, 6, 7, 8, 9, 5],
  [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
  [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
  [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
  [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
  [6, 5, 9, 8, 7, 1, 0, 4, 3, 2],
  [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
  [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
  [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
]
const VERHOEFF_P = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 5, 7, 6, 2, 8, 3, 0, 9, 4],
  [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
  [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
  [9, 4, 5, 3, 1, 2, 6, 8, 7, 0],
  [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
  [2, 7, 9, 3, 8, 0, 6, 4, 1, 5],
  [7, 0, 4, 6, 9, 1, 3, 2, 5, 8],
]

/** Verhoeff check over a digit string whose last digit is the check digit (Aadhaar uses this). */
export function verhoeffValid(digits: string): boolean {
  const clean = digits.replace(/\D/g, '')
  if (!clean) return false
  let c = 0
  for (let i = 0; i < clean.length; i += 1) {
    const d = clean.charCodeAt(clean.length - 1 - i) - 48
    c = VERHOEFF_D[c][VERHOEFF_P[i % 8][d]]
  }
  return c === 0
}

export function isIPv4(value: string): boolean {
  const parts = value.split('.')
  return parts.length === 4 && parts.every((part) => /^(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/.test(part))
}

export function isIPv6(value: string): boolean {
  if (!/[0-9a-f]/i.test(value)) return false
  let text = value
  let groups = 8
  const v4 = /^(.*:)(\d+\.\d+\.\d+\.\d+)$/.exec(text)
  if (v4) {
    if (!isIPv4(v4[2])) return false
    text = v4[1].endsWith('::') ? v4[1] : v4[1].slice(0, -1)
    groups = 6
  }
  const halves = text.split('::')
  if (halves.length > 2) return false
  const parts = (s: string) => (s ? s.split(':') : [])
  const left = parts(halves[0])
  const right = halves.length === 2 ? parts(halves[1]) : []
  if (![...left, ...right].every((g) => /^[0-9a-f]{1,4}$/i.test(g))) return false
  const count = left.length + right.length
  return halves.length === 2 ? count < groups : count === groups
}

// --- redact ---

export type RedactTarget = 'email' | 'phone' | 'card' | 'ip' | 'aadhaar' | 'pan' | 'ifsc' | 'custom'
export type MaskStyle = 'block' | 'redacted' | 'label' | 'partial'

export const REDACT_TARGETS: { id: RedactTarget; label: string; tag: string }[] = [
  { id: 'email', label: 'Emails', tag: 'EMAIL' },
  { id: 'phone', label: 'Phones', tag: 'PHONE' },
  { id: 'card', label: 'Card numbers', tag: 'CARD' },
  { id: 'ip', label: 'IP addresses', tag: 'IP' },
  { id: 'aadhaar', label: 'Aadhaar', tag: 'AADHAAR' },
  { id: 'pan', label: 'PAN', tag: 'PAN' },
  { id: 'ifsc', label: 'IFSC', tag: 'IFSC' },
  { id: 'custom', label: 'Custom', tag: 'REDACTED' },
]

export type RedactOptions = {
  targets: RedactTarget[]
  style: MaskStyle
  /** Aadhaar numbers must also pass the Verhoeff check. */
  aadhaarChecksum?: boolean
  /** Words or phrases, one per line or comma-separated; matched whole and case-insensitively. */
  words?: string
  /** One regular expression per line. */
  patterns?: string
}

export type RedactResult = { text: string; counts: Partial<Record<RedactTarget, number>>; error?: string }

type Hit = Span & { type: RedactTarget }

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function collect(text: string, pattern: RegExp, type: RedactTarget, check?: (value: string) => boolean): Hit[] {
  const out: Hit[] = []
  for (const m of text.matchAll(pattern)) {
    if (!m[0].length) continue
    if (check && !check(m[0])) continue
    const start = m.index ?? 0
    out.push({ start, end: start + m[0].length, type })
  }
  return out
}

export function findSensitive(text: string, options: RedactOptions): { hits: Hit[]; error?: string } {
  const on = new Set(options.targets)
  const groups: Hit[][] = []
  let error: string | undefined
  if (on.has('custom')) {
    for (const line of (options.patterns ?? '').split('\n')) {
      const source = line.trim()
      if (!source) continue
      try {
        groups.push(collect(text, new RegExp(source, 'giu'), 'custom'))
      } catch {
        error = `“${source}” is not a valid regular expression.`
      }
    }
    const words = (options.words ?? '')
      .split(/[\n,]/)
      .map((w) => w.trim())
      .filter(Boolean)
    if (words.length) {
      const pattern = new RegExp(
        `(?<![\\p{L}\\p{N}_])(?:${words
          .sort((a, b) => b.length - a.length)
          .map(escapeRegex)
          .join('|')})(?![\\p{L}\\p{N}_])`,
        'giu',
      )
      groups.push(collect(text, pattern, 'custom'))
    }
  }
  if (on.has('email')) groups.push(collect(text, /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.\p{L}{2,}/gu, 'email'))
  if (on.has('card'))
    groups.push(collect(text, /(?<![\d-])(?:\d[ -]?){12,18}\d(?![\d-])/g, 'card', (v) => luhnValid(v)))
  if (on.has('aadhaar'))
    groups.push(
      collect(text, /(?<!\d)[2-9]\d{3}[ -]?\d{4}[ -]?\d{4}(?!\d)/g, 'aadhaar', (v) =>
        options.aadhaarChecksum ? verhoeffValid(v) : true,
      ),
    )
  if (on.has('ip')) {
    groups.push(
      collect(
        text,
        /(?<![\w:.])(?:[0-9a-f]{0,4}:){2,7}(?:\d+\.\d+\.\d+\.\d+|[0-9a-f]{0,4})(?![\w:]|\.\d)/gi,
        'ip',
        isIPv6,
      ),
    )
    groups.push(collect(text, /(?<![\d.])\d{1,3}(?:\.\d{1,3}){3}(?![\d.]|\.\d)/g, 'ip', isIPv4))
  }
  if (on.has('pan')) groups.push(collect(text, /(?<![A-Za-z0-9])[A-Z]{5}\d{4}[A-Z](?![A-Za-z0-9])/g, 'pan'))
  if (on.has('ifsc')) groups.push(collect(text, /(?<![A-Za-z0-9])[A-Z]{4}0[A-Z0-9]{6}(?![A-Za-z0-9])/g, 'ifsc'))
  if (on.has('phone'))
    groups.push(phoneSpans(text).map((p) => ({ start: p.start, end: p.end, type: 'phone' as const })))

  // Earlier groups win overlaps: custom first, then the most specific patterns.
  const taken: Hit[] = []
  for (const group of groups) {
    for (const hit of group) {
      if (taken.some((t) => hit.start < t.end && t.start < hit.end)) continue
      taken.push(hit)
    }
  }
  taken.sort((a, b) => a.start - b.start)
  return { hits: taken, error }
}

export function mask(value: string, type: RedactTarget, style: MaskStyle): string {
  if (style === 'redacted') return '[REDACTED]'
  if (style === 'label') return `[${REDACT_TARGETS.find((t) => t.id === type)?.tag ?? 'REDACTED'}]`
  if (style === 'block') return value.replace(/[^\s]/gu, '█')
  // Partial: keep the last four letters or digits, mask the rest, keep separators.
  const chars = [...value]
  let keep = 4
  for (let i = chars.length - 1; i >= 0; i -= 1) {
    if (!/[\p{L}\p{N}]/u.test(chars[i])) continue
    if (keep > 0) keep -= 1
    else chars[i] = '•'
  }
  return chars.join('')
}

export function redact(text: string, options: RedactOptions): RedactResult {
  const { hits, error } = findSensitive(text, options)
  const counts: Partial<Record<RedactTarget, number>> = {}
  let out = ''
  let at = 0
  for (const hit of hits) {
    out += text.slice(at, hit.start) + mask(text.slice(hit.start, hit.end), hit.type, options.style)
    at = hit.end
    counts[hit.type] = (counts[hit.type] ?? 0) + 1
  }
  out += text.slice(at)
  return { text: out, counts, error }
}

// --- clean ---

export function straightenQuotes(text: string): string {
  return text
    .replace(/[‘’‚‛′ʼ]/g, "'")
    .replace(/[“”„‟″«»]/g, '"')
    .replace(/[–‒−]/g, '-')
    .replace(/[—―]/g, '--')
    .replace(/…/g, '...')
    .replace(/\u00a0/g, ' ')
}

/** Straight quotes to typographic ones, by position; -- to an em dash, spaced - to an en dash. */
export function curlQuotes(text: string): string {
  return text
    .replace(/(?<!-)--(?!-)/g, '\u2014')
    .replace(/ - /g, ' \u2013 ')
    .replace(/\.\.\./g, '\u2026')
    .replace(/(^|[\s([{\u2014\u2013])"/gmu, '$1\u201c')
    .replace(/"/g, '\u201d')
    .replace(/(^|[\s([{\u2014\u2013])'/gmu, '$1\u2018')
    .replace(/'/g, '\u2019')
}

export type NumberingOptions = { start?: number; separator?: string; pad?: boolean; skipBlank?: boolean }

export function addLineNumbers(text: string, options: NumberingOptions = {}): string {
  const start = Number.isFinite(options.start) ? Math.trunc(options.start ?? 1) : 1
  const sep = options.separator ?? '. '
  const lines = text.split(/\r?\n/)
  const counted = options.skipBlank ? lines.filter((l) => l.trim()).length : lines.length
  const width = String(start + Math.max(0, counted - 1)).length
  let n = start
  return lines
    .map((line) => {
      if (options.skipBlank && !line.trim()) return line
      const label = options.pad ? String(n).padStart(width, ' ') : String(n)
      n += 1
      return `${label}${sep}${line}`
    })
    .join('\n')
}

export function removeLineNumbers(text: string): string {
  return text
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*\d+(?:[.):\]|-]\s?|\t|\s+)/, ''))
    .join('\n')
}

/** Uniform random integer in [0, max) from a 32-bit source, without modulo bias. */
export function randomBelow(max: number, random: () => number): number {
  const limit = Math.floor(0x1_0000_0000 / max) * max
  for (;;) {
    const r = random()
    if (r < limit) return r % max
  }
}

export function cryptoUint32(): number {
  const buf = new Uint32Array(1)
  crypto.getRandomValues(buf)
  return buf[0]
}

/** Fisher–Yates over lines using crypto randomness by default. */
export function shuffleLines(text: string, random: () => number = cryptoUint32): string {
  const lines = text.split(/\r?\n/)
  for (let i = lines.length - 1; i > 0; i -= 1) {
    const j = randomBelow(i + 1, random)
    ;[lines[i], lines[j]] = [lines[j], lines[i]]
  }
  return lines.join('\n')
}

// --- fancy text back to plain ---

const ASCII_UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
const ASCII_LOWER = 'abcdefghijklmnopqrstuvwxyz'
const ASCII_DIGITS = '0123456789'

let fancyMap: Map<string, string> | null = null
let flipMap: Map<string, string> | null = null

/** Inverts unicodeStyle's tables by running each plain character through each style. */
function buildMaps(): { fancy: Map<string, string>; flip: Map<string, string> } {
  if (fancyMap && flipMap) return { fancy: fancyMap, flip: flipMap }
  const fancy = new Map<string, string>()
  const skip = new Set<StyleId>(['upsideDown', 'strike', 'underline'])
  for (const { id } of STYLES) {
    if (skip.has(id)) continue
    const alphabet = id === 'smallCaps' ? ASCII_LOWER : ASCII_UPPER + ASCII_LOWER + ASCII_DIGITS
    for (const ch of alphabet) {
      const styled = applyStyle(ch, id)
      if (styled !== ch && !fancy.has(styled)) fancy.set(styled, ch)
    }
  }
  const flip = new Map<string, string>()
  const printable = ASCII_LOWER + ASCII_DIGITS + `.,'"?!()[]{}<>&_`
  for (const ch of printable) {
    const styled = applyStyle(ch, 'upsideDown')
    if (!flip.has(styled)) flip.set(styled, ch)
  }
  fancyMap = fancy
  flipMap = flip
  return { fancy, flip }
}

/** Glyphs only the upside-down style uses; their presence marks a line as flipped. */
function looksFlipped(line: string, flip: Map<string, string>): boolean {
  let hits = 0
  for (const ch of line) if (ch.charCodeAt(0) > 127 && /\p{L}/u.test(ch) && flip.has(ch)) hits += 1
  return hits >= 2 || (hits === 1 && [...line].length <= 4)
}

/**
 * Maps maths-alphanumeric, fullwidth, circled, squared, small-caps and
 * upside-down text back to ASCII, and drops strike and underline marks.
 * Ordinary accented letters and other scripts are left alone.
 */
export function fancyToPlain(text: string): string {
  const { fancy, flip } = buildMaps()
  return text
    .split('\n')
    .map((line) => {
      let source = line.replace(/[̵̶̷̸⃥̲̳]/g, '')
      if (looksFlipped(source, flip)) {
        source = [...source]
          .reverse()
          .map((ch) => flip.get(ch) ?? ch)
          .join('')
      }
      let out = ''
      for (const ch of source) {
        const mapped = fancy.get(ch)
        if (mapped) {
          out += mapped
          continue
        }
        const cp = ch.codePointAt(0) ?? 0
        // Other maths letters, fullwidth forms and enclosed alphanumerics fold by compatibility.
        if (
          (cp >= 0x1d400 && cp <= 0x1d7ff) ||
          (cp >= 0xff01 && cp <= 0xff5e) ||
          (cp >= 0x2460 && cp <= 0x24ff) ||
          (cp >= 0x1f100 && cp <= 0x1f1ff)
        ) {
          const folded = ch.normalize('NFKC')
          out += /^[\x20-\x7e]+$/.test(folded) ? folded : ch
        } else out += ch
      }
      return out
    })
    .join('\n')
}

// --- repeats ---

export type Token = { word: string; lower: string; start: number; end: number; line: number; col: number }

const WORD = /[\p{L}\p{M}\p{N}]+(?:['’][\p{L}\p{M}]+)*/gu

export function tokenize(text: string): Token[] {
  const out: Token[] = []
  let line = 1
  let lineStart = 0
  let scanned = 0
  for (const m of text.matchAll(WORD)) {
    const start = m.index ?? 0
    for (let i = scanned; i < start; i += 1) {
      if (text.charCodeAt(i) === 10) {
        line += 1
        lineStart = i + 1
      }
    }
    scanned = start
    out.push({
      word: m[0],
      lower: m[0].toLowerCase(),
      start,
      end: start + m[0].length,
      line,
      col: start - lineStart + 1,
    })
  }
  return out
}

export type DoubledWord = { word: string; line: number; col: number; index: number }

/** "the the": the same word twice with only spaces (or one line break) between. */
export function doubledWords(text: string): DoubledWord[] {
  const tokens = tokenize(text)
  const out: DoubledWord[] = []
  for (let i = 1; i < tokens.length; i += 1) {
    const a = tokens[i - 1]
    const b = tokens[i]
    if (a.lower !== b.lower || /^\d+$/.test(a.word)) continue
    const between = text.slice(a.end, b.start)
    if (/^[ \t]*\n?[ \t]*$/.test(between) && between.length > 0)
      out.push({ word: b.word, line: b.line, col: b.col, index: b.start })
  }
  return out
}

export const STOP_WORDS = new Set(
  `a about above after again against all am an and any are as at be because been before being below between both but by
can could did do does doing down during each few for from further had has have having he her here hers herself him
himself his how i if in into is it its itself just me more most my myself no nor not now of off on once only or other
our ours ourselves out over own same she should so some such than that the their theirs them themselves then there these
they this those through to too under until up very was we were what when where which while who whom why will with would
you your yours yourself yourselves also may might must shall i'm it's don't can't won't isn't that's there's`.split(
    /\s+/,
  ),
)

export function overusedWords(
  text: string,
  options: { minLength?: number; stopWords?: Set<string>; limit?: number } = {},
): { word: string; count: number }[] {
  const min = options.minLength ?? 4
  const stop = options.stopWords ?? STOP_WORDS
  const counts = new Map<string, number>()
  for (const token of tokenize(text)) {
    if ([...token.lower].length < min || stop.has(token.lower) || /^\d+$/.test(token.lower)) continue
    counts.set(token.lower, (counts.get(token.lower) ?? 0) + 1)
  }
  return [...counts]
    .filter(([, count]) => count > 1)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, options.limit ?? 50)
    .map(([word, count]) => ({ word, count }))
}

export type Phrase = { phrase: string; words: number; count: number }

/**
 * Word n-grams (2 to 6 words) that occur at least twice, longest first.
 * Phrases do not cross sentence punctuation or blank lines. A shorter phrase
 * is dropped when every one of its occurrences sits inside a longer phrase
 * already listed.
 */
export function repeatedPhrases(
  text: string,
  options: { min?: number; max?: number; minCount?: number; skipStopOnly?: boolean; limit?: number } = {},
): Phrase[] {
  const minN = Math.max(2, options.min ?? 2)
  const maxN = Math.min(8, Math.max(minN, options.max ?? 6))
  const minCount = Math.max(2, options.minCount ?? 2)
  const tokens = tokenize(text)
  // Segment ids: a new segment starts after . ! ? ; : or a blank line.
  const segment = new Int32Array(tokens.length)
  let seg = 0
  for (let i = 1; i < tokens.length; i += 1) {
    const gap = text.slice(tokens[i - 1].end, tokens[i].start)
    if (/[.!?;:…]|\n\s*\n/.test(gap)) seg += 1
    segment[i] = seg
  }
  // Coverage: maxEnd[s] is the furthest end of any kept occurrence starting at s.
  const maxEnd = new Int32Array(tokens.length).fill(-1)
  const out: Phrase[] = []
  for (let n = maxN; n >= minN; n -= 1) {
    const reach = new Int32Array(tokens.length)
    let best = -1
    for (let i = 0; i < tokens.length; i += 1) {
      if (maxEnd[i] > best) best = maxEnd[i]
      reach[i] = best
    }
    const seen = new Map<string, number[]>()
    for (let i = 0; i + n <= tokens.length; i += 1) {
      if (segment[i] !== segment[i + n - 1]) continue
      let key = tokens[i].lower
      for (let j = 1; j < n; j += 1) key += ` ${tokens[i + j].lower}`
      const list = seen.get(key)
      if (list) {
        // Count non-overlapping occurrences only.
        if (i >= list[list.length - 1] + n) list.push(i)
      } else seen.set(key, [i])
    }
    const kept: number[][] = []
    for (const [key, starts] of seen) {
      if (starts.length < minCount) continue
      const words = key.split(' ')
      if ((options.skipStopOnly ?? true) && words.every((w) => STOP_WORDS.has(w))) continue
      const covered = starts.every((s) => reach[s] >= s + n)
      if (covered) continue
      out.push({ phrase: key, words: n, count: starts.length })
      kept.push(starts)
    }
    for (const starts of kept) for (const s of starts) if (s + n > maxEnd[s]) maxEnd[s] = s + n
  }
  out.sort((a, b) => b.words - a.words || b.count - a.count || a.phrase.localeCompare(b.phrase))
  return out.slice(0, options.limit ?? 200)
}
