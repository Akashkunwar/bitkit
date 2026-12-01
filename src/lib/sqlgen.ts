import { detectDelimiter, tableFromCsv } from './table'

/** SQL INSERT and CREATE TABLE generation from CSV or JSON rows, plus an IN-list builder. */

export type Dialect = 'postgres' | 'mysql' | 'sqlite' | 'sqlserver'

export const DIALECTS: { id: Dialect; label: string }[] = [
  { id: 'postgres', label: 'PostgreSQL' },
  { id: 'mysql', label: 'MySQL' },
  { id: 'sqlite', label: 'SQLite' },
  { id: 'sqlserver', label: 'SQL Server' },
]

export type Cell = string | number | boolean | null | Record<string, unknown> | unknown[]

export type SqlData = { columns: string[]; rows: Cell[][]; source: 'csv' | 'json' }

export type ColumnKind = 'integer' | 'bigint' | 'decimal' | 'float' | 'boolean' | 'date' | 'timestamp' | 'json' | 'text'

export type ColumnInfo = {
  name: string
  kind: ColumnKind
  nullable: boolean
  maxLength: number
  precision: number
  scale: number
  zone: boolean
}

/** Reads CSV (any common delimiter) or a JSON array of objects. */
export function readSqlData(text: string): SqlData {
  const trimmed = text.trim()
  if (!trimmed) throw new Error('Paste CSV or a JSON array of objects.')
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    let parsed: unknown
    try {
      parsed = JSON.parse(trimmed)
    } catch {
      throw new Error('That looks like JSON but does not parse.')
    }
    const list = Array.isArray(parsed) ? parsed : [parsed]
    const objects = list.filter(
      (row): row is Record<string, unknown> => row !== null && typeof row === 'object' && !Array.isArray(row),
    )
    if (!objects.length) throw new Error('The JSON should be an array of objects.')
    const columns = [...new Set(objects.flatMap((row) => Object.keys(row)))]
    const rows = objects.map((row) =>
      columns.map((key) => {
        const value = row[key]
        return value === undefined ? null : (value as Cell)
      }),
    )
    return { columns, rows, source: 'json' }
  }
  const table = tableFromCsv(trimmed, detectDelimiter(trimmed))
  if (!table.headers.length) throw new Error('The CSV needs a header row.')
  return { columns: table.headers, rows: table.rows, source: 'csv' }
}

/* ---------------------------------------------------------------- quoting */

/** Quotes an identifier for the dialect. A dotted name is treated as schema.table. */
export function quoteIdent(name: string, dialect: Dialect, dotted = false): string {
  const parts = dotted ? name.split('.') : [name]
  return parts
    .map((part) => {
      if (dialect === 'mysql') return `\`${part.replace(/`/g, '``')}\``
      if (dialect === 'sqlserver') return `[${part.replace(/]/g, ']]')}]`
      return `"${part.replace(/"/g, '""')}"`
    })
    .join('.')
}

/** Quotes a string literal for the dialect. */
export function quoteString(value: string, dialect: Dialect): string {
  // MySQL treats backslash as an escape inside literals unless NO_BACKSLASH_ESCAPES is set.
  const escaped = dialect === 'mysql' ? value.replace(/\\/g, '\\\\') : value
  const body = escaped.replace(/'/g, "''")
  // eslint-disable-next-line no-control-regex
  const unicode = /[^\x00-\x7f]/.test(value)
  return dialect === 'sqlserver' && unicode ? `N'${body}'` : `'${body}'`
}

/* ---------------------------------------------------------------- inference */

const INT_RE = /^-?(0|[1-9]\d*)$/
const DEC_RE = /^-?(0|[1-9]\d*)\.(\d+)$/
const FLOAT_RE = /^-?(0|[1-9]\d*)(\.\d+)?[eE][+-]?\d+$/
const BOOL_RE = /^(true|false)$/i
const DATE_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/
const TS_RE =
  /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])[T ]([01]\d|2[0-3]):[0-5]\d(:[0-5]\d(\.\d{1,9})?)?(Z|[+-]\d{2}:?\d{2})?$/

const INT32_MAX = 2147483647

function isEmpty(cell: Cell): boolean {
  return cell === null || cell === ''
}

type Kinds = Set<ColumnKind>

