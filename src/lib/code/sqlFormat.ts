/**
 * Lays SQL out with sql-formatter, which knows each database's quotes and
 * comments. Databases disagree on those (a # starts a comment in MySQL only, a
 * backslash escapes a quote in some), so the result is also checked against the
 * original, and a query that can be read two ways is handed back as a question.
 */
import { CodeError, SQL_DIALECTS, type CodeErrorInfo, type SqlDialect } from './types'

/** Words that are always SQL and never a column, so writing them in capitals cannot rename anything. */
const RESERVED = new Set(
  (
    'select from where and or not null as on in is like between join inner left right outer cross order group by having ' +
    'union all distinct insert into values update set delete create table alter drop case when then else asc desc ' +
    'exists with primary foreign references unique default check'
  ).split(' '),
)
/** Clauses only when they stand alone on a line with their contents set further in. Elsewhere they may be names. */
const CLAUSE = /^(\s*)(?:limit|offset|fetch|returning|except|intersect|window|qualify)$/i
const DDL =
  /^\s*(?:create|drop|alter)(?:\s+or\s+replace)?(?:\s+(?:temp|temporary|unique|materialized))*\s+(?:table|view|index|database|schema|procedure|function|trigger|sequence)(?:\s+if(?:\s+not)?\s+exists)?\b/i
const JOIN = /^\s*(?:natural\s+)?(?:full|left|right)?(?:\s+outer)?\s+join\b/i

/** Pieces other tools put in SQL: Jinja and dbt, JavaScript, Python and MyBatis placeholders. */
const PLACEHOLDERS = [
  { regex: String.raw`\{\{[\s\S]*?\}\}` },
  { regex: String.raw`\{%[\s\S]*?%\}` },
  { regex: String.raw`[$#]\{[^}]*\}` },
  { regex: String.raw`%\(\w+\)s` },
  { regex: String.raw`%s\b` },
]
/** "@id" is a placeholder in every .NET program. The engine knows it for each database but this one. */
const POSTGRES_PLACEHOLDERS = [...PLACEHOLDERS, { regex: String.raw`@[A-Za-z_]\w*` }]

const squeeze = (sql: string) => sql.replace(/\s+/g, '').toLowerCase()

type Reading = { backslash: boolean; hash: boolean }

/** Every quoted text and comment under one reading of the rules, or null when a quote never closes. */
export function sqlLiterals(sql: string, { backslash, hash }: Reading): string[] | null {
  const found: string[] = []
  let i = 0
  while (i < sql.length) {
    const ch = sql[i]
    const pair = sql.slice(i, i + 2)
    if (pair === '--' || (hash && ch === '#')) {
      const end = sql.indexOf('\n', i)
      const stop = end < 0 ? sql.length : end
      found.push(sql.slice(i, stop).trim())
      i = stop
    } else if (pair === '/*') {
      const end = sql.indexOf('*/', i + 2)
      if (end < 0) return null
      found.push(squeeze(sql.slice(i, end)))
      i = end + 2
    } else if (ch === "'" || ch === '"' || ch === '`') {
      let end = i + 1
      while (end < sql.length && sql[end] !== ch) end += backslash && ch !== '`' && sql[end] === '\\' ? 2 : 1
      if (end >= sql.length) return null
      found.push(sql.slice(i, end + 1))
      i = end + 1
    } else {
      const tag = ch === '$' ? sql.slice(i).match(/^\$\w*\$/)?.[0] : undefined
      const end = tag ? sql.indexOf(tag, i + tag.length) : -1
      if (tag && end >= 0) {
        found.push(sql.slice(i, end))
        i = end + tag.length
      } else i += 1
    }
  }
  return found
}

const sameList = (a: string[], b: string[]) => a.length === b.length && a.every((item, index) => item === b[index])

/** "#name" after FROM or INTO is a temporary table in SQL Server, and "#>" is a JSON operator in PostgreSQL. */
const TEMP_TABLE = /\b(?:from|join|into|table|update|exists)\s+#{1,2}\w/i
const HASH_COMMENT = /#(?![>\-#{])/

/** Lines that end a batch or a script block in SQL Server and Oracle, and only work on a line of their own. */
const GO_LINE = /^[ \t]*go(?:[ \t]+\d+)?[ \t]*;?[ \t]*$/im
const SLASH_LINE = /^[ \t]*\/[ \t]*$/m
/** Everything up to the new mark is one statement, which no reading of the SQL itself can see. */
const DELIMITER_LINE = /^[ \t]*delimiter[ \t]+[^\w\s]+[ \t]*$/im

