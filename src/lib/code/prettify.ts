/** Lays code out with Prettier, which reads it with a real parser and puts back every string and comment. */
import type { Options, Plugin } from 'prettier'
import { sassAt } from './cssMinify'
import { CodeError, type CodeErrorInfo } from './types'

type PrettierError = Error & { loc?: { start?: { line: number; column: number } } }

function problem(error: unknown): CodeErrorInfo | null {
  if (!(error instanceof Error) || error.name !== 'SyntaxError') return null
  const start = (error as PrettierError).loc?.start
  const detail = error.message
    .split('\n')[0]
    .replace(/^CssSyntaxError:\s*/, '')
    .replace(/\s*\(\d+:\d+\)$/, '')
    .replace(/\. It may happen when.*$/, '')
    .replace(/\.$/, '')
  return { reason: 'syntax', line: start?.line, column: start?.column, detail }
}

const further = (a: CodeErrorInfo, b: CodeErrorInfo) =>
  (b.line ?? 0) > (a.line ?? 0) || (b.line === a.line && (b.column ?? 0) > (a.column ?? 0)) ? b : a

/** Tries each parser in turn. When none can read the code, reports the one that got furthest. */
async function layOut(source: string, parsers: string[], plugins: Plugin[], options: Options = {}): Promise<string> {
  const { format } = await import('./codeEnginePrettier')
  let worst: CodeErrorInfo | null = null
  let crash: unknown = null
  for (const parser of parsers) {
    try {
      return (await format(source, { parser, plugins, ...options })).replace(/\n$/, '')
    } catch (error) {
      const info = problem(error)
      if (info) worst = worst ? further(worst, info) : info
      else crash = error
    }
  }
  if (worst) throw new CodeError(worst)
  throw crash
}

/** Keeps the quote style most of the code already uses, so a tidy-up does not rewrite every string. */
const mostlySingle = (source: string) => source.split("'").length > source.split('"').length

export async function formatJs(source: string): Promise<string> {
  const { plugins } = await import('./codeEngineBabel')
  // Plain JavaScript and JSX, then TypeScript, then a lone expression such as an object or an unnamed function.
  return layOut(source, ['babel', 'babel-ts', '__js_expression'], plugins, { singleQuote: mostlySingle(source) })
}

export async function formatCss(source: string): Promise<string> {
  const { plugins } = await import('./codeEnginePostcss')
  // To the CSS parser "// note" is not a comment and would pull the next line into it.
  const parsers = sassAt(source) >= 0 ? ['scss', 'less'] : ['css', 'scss', 'less']
  return layOut(source, parsers, plugins, { singleQuote: mostlySingle(source) })
}

export async function formatHtml(source: string): Promise<string> {
  const engines = await Promise.all([
    import('./codeEngineHtml'),
    import('./codeEngineBabel'),
    import('./codeEnginePostcss'),
  ])
  return layOut(
    source,
    ['html'],
    engines.flatMap((engine) => engine.plugins),
  )
}