function cellKind(cell: Cell, info: { precisionInt: number; scale: number; zone: boolean }): ColumnKind {
  if (typeof cell === 'boolean') return 'boolean'
  if (typeof cell === 'number') {
    if (Number.isInteger(cell)) return Math.abs(cell) > INT32_MAX ? 'bigint' : 'integer'
    const [int, frac = ''] = String(Math.abs(cell)).split('.')
    if (String(cell).includes('e')) return 'float'
    info.precisionInt = Math.max(info.precisionInt, int.length)
    info.scale = Math.max(info.scale, frac.length)
    return 'decimal'
  }
  if (cell !== null && typeof cell === 'object') return 'json'
  const text = String(cell).trim()
  if (INT_RE.test(text)) {
    if (text.replace('-', '').length > 18) return 'text'
    return Math.abs(Number(text)) > INT32_MAX ? 'bigint' : 'integer'
  }
  const dec = DEC_RE.exec(text)
  if (dec) {
    info.precisionInt = Math.max(info.precisionInt, dec[1].length)
    info.scale = Math.max(info.scale, dec[2].length)
    return 'decimal'
  }
  if (FLOAT_RE.test(text)) return 'float'
  if (BOOL_RE.test(text)) return 'boolean'
  if (DATE_RE.test(text)) return 'date'
  const ts = TS_RE.exec(text)
  if (ts) {
    if (ts[6]) info.zone = true
    return 'timestamp'
  }
  return 'text'
}

function mergeKinds(kinds: Kinds): ColumnKind {
  if (!kinds.size) return 'text'
  if (kinds.size === 1) return [...kinds][0]
  const numeric: ColumnKind[] = ['integer', 'bigint', 'decimal', 'float']
  if ([...kinds].every((kind) => numeric.includes(kind))) {
    if (kinds.has('float')) return 'float'
    if (kinds.has('decimal')) return 'decimal'
    return 'bigint'
  }
  if ([...kinds].every((kind) => kind === 'date' || kind === 'timestamp')) return 'timestamp'
  return 'text'
}

/** Works out a column type for each column from its non-empty values. */
export function inferColumns(data: SqlData): ColumnInfo[] {
  return data.columns.map((name, index) => {
    const kinds: Kinds = new Set()
    const info = { precisionInt: 1, scale: 0, zone: false }
    let nullable = false
    let maxLength = 0
    for (const row of data.rows) {
      const cell = row[index] ?? null
      if (isEmpty(cell)) {
        nullable = true
        continue
      }
      kinds.add(cellKind(cell, info))
      const text = typeof cell === 'object' ? JSON.stringify(cell) : String(cell)
      maxLength = Math.max(maxLength, [...text].length)
    }
    const kind = mergeKinds(kinds)
    if (kind === 'decimal') {
      // Integers in a decimal column still need room for their whole digits.
      for (const row of data.rows) {
        const cell = row[index]
        const text = typeof cell === 'number' || typeof cell === 'string' ? String(cell).trim() : ''
        if (INT_RE.test(text)) info.precisionInt = Math.max(info.precisionInt, text.replace('-', '').length)
      }
    }
    return {
      name,
      kind,
      nullable: nullable || !data.rows.length,
      maxLength,
      precision: Math.min(38, info.precisionInt + info.scale),
      scale: info.scale,
      zone: info.zone,
    }
  })
}

/** The SQL type name for a column in a dialect. */
export function sqlType(column: ColumnInfo, dialect: Dialect): string {
  const { kind } = column
  switch (kind) {
    case 'integer':
      return dialect === 'mysql' || dialect === 'sqlserver' ? 'INT' : 'INTEGER'
    case 'bigint':
      return dialect === 'sqlite' ? 'INTEGER' : 'BIGINT'
    case 'decimal':
      if (dialect === 'sqlite') return 'REAL'
      return `${dialect === 'postgres' ? 'NUMERIC' : 'DECIMAL'}(${Math.max(column.precision, column.scale + 1)}, ${column.scale})`
    case 'float':
      if (dialect === 'postgres') return 'DOUBLE PRECISION'
      if (dialect === 'mysql') return 'DOUBLE'
      if (dialect === 'sqlserver') return 'FLOAT'
      return 'REAL'
    case 'boolean':
      if (dialect === 'sqlserver') return 'BIT'
      if (dialect === 'sqlite') return 'INTEGER'
      return 'BOOLEAN'
    case 'date':
      return dialect === 'sqlite' ? 'TEXT' : 'DATE'
    case 'timestamp':
      if (dialect === 'postgres') return column.zone ? 'TIMESTAMPTZ' : 'TIMESTAMP'
      if (dialect === 'mysql') return 'DATETIME'
      if (dialect === 'sqlserver') return column.zone ? 'DATETIMEOFFSET' : 'DATETIME2'
      return 'TEXT'
    case 'json':
      if (dialect === 'postgres') return 'JSONB'
      if (dialect === 'mysql') return 'JSON'
      if (dialect === 'sqlserver') return 'NVARCHAR(MAX)'
      return 'TEXT'
    case 'text': {
      const fits = column.maxLength <= 255
      if (dialect === 'postgres' || dialect === 'sqlite') return 'TEXT'
      if (dialect === 'mysql') return fits ? 'VARCHAR(255)' : 'TEXT'
      return fits ? 'NVARCHAR(255)' : 'NVARCHAR(MAX)'
    }
  }
}

/* ---------------------------------------------------------------- statements */

export type InsertOptions = {
  table: string
  dialect: Dialect
  emptyAsNull: boolean
  rowsPerStatement: number
  createTable: boolean
}

