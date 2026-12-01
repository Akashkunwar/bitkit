/**
 * RFC 4180 reading and writing for any single-character delimiter, plus the
 * column and clean-up operations the CSV utilities tool offers.
 *
 * `table.ts` stays the shared, forgiving reader for the data tools. This one
 * keeps blank rows, remembers where each record starts, and reports what it
 * had to guess about (an unclosed quote, a quote in the middle of a cell), so
 * the validator can point at real line numbers.
 */

import type { Table } from './table'

export type Delimiter = ',' | ';' | '\t' | '|'
export type QuoteStyle = 'minimal' | 'all'
export type LineEnding = 'lf' | 'crlf'

export const DELIMITER_LABELS: Record<Delimiter, string> = {
  ',': 'Comma',
  ';': 'Semicolon',
  '\t': 'Tab',
  '|': 'Pipe',
}

export type ParseNote =
  | { kind: 'unclosed-quote'; line: number }
  | { kind: 'stray-quote'; line: number; record: number }
  | { kind: 'text-after-quote'; line: number; record: number }

export type Parsed = {
  rows: string[][]
  /** 1-based line on which each record starts, parallel to `rows`. */
  lines: number[]
  /** The text began with a UTF-8 byte order mark (removed from the first cell). */
  bom: boolean
  /** Line endings seen between records, outside quotes. */
  eol: 'lf' | 'crlf' | 'cr' | 'mixed' | 'none'
  notes: ParseNote[]
}

const BOM = '\uFEFF'

/**
 * Parses delimited text. Quoted cells may hold the delimiter, doubled quotes
 * and line breaks. A final line break does not create an empty last record;
 * blank lines elsewhere come back as a record with one empty cell.
 */
export function parseDelimited(input: string, delimiter: string = ','): Parsed {
  const bom = input.startsWith(BOM)
  const text = bom ? input.slice(1) : input
  const rows: string[][] = []
  const lines: number[] = []
  const notes: ParseNote[] = []
  let lf = 0
  let crlf = 0
  let cr = 0

  const n = text.length
  let i = 0
  let line = 1
  let row: string[] = []
  let rowLine = 1

  const endRow = () => {
    rows.push(row)
    lines.push(rowLine)
    row = []
  }

  if (n === 0) return { rows, lines, bom, eol: 'none', notes }

  for (;;) {
    // Start of a cell.
    if (text[i] === '"') {
      const openLine = line
      let cell = ''
      let j = i + 1
      let closed = false
      for (;;) {
        const q = text.indexOf('"', j)
        if (q === -1) {
          cell += text.slice(j)
          line += countBreaks(text, j, n)
          j = n
          break
        }
        cell += text.slice(j, q)
        line += countBreaks(text, j, q)
        if (text[q + 1] === '"') {
          cell += '"'
          j = q + 2
          continue
        }
        j = q + 1
        closed = true
        break
      }
      if (!closed) {
        notes.push({ kind: 'unclosed-quote', line: openLine })
        row.push(cell)
        endRow()
        break
      }
      // Anything between the closing quote and the next delimiter is kept,
      // as spreadsheets do, but noted.
      let k = j
      while (k < n && text[k] !== delimiter && text[k] !== '\n' && text[k] !== '\r') k += 1
      if (k > j) {
        notes.push({ kind: 'text-after-quote', line, record: rows.length + 1 })
        cell += text.slice(j, k)
      }
      row.push(cell)
      i = k
    } else {
      let k = i
      while (k < n) {
        const ch = text[k]
        if (ch === delimiter || ch === '\n' || ch === '\r') break
        k += 1
      }
      const cell = text.slice(i, k)
      if (cell.includes('"')) notes.push({ kind: 'stray-quote', line, record: rows.length + 1 })
      row.push(cell)
      i = k
    }

    // After a cell: delimiter, line break or end.
    if (i >= n) {
      endRow()
      break
    }
    const ch = text[i]
    if (ch === delimiter) {
      i += 1
      if (i >= n) {
        row.push('')
        endRow()
        break
      }
      continue
    }
    if (ch === '\r' && text[i + 1] === '\n') {
      crlf += 1
      i += 2
    } else if (ch === '\r') {
      cr += 1
      i += 1
    } else {
      lf += 1
      i += 1
    }
    line += 1
    endRow()
    rowLine = line
    if (i >= n) break
  }

  const kinds = [lf && 'lf', crlf && 'crlf', cr && 'cr'].filter(Boolean) as ('lf' | 'crlf' | 'cr')[]
  const eol = kinds.length === 0 ? 'none' : kinds.length > 1 ? 'mixed' : kinds[0]
  return { rows, lines, bom, eol, notes }
}

