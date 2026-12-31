import { showNumber } from './numberStyle'

/**
 * Column profiling for a table of strings.
 *
 * Rows are fed in chunks to a profiler that keeps running tallies, so a
 * caller can yield to the browser between chunks and show progress. Each
 * value is looked at once; the only extra pass is a sort of the numeric (and
 * length) samples at the end, which keeps 100k-row files well clear of O(n²).
 */

export type ProfileType = 'integer' | 'decimal' | 'date' | 'boolean' | 'email' | 'url' | 'text' | 'mixed' | 'empty'

type Kind = 'integer' | 'decimal' | 'date' | 'boolean' | 'email' | 'url' | 'text'

export type Chart =
  | { kind: 'histogram'; bins: number[]; min: number; max: number; date?: boolean }
  | { kind: 'bars'; items: { value: string; count: number }[] }

export type NumericStats = {
  count: number
  min: number
  max: number
  mean: number
  median: number
  stdev: number | null
  q1: number
  q3: number
  iqr: number
  lowFence: number
  highFence: number
  outliers: number
  outlierExamples: number[]
}

export type ColumnProfile = {
  name: string
  index: number
  type: ProfileType
  /** Share of non-empty values that match `type`, 0 to 1. */
  confidence: number
  /** How many non-empty values fell into each kind. */
  kinds: Partial<Record<Kind, number>>
  nonEmpty: number
  missing: number
  missingPct: number
  unique: number
  /** True when the distinct-value tally hit its cap; `unique` is then a floor. */
  uniqueCapped: boolean
  top: { value: string; count: number }[]
  numeric?: NumericStats
  length: { min: number; max: number; mean: number }
  dates?: { min: string; max: string }
  chart: Chart | null
}

export type Profile = {
  rows: number
  columns: number
  duplicateRows: number
  emptyRows: number
  approxBytes: number
  profiles: ColumnProfile[]
}

/** Above this many distinct values per column, stop adding new keys. */
export const UNIQUE_CAP = 200_000
const HIST_BINS = 20

// --- classifying single values ---

