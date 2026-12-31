/** Shortens JavaScript with Terser, a real parser: strings, regular expressions and line breaks that matter are safe. */
import type { MinifyOptions, ParseOptions } from 'terser'
import { CodeError, lineAt } from './types'

type TerserError = Error & { pos: number }

const isSyntax = (error: unknown): error is TerserError => error instanceof Error && 'pos' in error

/**
 * A script or the inside of a function, which may start with "return"; then a module, the only place for "await"
 * outside a function. "module" goes to the parser alone: as a general option it would also rename top-level names
 * that another file or an onclick may use.
 */
const READINGS = [{ bare_returns: true }, { bare_returns: true, module: true }] as ParseOptions[]

function options(parse: ParseOptions): MinifyOptions {
  return {
    parse,
    // Rewriting the logic as well saves about a tenth more, but it drops lines that seem to do nothing, such as the
    // value a bookmarklet returns, and with kept names it broke pdf-lib ("Encoding is not defined").
    compress: false,
    mangle: { keep_classnames: true, keep_fnames: true },
  }
}

export async function minifyJs(source: string): Promise<string> {
  const { minify } = await import('./codeEngineTerser')
  // To a parser "javascript:" is a label, which it would shorten to "a:", and the bookmarklet would stop working.
  const prefix = source.match(/^\s*javascript:/i)?.[0] ?? ''
  const code = source.slice(prefix.length)
  let furthest: TerserError | null = null
  for (const reading of READINGS) {
    try {
      return prefix.trim() + ((await minify(code, options(reading))).code ?? '')
    } catch (error) {
      if (!isSyntax(error)) throw error
      if (!furthest || error.pos > furthest.pos) furthest = error
    }
  }
  throw new CodeError({
    reason: 'syntax',
    ...lineAt(source, prefix.length + (furthest?.pos ?? 0)),
    // "Unexpected token: punc (;)" and "Unexpected token punc «;», expected ..." name Terser's own token types.
    detail: furthest?.message
      .replace(/^Unexpected token:? eof.*/, 'The code ends too soon')
      .replace(/:? (?:punc|name|operator|keyword|string|num|atom) [(«](.*?)[)»](?:, expected.*)?$/, ' $1'),
  })
}