const linesLike = (sql: string, line: RegExp) => sql.match(new RegExp(line, 'gim'))?.length ?? 0
const keepsOwnLines = (before: string, after: string) =>
  [GO_LINE, SLASH_LINE].every((line) => linesLike(before, line) === linesLike(after, line))

/** Signs that mean something else once a space comes between them: "=>", "::", "+=". */
const PAIRS = new Set(
  '=> -> :: := != <> <= >= || && << >> ** // ~* !~ ~~ @@ @> #> #- ?| ?& == ^= += -= *= /= %= &= |='.split(' '),
)
const TEXT_PREFIX = /(?:^|[^\w@#$.])(?:e|n|b|x|r|q|nq|br|rb|u&)$/i

/** Whether a new space between two signs that stood together changes what they are: E'…', @id and => . */
function mayPart(before: string, after: string): boolean {
  const left = before.slice(-1)
  const right = after[0]
  if (PAIRS.has(left + right)) return false
  if (right === "'" || right === '"') return !TEXT_PREFIX.test(before)
  // "a:b" and "a#b" have a sign between two values. "@id" and ":id" are one name.
  return !(/[@:$#]/.test(left) && /[\p{L}\w]/u.test(right) && !/[\p{L}\w)\]'"`]$/u.test(before.slice(0, -1)))
}

/** True when some reading of the SQL would see its quoted text or comments changed by the new layout. */
function readsTwoWays(before: string, after: string): boolean {
  const hashes = HASH_COMMENT.test(before) && !TEMP_TABLE.test(before) ? [false, true] : [false]
  return [false, true].some((backslash) =>
    hashes.some((hash) => {
      const original = sqlLiterals(before, { backslash, hash })
      if (!original) return false
      const result = sqlLiterals(after, { backslash, hash })
      return !result || !sameList(original, result)
    }),
  )
}

function likelyOrder(sql: string): SqlDialect[] {
  const first: SqlDialect[] = []
  if (TEMP_TABLE.test(sql) || GO_LINE.test(sql) || /@@\w|\btop\s*\(?\d|(?:^|[\s,.(])\[[a-z_][^\]\n]*\]/i.test(sql))
    first.push('transactsql')
  if (/`/.test(sql) || (HASH_COMMENT.test(sql) && !TEMP_TABLE.test(sql))) first.push('mysql')
  if (/::|\$\w*\$|->|#>|\bilike\b|\breturning\b|\bcreate\s+or\s+replace\b|\bif\s+(?:not\s+)?exists\b/i.test(sql))
    first.push('postgresql')
  return [...new Set([...first, ...SQL_DIALECTS.map((item) => item.value)])]
}

async function layOut(sql: string, language: SqlDialect): Promise<string> {
  const { format } = await import('./codeEngineSql')
  return format(sql, {
    language,
    keywordCase: 'upper',
    paramTypes: {
      custom: language === 'postgresql' ? POSTGRES_PLACEHOLDERS : PLACEHOLDERS,
      ...(language === 'sql' ? { named: [':', '@', '$'] } : {}),
    },
  })
}

type Layout = { plain: string; upper: string }

/**
 * The new layout with every letter as it was typed, and again with keywords in
 * capitals. It is null if anything but spacing and capitals differs from the
 * original, or if a new space splits something that has to stay together.
 */
function asTyped(source: string, laidOut: string): Layout | null {
  let typed = ''
  /** Places in `typed` that had no space before them. */
  const joined = new Set<number>()
  for (const part of source.split(/\s+/)) {
    for (let i = 1; i < part.length; i += 1) joined.add(typed.length + i)
    typed += part
  }
  let at = 0
  let plain = ''
  let upper = ''
  for (const [, gap, word] of laidOut.matchAll(/(\s*)(\S*)/g)) {
    let space = gap
    if (gap && word && joined.has(at)) {
      let start = at
      while (at - start < 64 && joined.has(start)) start -= 1
      const before = typed.slice(start, at)
      if (!mayPart(before, typed.slice(at, at + 1))) return null
      // MySQL refuses "group_concat (x)", so a bracket stays as close to its function as it was.
      const name = word[0] === '(' && gap === ' ' ? before.match(/[\p{L}\p{M}\w$]+$/u)?.[0] : undefined
      if (name && !RESERVED.has(name.toLowerCase())) space = ''
    }
    plain += space
    upper += space
    for (const ch of word) {
      const own = typed.slice(at, at + ch.length)
      if (own !== ch && own.toUpperCase() !== ch) return null
      plain += own
      upper += ch
      at += ch.length
    }
  }
  return at === typed.length ? { plain, upper } : null
}

/**
 * Puts keywords in capitals. The engine would also raise words like "value" and
 * "data", which are column names far more often, and names can be case-sensitive.
 */
function raiseKeywords(plain: string, upper: string): string {
  const count = (word: string) => plain.match(new RegExp(`\\b${word}\\b`, 'gi'))?.length ?? 0
  const closesCase = count('case') === count('end')
  const plainLines = plain.split('\n')
  const upperLines = upper.split('\n')
  const indent = (line = '') => line.length - line.trimStart().length
  return plainLines
    .map((line, index) => {
      const raised = upperLines[index]
      if (line === raised) return line
      if (CLAUSE.test(line) && indent(plainLines[index + 1]) > indent(line)) return raised
      const head = (line.match(DDL) ?? line.match(JOIN))?.[0].length ?? 0
      const rest = line
        .slice(head)
        .replace(/[a-z]+/gi, (word, at: number) =>
          RESERVED.has(word.toLowerCase()) || (closesCase && word.toLowerCase() === 'end')
            ? raised.slice(head + at, head + at + word.length)
            : word,
        )
      return raised.slice(0, head) + rest
    })
    .join('\n')
}

function problem(error: unknown, sql: string): CodeErrorInfo | null {
  if (!(error instanceof Error)) return null
  const at = error.message.match(/at line (\d+) column (\d+)/)
  if (!at) return null
  const line = Number(at[1])
  const column = Number(at[2])
  const rest = sql.split('\n')[line - 1]?.slice(column - 1) ?? ''
  if (!rest.trim()) return { reason: 'syntax', line, column, detail: 'Something is missing at the end' }
  return { reason: 'syntax', line, column, detail: 'A quote or bracket may be missing' }
}

type Formatted = { text: string; dialect: SqlDialect }

export async function formatSql(source: string, dialect: SqlDialect | 'auto' = 'auto'): Promise<Formatted> {
  if (DELIMITER_LINE.test(source)) throw new CodeError({ reason: 'unsafe' })
  if (GO_LINE.test(source) && (dialect === 'auto' || dialect === 'transactsql')) return formatBatches(source)
  return formatPart(source, dialect)
}

/** GO is not SQL: it tells SQL Server's own tools to send what came before. So each batch is laid out by itself. */
async function formatBatches(source: string): Promise<Formatted> {
  const out: string[] = []
  let batch: string[] = []
  let start = 0
  const send = async () => {
    const sql = batch.join('\n')
    if (!sql.trim()) return
    try {
      out.push((await formatPart(sql, 'transactsql')).text)
    } catch (error) {
      if (!(error instanceof CodeError) || error.info.line === undefined) throw error
      throw new CodeError({ ...error.info, line: error.info.line + start })
    }
  }
  const lines = source.split('\n')
  for (const [index, line] of lines.entries()) {
    if (!GO_LINE.test(line)) {
      batch.push(line)
      continue
    }
    await send()
    out.push(line.trim())
    batch = []
    start = index + 1
  }
  await send()
  return { text: out.join('\n'), dialect: 'transactsql' }
}

async function formatPart(source: string, dialect: SqlDialect | 'auto'): Promise<Formatted> {
  let failure: CodeErrorInfo | null = null
  let risky = false
  for (const language of dialect === 'auto' ? likelyOrder(source) : [dialect]) {
    let upper: string
    try {
      upper = await layOut(source, language)
    } catch (error) {
      const info = problem(error, source)
      if (!info) throw error
      const further =
        !failure ||
        (info.line ?? 0) > (failure.line ?? 0) ||
        (info.line === failure.line && (info.column ?? 0) > (failure.column ?? 0))
      if (further) failure = info
      continue
    }
    const layout = asTyped(source, upper)
    if (!layout || !keepsOwnLines(source, layout.plain)) {
      risky = true
      continue
    }
    const text = raiseKeywords(layout.plain, layout.upper)
    if (dialect === 'auto' && readsTwoWays(source, text)) throw new CodeError({ reason: 'dialect' })
    return { text, dialect: language }
  }
  throw new CodeError(risky ? { reason: 'unsafe' } : (failure ?? { reason: 'engine' }))
}
