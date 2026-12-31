/** Shared shapes for the code formatters and minifiers. No engine is imported here. */

export type CodeLang = 'sql' | 'css' | 'html' | 'js'
export type CodeAction = 'format' | 'minify'

export const SQL_DIALECTS = [
  { value: 'sql', label: 'Standard SQL' },
  { value: 'mysql', label: 'MySQL / MariaDB' },
  { value: 'postgresql', label: 'PostgreSQL' },
  { value: 'transactsql', label: 'SQL Server' },
  { value: 'sqlite', label: 'SQLite' },
  { value: 'plsql', label: 'Oracle' },
  { value: 'bigquery', label: 'BigQuery' },
  { value: 'snowflake', label: 'Snowflake' },
] as const

export type SqlDialect = (typeof SQL_DIALECTS)[number]['value']

export type CodeJob = {
  action: CodeAction
  lang: CodeLang
  source: string
  /** Which database the SQL is for. 'auto' works it out, and says so when it cannot. */
  dialect?: SqlDialect | 'auto'
}

export type CodeResult = {
  text: string
  /** The database the SQL was read as. */
  dialect?: SqlDialect
  /** The page styles some text with `white-space: pre`, where joined-up spaces would show. */
  keepsSpaces?: boolean
}

/**
 * - syntax: the code cannot be read; line, column and detail say where and why
 * - dialect: the SQL reads differently in different databases, so guessing could change it
 * - sass: Sass or Less where only plain CSS can be minified
 * - template: server template tags (PHP, EJS, ERB) that no HTML parser understands
 * - unsafe: the result did not match the original, or the parser gave up on this code, so it was thrown away
 * - engine: the parser could not be loaded
 */
export type CodeErrorReason = 'syntax' | 'dialect' | 'sass' | 'template' | 'unsafe' | 'engine'

export type CodeErrorInfo = { reason: CodeErrorReason; line?: number; column?: number; detail?: string }

export class CodeError extends Error {
  readonly info: CodeErrorInfo

  constructor(info: CodeErrorInfo) {
    super(info.detail ?? info.reason)
    this.name = 'CodeError'
    this.info = info
  }
}

/** CSS that shows every space, so joining a run of them changes the page. */
export const KEEPS_SPACES = /white-space(?:-collapse)?\s*:\s*(?:pre|break-spaces|preserve)/i
export const KEEPS_SPACES_CLASS = /(?:^|\s)whitespace-(?:pre|break-spaces)/

/** 1-based line and column of a character position. */
export function lineAt(source: string, offset: number): { line: number; column: number } {
  const before = source.slice(0, offset)
  const start = before.lastIndexOf('\n') + 1
  return { line: before.split('\n').length, column: offset - start + 1 }
}

const EXTENSIONS: Record<string, CodeLang> = {
  sql: 'sql',
  css: 'css',
  scss: 'css',
  less: 'css',
  html: 'html',
  htm: 'html',
  js: 'js',
  mjs: 'js',
  cjs: 'js',
  jsx: 'js',
  ts: 'js',
  tsx: 'js',
}

/** The language a file holds, going by its name, or null for anything else. */
export function codeLangOf(fileName: string): CodeLang | null {
  const ext = fileName.toLowerCase().match(/\.([a-z]+)$/)?.[1] ?? ''
  return Object.hasOwn(EXTENSIONS, ext) ? EXTENSIONS[ext] : null
}