function countBreaks(text: string, from: number, to: number): number {
  let count = 0
  for (let i = from; i < to; i += 1) {
    const ch = text.charCodeAt(i)
    if (ch === 10) count += 1
    else if (ch === 13 && text.charCodeAt(i + 1) !== 10) count += 1
  }
  return count
}

export type SerializeOptions = {
  delimiter?: string
  quote?: QuoteStyle
  eol?: LineEnding
  bom?: boolean
}

export function quoteCell(value: string, delimiter: string, style: QuoteStyle = 'minimal'): string {
  const needs =
    style === 'all' ||
    value.includes(delimiter) ||
    value.includes('"') ||
    value.includes('\n') ||
    value.includes('\r') ||
    // A leading BOM in a cell is easy for other readers to strip by mistake.
    value.startsWith(BOM)
  return needs ? `"${value.replaceAll('"', '""')}"` : value
}

/** Writes rows back out. Every row ends with the line ending, as RFC 4180 allows. */
export function serializeDelimited(rows: string[][], options: SerializeOptions = {}): string {
  const delimiter = options.delimiter ?? ','
  const quote = options.quote ?? 'minimal'
  const eol = options.eol === 'crlf' ? '\r\n' : '\n'
  const body = rows.map((row) => row.map((cell) => quoteCell(cell, delimiter, quote)).join(delimiter) + eol).join('')
  return (options.bom ? BOM : '') + body
}

/** Splits parsed rows into a header and padded body rows. */
export function toTable(rows: string[][]): Table {
  if (!rows.length) return { headers: [], rows: [] }
  const width = rows.reduce((max, row) => Math.max(max, row.length), 0)
  const pad = (row: string[]) => (row.length < width ? [...row, ...Array<string>(width - row.length).fill('')] : row)
  return { headers: pad(rows[0]), rows: rows.slice(1).map(pad) }
}

export function fromTable(table: Table): string[][] {
  return [table.headers, ...table.rows]
}

// --- split and merge ---

export type SplitOptions = {
  column: number
  separator: string
  regex?: boolean
  /** How many new columns. The last one keeps the unsplit remainder. */
  parts: number
  names?: string[]
  keepOriginal?: boolean
  trim?: boolean
}

/** Splits `value` at most `parts - 1` times. Throws on an invalid pattern. */
export function splitValue(value: string, separator: string, parts: number, regex = false): string[] {
  const count = Math.max(1, Math.floor(parts))
  const out: string[] = []
  if (!separator) return [value, ...Array<string>(count - 1).fill('')]
  if (!regex) {
    let rest = value
    while (out.length < count - 1) {
      const at = rest.indexOf(separator)
      if (at === -1) break
      out.push(rest.slice(0, at))
      rest = rest.slice(at + separator.length)
    }
    out.push(rest)
  } else {
    const pattern = new RegExp(separator, 'gu')
    let start = 0
    for (const match of value.matchAll(pattern)) {
      if (out.length >= count - 1) break
      const at = match.index ?? 0
      // An empty match would split between every character; skip it.
      if (!match[0].length) continue
      out.push(value.slice(start, at))
      start = at + match[0].length
    }
    out.push(value.slice(start))
  }
  while (out.length < count) out.push('')
  return out
}