const INTEGER = /^[-+]?(?:\d{1,3}(?:,\d{3})+|\d+)$/
const DECIMAL = /^[-+]?(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?$/
const CURRENCY = /^[$€£₹¥]\s?|\s?%$/g
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/
const SLASH_DATE = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/
const NAMED_DATE = /^(?:\d{1,2}\s+[A-Za-z]{3,9},?\s+\d{4}|[A-Za-z]{3,9}\s+\d{1,2},?\s+\d{4})$/
const BOOLEAN = /^(?:true|false|yes|no)$/i
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const URL_LIKE = /^(?:https?:\/\/|www\.)[^\s]+$/i

/** Parses the number forms the profiler treats as numeric; null otherwise. */
export function parseNumeric(value: string): { n: number; integer: boolean } | null {
  const bare = value.replace(CURRENCY, '')
  if (!bare || !/\d/.test(bare)) return null
  if (INTEGER.test(bare)) return { n: Number(bare.replaceAll(',', '')), integer: true }
  if (DECIMAL.test(bare)) {
    const n = Number(bare.replaceAll(',', ''))
    return Number.isFinite(n) ? { n, integer: false } : null
  }
  return null
}

/**
 * Parses a date to a UTC timestamp. ISO forms are exact; d/m/yyyy is read
 * day first unless the first part cannot be a day (then month first).
 */
export function parseDateish(value: string): number | null {
  const iso = ISO_DATE.exec(value)
  if (iso) {
    // Times without a zone are read as UTC so ranges do not shift with the viewer.
    const t = Date.parse(iso[4] ? `${value.replace(' ', 'T')}${iso[7] ? '' : 'Z'}` : `${value}T00:00:00Z`)
    return Number.isNaN(t) ? null : t
  }
  const slash = SLASH_DATE.exec(value)
  if (slash) {
    let day = Number(slash[1])
    let month = Number(slash[2])
    if (month > 12 && day <= 12) [day, month] = [month, day]
    if (month < 1 || month > 12 || day < 1 || day > 31) return null
    const t = Date.UTC(Number(slash[3]), month - 1, day)
    return new Date(t).getUTCDate() === day ? t : null
  }
  if (NAMED_DATE.test(value)) {
    const t = Date.parse(`${value} UTC`)
    return Number.isNaN(t) ? null : t
  }
  return null
}

export function classify(value: string): Kind {
  const num = parseNumeric(value)
  if (num) return num.integer ? 'integer' : 'decimal'
  if (parseDateish(value) != null) return 'date'
  if (BOOLEAN.test(value)) return 'boolean'
  if (EMAIL.test(value)) return 'email'
  if (URL_LIKE.test(value)) return 'url'
  return 'text'
}

// --- quantiles ---

/** Excel PERCENTILE.INC on an ascending array; p from 0 to 1. */
export function quantileSorted(sorted: ArrayLike<number>, p: number): number {
  const n = sorted.length
  if (!n) return NaN
  const rank = p * (n - 1)
  const lo = Math.floor(rank)
  const hi = Math.min(n - 1, lo + 1)
  return sorted[lo] + (rank - lo) * (sorted[hi] - sorted[lo])
}

export function numericStats(values: Float64Array | number[]): NumericStats | undefined {
  const count = values.length
  if (!count) return undefined
  const sorted = Float64Array.from(values).sort()
  let sum = 0
  for (let i = 0; i < count; i += 1) sum += sorted[i]
  const mean = sum / count
  let sq = 0
  for (let i = 0; i < count; i += 1) sq += (sorted[i] - mean) ** 2
  const q1 = quantileSorted(sorted, 0.25)
  const q3 = quantileSorted(sorted, 0.75)
  const iqr = q3 - q1
  const lowFence = q1 - 1.5 * iqr
  const highFence = q3 + 1.5 * iqr
  let outliers = 0
  const examples: number[] = []
  // Most extreme first: walk in from both ends of the sorted array.
  let lo = 0
  let hi = count - 1
  while (lo <= hi && (sorted[lo] < lowFence || sorted[hi] > highFence)) {
    const lowGap = sorted[lo] < lowFence ? lowFence - sorted[lo] : -1
    const highGap = sorted[hi] > highFence ? sorted[hi] - highFence : -1
    if (highGap >= lowGap) {
      if (examples.length < 5) examples.push(sorted[hi])
      hi -= 1
    } else {
      if (examples.length < 5) examples.push(sorted[lo])
      lo += 1
    }
    outliers += 1
  }
  return {
    count,
    min: sorted[0],
    max: sorted[count - 1],
    mean,
    median: quantileSorted(sorted, 0.5),
    stdev: count > 1 ? Math.sqrt(sq / (count - 1)) : null,
    q1,
    q3,
    iqr,
    lowFence,
    highFence,
    outliers,
    outlierExamples: examples,
  }
}

export function histogram(values: ArrayLike<number>, min: number, max: number, bins = HIST_BINS): number[] {
  const out = new Array<number>(bins).fill(0)
  const span = max - min
  for (let i = 0; i < values.length; i += 1) {
    const at = span > 0 ? Math.min(bins - 1, Math.floor(((values[i] - min) / span) * bins)) : 0
    out[at] += 1
  }
  return out
}

// --- running accumulator ---

class Grow {
  data = new Float64Array(1024)
  length = 0
  push(value: number) {
    if (this.length === this.data.length) {
      const next = new Float64Array(this.data.length * 2)
      next.set(this.data)
      this.data = next
    }
    this.data[this.length] = value
    this.length += 1
  }
  view(): Float64Array {
    return this.data.subarray(0, this.length)
  }
}

type ColumnAcc = {
  nonEmpty: number
  missing: number
  kinds: Record<Kind, number>
  counts: Map<string, number>
  capped: boolean
  numbers: Grow
  dates: Grow
  lenMin: number
  lenMax: number
  lenSum: number
}

function newAcc(): ColumnAcc {
  return {
    nonEmpty: 0,
    missing: 0,
    kinds: { integer: 0, decimal: 0, date: 0, boolean: 0, email: 0, url: 0, text: 0 },
    counts: new Map(),
    capped: false,
    numbers: new Grow(),
    dates: new Grow(),
    lenMin: Infinity,
    lenMax: 0,
    lenSum: 0,
  }
}

export class Profiler {
  private readonly headers: string[]
  private readonly cols: ColumnAcc[]
  private rowCount = 0
  private emptyRows = 0
  private duplicateRows = 0
  private bytes = 0
  private readonly seenRows = new Set<string>()

  constructor(headers: string[]) {
    this.headers = headers
    this.cols = headers.map(newAcc)
    this.bytes = headers.reduce((total, h) => total + h.length + 1, 0)
  }

  add(rows: string[][]): void {
    const width = this.headers.length
    for (const row of rows) {
      this.rowCount += 1
      let filled = false
      for (let c = 0; c < width; c += 1) {
        const raw = row[c] ?? ''
        this.bytes += raw.length + 1
        const value = raw.trim()
        const acc = this.cols[c]
        if (!value) {
          acc.missing += 1
          continue
        }
        filled = true
        acc.nonEmpty += 1
        const hit = acc.counts.get(value)
        if (hit != null) acc.counts.set(value, hit + 1)
        else if (acc.counts.size < UNIQUE_CAP) acc.counts.set(value, 1)
        else acc.capped = true
        const len = value.length
        if (len < acc.lenMin) acc.lenMin = len
        if (len > acc.lenMax) acc.lenMax = len
        acc.lenSum += len
        const kind = classify(value)
        acc.kinds[kind] += 1
        if (kind === 'integer' || kind === 'decimal') acc.numbers.push(parseNumeric(value)?.n ?? 0)
        else if (kind === 'date') acc.dates.push(parseDateish(value) ?? 0)
      }
      if (!filled) {
        this.emptyRows += 1
        continue
      }
      const key = row.length > width ? row.slice(0, width).join('\u0001') : row.join('\u0001')
      if (this.seenRows.has(key)) this.duplicateRows += 1
      else this.seenRows.add(key)
    }
  }

  finish(): Profile {
    const profiles = this.cols.map((acc, index) =>
      finishColumn(this.headers[index] ?? `column${index + 1}`, index, acc),
    )
    return {
      rows: this.rowCount,
      columns: this.headers.length,
      duplicateRows: this.duplicateRows,
      emptyRows: this.emptyRows,
      approxBytes: this.bytes,
      profiles,
    }
  }
}

function pickType(acc: ColumnAcc): { type: ProfileType; confidence: number } {
  const total = acc.nonEmpty
  if (!total) return { type: 'empty', confidence: 0 }
  const k = acc.kinds
  const numeric = k.integer + k.decimal
  const groups: [ProfileType, number][] = [
    [k.decimal ? 'decimal' : 'integer', numeric],
    ['date', k.date],
    ['boolean', k.boolean],
    ['email', k.email],
    ['url', k.url],
    ['text', k.text],
  ]
  groups.sort((a, b) => b[1] - a[1])
  const [type, count] = groups[0]
  const share = count / total
  if (share >= 0.9) return { type, confidence: share }
  return { type: 'mixed', confidence: share }
}

function topValues(counts: Map<string, number>, limit: number): { value: string; count: number }[] {
  const top: { value: string; count: number }[] = []
  for (const [value, count] of counts) {
    if (top.length < limit) {
      top.push({ value, count })
      top.sort((a, b) => b.count - a.count)
    } else if (count > top[limit - 1].count) {
      top[limit - 1] = { value, count }
      top.sort((a, b) => b.count - a.count)
    }
  }
  return top
}

function finishColumn(name: string, index: number, acc: ColumnAcc): ColumnProfile {
  const { type, confidence } = pickType(acc)
  const rows = acc.nonEmpty + acc.missing
  const top = topValues(acc.counts, 5)
  const profile: ColumnProfile = {
    name,
    index,
    type,
    confidence,
    kinds: Object.fromEntries(Object.entries(acc.kinds).filter(([, n]) => n > 0)),
    nonEmpty: acc.nonEmpty,
    missing: acc.missing,
    missingPct: rows ? (acc.missing / rows) * 100 : 0,
    unique: acc.counts.size,
    uniqueCapped: acc.capped,
    top,
    length: {
      min: acc.nonEmpty ? acc.lenMin : 0,
      max: acc.lenMax,
      mean: acc.nonEmpty ? acc.lenSum / acc.nonEmpty : 0,
    },
    chart: null,
  }
  const numbers = acc.numbers.view()
  if ((type === 'integer' || type === 'decimal') && numbers.length) {
    profile.numeric = numericStats(numbers)
    const stats = profile.numeric
    if (stats)
      profile.chart = {
        kind: 'histogram',
        bins: histogram(numbers, stats.min, stats.max),
        min: stats.min,
        max: stats.max,
      }
  }
  const dates = acc.dates.view()
  if (type === 'date' && dates.length) {
    let min = Infinity
    let max = -Infinity
    for (const t of dates) {
      if (t < min) min = t
      if (t > max) max = t
    }
    profile.dates = { min: isoDay(min), max: isoDay(max) }
    profile.chart = { kind: 'histogram', bins: histogram(dates, min, max), min, max, date: true }
  }
  if (!profile.chart && top.length) profile.chart = { kind: 'bars', items: top }
  return profile
}

function isoDay(t: number): string {
  const iso = new Date(t).toISOString()
  return iso.endsWith('T00:00:00.000Z') ? iso.slice(0, 10) : iso.replace('.000Z', 'Z')
}

/** Convenience for tests and small inputs: profile in one go. */
export function profileTable(headers: string[], rows: string[][]): Profile {
  const profiler = new Profiler(headers)
  profiler.add(rows)
  return profiler.finish()
}

// --- export ---

function round(value: number, digits = 4): number {
  return Number.isFinite(value) ? Number(value.toFixed(digits)) : value
}

export function profileToJson(profile: Profile, source = ''): string {
  const columns = profile.profiles.map((col) => ({
    name: col.name,
    type: col.type,
    confidence: round(col.confidence, 3),
    kinds: col.kinds,
    nonEmpty: col.nonEmpty,
    missing: col.missing,
    missingPct: round(col.missingPct, 2),
    unique: col.unique,
    ...(col.uniqueCapped ? { uniqueCapped: true } : {}),
    top: col.top,
    length: { min: col.length.min, max: col.length.max, mean: round(col.length.mean, 2) },
    ...(col.numeric
      ? {
          numeric: {
            ...Object.fromEntries(
              Object.entries(col.numeric).map(([k, v]) => [k, typeof v === 'number' ? round(v, 6) : v]),
            ),
          },
        }
      : {}),
    ...(col.dates ? { dates: col.dates } : {}),
  }))
  return JSON.stringify(
    {
      ...(source ? { source } : {}),
      rows: profile.rows,
      columns: profile.columns,
      duplicateRows: profile.duplicateRows,
      emptyRows: profile.emptyRows,
      approxBytes: profile.approxBytes,
      profile: columns,
    },
    null,
    2,
  )
}

function fmt(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '—'
  return Number.isInteger(value) ? showNumber(value) : showNumber(value, { maximumFractionDigits: 4 })
}

const mdEscape = (value: string) => value.replaceAll('|', '\\|').replace(/\r?\n/g, ' ')

export function profileToMarkdown(profile: Profile, source = 'Data'): string {
  const out: string[] = [
    `# Profile: ${mdEscape(source)}`,
    '',
    `- Rows: ${fmt(profile.rows)}`,
    `- Columns: ${fmt(profile.columns)}`,
    `- Duplicate rows: ${fmt(profile.duplicateRows)}`,
    `- Empty rows: ${fmt(profile.emptyRows)}`,
    `- Approximate size: ${formatBytes(profile.approxBytes)}`,
    '',
    '| Column | Type | Confidence | Missing | Unique |',
    '| --- | --- | ---: | ---: | ---: |',
    ...profile.profiles.map(
      (col) =>
        `| ${mdEscape(col.name)} | ${col.type} | ${Math.round(col.confidence * 100)}% | ${fmt(col.missing)} (${col.missingPct.toFixed(1)}%) | ${fmt(col.unique)}${col.uniqueCapped ? '+' : ''} |`,
    ),
  ]
  for (const col of profile.profiles) {
    out.push('', `## ${mdEscape(col.name)}`, '')
    out.push(`- Type: ${col.type} (${Math.round(col.confidence * 100)}%)`)
    out.push(`- Non-empty: ${fmt(col.nonEmpty)}, missing: ${fmt(col.missing)}, unique: ${fmt(col.unique)}`)
    if (col.numeric) {
      const s = col.numeric
      out.push(
        `- Min ${fmt(s.min)}, max ${fmt(s.max)}, mean ${fmt(s.mean)}, median ${fmt(s.median)}, SD ${fmt(s.stdev)}`,
        `- Q1 ${fmt(s.q1)}, Q3 ${fmt(s.q3)}, IQR ${fmt(s.iqr)}, outliers ${fmt(s.outliers)}${s.outlierExamples.length ? ` (e.g. ${s.outlierExamples.map(fmt).join(', ')})` : ''}`,
      )
    }
    if (col.dates) out.push(`- Range: ${col.dates.min} to ${col.dates.max}`)
    out.push(`- Length: ${col.length.min} to ${col.length.max}, average ${col.length.mean.toFixed(1)}`)
    if (col.top.length)
      out.push(`- Top values: ${col.top.map((t) => `${mdEscape(t.value.slice(0, 60))} (${fmt(t.count)})`).join(', ')}`)
  }
  return `${out.join('\n')}\n`
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let value = bytes / 1024
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  return `${value.toFixed(value < 10 ? 1 : 0)} ${units[unit]}`
}
