/** Runs one formatting job. Each engine loads only when a job needs it. */
import { CodeError, KEEPS_SPACES, type CodeErrorInfo, type CodeJob, type CodeResult } from './types'

export async function runCode({ action, lang, source, dialect }: CodeJob): Promise<CodeResult> {
  const code = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  if (!code.trim()) return { text: '' }
  if (lang === 'sql') return (await import('./sqlFormat')).formatSql(code, dialect)
  if (action === 'minify') {
    if (lang === 'css') return { text: (await import('./cssMinify')).minifyCss(code) }
    if (lang === 'js') return { text: await (await import('./jsMinify')).minifyJs(code) }
    return (await import('./htmlMinify')).minifyHtml(code)
  }
  const engine = await import('./prettify')
  if (lang === 'css') return { text: await engine.formatCss(code) }
  if (lang === 'js') return { text: await engine.formatJs(code) }
  // Prettier leaves <pre> alone, but not other elements that are styled to show every space.
  const keepsSpaces =
    KEEPS_SPACES.test(code) || /[\s"']whitespace-(?:pre|break-spaces)|xml:space\s*=\s*["']?preserve/.test(code)
  return { text: await engine.formatHtml(code), keepsSpaces }
}

/** How Chrome, Firefox and Safari word it when a part of the site could not be fetched. */
const NOT_LOADED = /dynamically imported module|importing a module script|failed to (?:fetch|load)|load failed/i

export function errorInfo(error: unknown): CodeErrorInfo {
  if (error instanceof CodeError) return error.info
  const detail = error instanceof Error ? error.message : String(error)
  // An engine that is there but gives up on this code, for example because it is nested thousands deep.
  return { reason: NOT_LOADED.test(detail) ? 'engine' : 'unsafe', detail }
}