export function splitColumn(table: Table, options: SplitOptions): Table {
  const { column, parts } = options
  if (column < 0 || column >= table.headers.length) throw new Error('Choose a column to split.')
  const count = Math.max(2, Math.min(50, Math.floor(parts)))
  const base = table.headers[column] || `column${column + 1}`
  const names = Array.from({ length: count }, (_, i) => options.names?.[i]?.trim() || `${base}_${i + 1}`)
  const cut = (value: string) => {
    const pieces = splitValue(value, options.separator, count, options.regex)
    return options.trim ? pieces.map((piece) => piece.trim()) : pieces
  }
  const keep = options.keepOriginal ?? true
  const place = <T>(row: T[], added: T[]): T[] => {
    const before = row.slice(0, keep ? column + 1 : column)
    return [...before, ...added, ...row.slice(column + 1)]
  }
  return {
    headers: place(table.headers, names),
    rows: table.rows.map((row) => place(row, cut(row[column] ?? ''))),
  }
}

export type MergeOptions = {
  columns: number[]
  separator: string
  name: string
  keepOriginals?: boolean
  /** Leave empty cells out instead of writing doubled separators. */
  skipEmpty?: boolean
}

export function mergeColumns(table: Table, options: MergeOptions): Table {
  const columns = options.columns.filter((c) => c >= 0 && c < table.headers.length)
  if (columns.length < 2) throw new Error('Pick at least two columns to merge.')
  const join = (row: string[]) => {
    const values = columns.map((c) => row[c] ?? '')
    return (options.skipEmpty ? values.filter((value) => value.trim()) : values).join(options.separator)
  }
  const name = options.name.trim() || 'merged'
  if (options.keepOriginals ?? true) {
    return { headers: [...table.headers, name], rows: table.rows.map((row) => [...row, join(row)]) }
  }
  // The merged column takes the place of the first column picked.
  const first = Math.min(...columns)
  const drop = new Set(columns)
  const rebuild = <T>(row: T[], merged: T): T[] => {
    const out: T[] = []
    row.forEach((cell, i) => {
      if (i === first) out.push(merged)
      if (!drop.has(i)) out.push(cell)
    })
    return out
  }
  return { headers: rebuild(table.headers, name), rows: table.rows.map((row) => rebuild(row, join(row))) }
}

// --- tidy ---

export type TidyOptions = {
  trim?: boolean
  collapseSpaces?: boolean
  dropEmptyRows?: boolean
  dedupe?: boolean
}

export type TidyResult = { rows: string[][]; trimmed: number; emptyRemoved: number; duplicatesRemoved: number }

/** Cleans every row, header included. Dedupe compares body rows only. */
export function tidyRows(rows: string[][], options: TidyOptions): TidyResult {
  let trimmed = 0
  const clean = (cell: string) => {
    let next = cell
    if (options.trim) next = next.trim()
    if (options.collapseSpaces) next = next.replace(/[ \t\u00a0]+/g, ' ')
    if (next !== cell) trimmed += 1
    return next
  }
  const out: string[][] = []
  const seen = new Set<string>()
  let emptyRemoved = 0
  let duplicatesRemoved = 0
  rows.forEach((row, index) => {
    const cells = row.map(clean)
    if (options.dropEmptyRows && cells.every((cell) => !cell.trim())) {
      emptyRemoved += 1
      return
    }
    if (options.dedupe && index > 0) {
      const key = cells.join('\u0001')
      if (seen.has(key)) {
        duplicatesRemoved += 1
        return
      }
      seen.add(key)
    }
    out.push(cells)
  })
  return { rows: out, trimmed, emptyRemoved, duplicatesRemoved }
}

// --- validate ---

export type IssueKind =
  | 'ragged'
  | 'empty-header'
  | 'duplicate-header'
  | 'unclosed-quote'
  | 'stray-quote'
  | 'text-after-quote'
  | 'bom'
  | 'stray-bom'
  | 'mixed-eol'
  | 'type'

export type Issue = { kind: IssueKind; line: number | null; message: string }

export type Validation = {
  issues: Issue[]
  total: number
  counts: Partial<Record<IssueKind, number>>
  records: number
  columns: number
}

const NUMERIC = /^[-+]?(?:\d{1,3}(?:,\d{3})+|\d+)?(?:\.\d+)?(?:[eE][-+]?\d+)?$/
const ISO_DATE = /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/
const BOOL = /^(?:true|false|yes|no)$/i