function literal(cell: Cell, column: ColumnInfo, options: InsertOptions): string {
  const { dialect } = options
  if (cell === null) return 'NULL'
  if (cell === '') {
    // An empty cell in a number, date, or boolean column has no other sensible value.
    return options.emptyAsNull || column.kind !== 'text' ? 'NULL' : quoteString('', dialect)
  }
  if (typeof cell === 'object') return quoteString(JSON.stringify(cell), dialect)
  const numeric =
    column.kind === 'integer' || column.kind === 'bigint' || column.kind === 'decimal' || column.kind === 'float'
  if (typeof cell === 'number') {
    if (!Number.isFinite(cell)) return 'NULL'
    return numeric || column.kind === 'json' ? String(cell) : quoteString(String(cell), dialect)
  }
  if (column.kind === 'boolean') {
    const truthy = cell === true || String(cell).toLowerCase() === 'true'
    if (dialect === 'sqlite' || dialect === 'sqlserver') return truthy ? '1' : '0'
    return truthy ? 'TRUE' : 'FALSE'
  }
  if (typeof cell === 'boolean') return quoteString(String(cell), dialect)
  if (numeric) return cell.trim()
  return quoteString(cell, dialect)
}

/** CREATE TABLE for the inferred columns. */
export function createTableSql(columns: ColumnInfo[], options: InsertOptions): string {
  const lines = columns.map(
    (column) =>
      `  ${quoteIdent(column.name, options.dialect)} ${sqlType(column, options.dialect)}${column.nullable ? '' : ' NOT NULL'}`,
  )
  return `CREATE TABLE ${quoteIdent(options.table, options.dialect, true)} (\n${lines.join(',\n')}\n);`
}

/** SQL Server caps a VALUES list at 1,000 rows. */
export const SQLSERVER_MAX_ROWS = 1000

/** INSERT statements, optionally preceded by CREATE TABLE. */
export function insertSql(data: SqlData, options: InsertOptions): string {
  const table = options.table.trim() || 'my_table'
  const opts = { ...options, table }
  const columns = inferColumns(data)
  const head = `INSERT INTO ${quoteIdent(table, opts.dialect, true)} (${columns.map((c) => quoteIdent(c.name, opts.dialect)).join(', ')}) VALUES`
  let per = Math.max(1, Math.floor(opts.rowsPerStatement) || 1)
  if (opts.dialect === 'sqlserver') per = Math.min(per, SQLSERVER_MAX_ROWS)
  const statements: string[] = []
  if (opts.createTable) statements.push(createTableSql(columns, opts))
  const tuple = (row: Cell[]) => `(${columns.map((column, i) => literal(row[i] ?? null, column, opts)).join(', ')})`
  for (let start = 0; start < data.rows.length; start += per) {
    const chunk = data.rows.slice(start, start + per)
    if (per === 1) statements.push(`${head} ${tuple(chunk[0])};`)
    else statements.push(`${head}\n${chunk.map((row) => `  ${tuple(row)}`).join(',\n')};`)
  }
  return statements.join('\n\n')
}

/* ---------------------------------------------------------------- IN clause */

export type InOptions = {
  column: string
  quote: 'auto' | 'always' | 'never'
  dedupe: boolean
  chunk: number
  dialect: Dialect
}

export type InResult = { sql: string; count: number; duplicates: number; chunks: number; quoted: boolean }

/** Splits a pasted list on new lines, commas, tabs, or semicolons. */
export function splitList(text: string): string[] {
  return text
    .split(/[\n,;\t]+/)
    .map((item) => item.trim().replace(/^(['"])(.*)\1$/, '$2'))
    .filter(Boolean)
}

/** Builds `column IN (…)` lists, chunked so each list stays under a size limit. */
export function inClause(text: string, options: InOptions): InResult {
  const items = splitList(text)
  let values = items
  let duplicates = 0
  if (options.dedupe) {
    values = [...new Set(items)]
    duplicates = items.length - values.length
  }
  const allNumeric = values.length > 0 && values.every((value) => /^-?\d+(\.\d+)?$/.test(value))
  const quoted = options.quote === 'always' || (options.quote === 'auto' && !allNumeric)
  const rendered = values.map((value) => (quoted ? quoteString(value, options.dialect) : value))
  const size = Math.max(1, Math.floor(options.chunk) || 1000)
  const groups: string[][] = []
  for (let i = 0; i < rendered.length; i += size) groups.push(rendered.slice(i, i + size))
  const column = options.column.trim()
  const ident = column ? quoteIdent(column, options.dialect, true) : ''
  const lists = groups.map((group) => `(${group.join(', ')})`)
  let sql = ''
  if (!lists.length) sql = ''
  else if (!ident) sql = lists.join('\n\n')
  else if (lists.length === 1) sql = `${ident} IN ${lists[0]}`
  else sql = `(\n  ${lists.map((list) => `${ident} IN ${list}`).join('\n  OR ')}\n)`
  return { sql, count: values.length, duplicates, chunks: groups.length, quoted }
}