function kindOf(value: string): 'number' | 'date' | 'boolean' | 'text' {
  if (/\d/.test(value) && NUMERIC.test(value)) return 'number'
  if (ISO_DATE.test(value)) return 'date'
  if (BOOL.test(value)) return 'boolean'
  return 'text'
}

/** Finds structural problems, then per-column type outliers. Lists up to `limit` issues. */
export function validateDelimited(input: string, delimiter: string = ',', limit = 100): Validation {
  const parsed = parseDelimited(input, delimiter)
  const issues: Issue[] = []
  const counts: Partial<Record<IssueKind, number>> = {}
  let total = 0
  const add = (kind: IssueKind, line: number | null, message: string) => {
    total += 1
    counts[kind] = (counts[kind] ?? 0) + 1
    if (issues.length < limit) issues.push({ kind, line, message })
  }

  if (parsed.bom) add('bom', 1, 'The file starts with a UTF-8 byte order mark. Excel likes it; some tools do not.')
  if (parsed.eol === 'mixed') add('mixed-eol', null, 'Line endings are mixed (LF and CRLF).')

  for (const note of parsed.notes) {
    if (note.kind === 'unclosed-quote')
      add(
        'unclosed-quote',
        note.line,
        `A quote opened on line ${note.line} never closes, so the rest of the file is one cell.`,
      )
    else if (note.kind === 'stray-quote')
      add('stray-quote', note.line, `Record ${note.record} has a quote inside an unquoted cell.`)
    else add('text-after-quote', note.line, `Record ${note.record} has text after a closing quote.`)
  }

  const [header = [], ...body] = parsed.rows
  const width = header.length
  const seen = new Map<string, number>()
  header.forEach((name, i) => {
    const clean = name.trim()
    if (!clean) add('empty-header', 1, `Column ${i + 1} has no header.`)
    else {
      const first = seen.get(clean.toLowerCase())
      if (first != null) add('duplicate-header', 1, `Header “${clean}” repeats columns ${first + 1} and ${i + 1}.`)
      else seen.set(clean.toLowerCase(), i)
    }
  })

  body.forEach((row, index) => {
    const line = parsed.lines[index + 1]
    const blank = row.length === 1 && row[0] === ''
    if (!blank && row.length !== width)
      add('ragged', line, `Line ${line}: expected ${width} columns, found ${row.length}.`)
    for (const cell of row) {
      if (cell.includes(BOM)) {
        add('stray-bom', line, `Line ${line}: a byte order mark sits inside a cell.`)
        break
      }
    }
  })
  if (header.some((cell) => cell.includes(BOM))) add('stray-bom', 1, 'A byte order mark sits inside the header row.')

  // Type consistency: a column that is mostly one type but has a few others.
  for (let c = 0; c < width; c += 1) {
    const tally = { number: 0, date: 0, boolean: 0, text: 0 }
    const odd: { line: number; value: string; kind: string }[] = []
    let filled = 0
    body.forEach((row) => {
      const value = (row[c] ?? '').trim()
      if (!value) return
      filled += 1
      tally[kindOf(value)] += 1
    })
    if (filled < 4) continue
    const [main, mainCount] = (Object.entries(tally) as [keyof typeof tally, number][]).sort((a, b) => b[1] - a[1])[0]
    if (main === 'text' || mainCount === filled || mainCount / filled < 0.8) continue
    body.forEach((row, index) => {
      const value = (row[c] ?? '').trim()
      if (value && kindOf(value) !== main && odd.length < 3)
        odd.push({ line: parsed.lines[index + 1], value, kind: kindOf(value) })
    })
    const name = header[c]?.trim() || `Column ${c + 1}`
    const examples = odd.map((item) => `“${item.value}” on line ${item.line}`).join(', ')
    add(
      'type',
      odd[0]?.line ?? null,
      `${name} is mostly ${main} but ${filled - mainCount} value${filled - mainCount === 1 ? '' : 's'} differ: ${examples}.`,
    )
  }

  return { issues, total, counts, records: body.length, columns: width }
}
