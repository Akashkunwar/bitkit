export type RegexHit = {
  index: number
  text: string
  groups: string[]
}

export type RegexResult = {
  flags: string
  hits: RegexHit[]
  replaced: string
  error: string | null
}

export function emptyRegexResult(flags: string, text: string): RegexResult {
  return { flags, hits: [], replaced: text, error: null }
}

export function runRegex(pattern: string, flags: string, text: string, replace = ''): RegexResult {
  const cleanFlags = [...new Set((flags || 'g').split('').filter((f) => 'gimsuy'.includes(f)))].join('')
  const withG = cleanFlags.includes('g') ? cleanFlags : `${cleanFlags}g`
  try {
    const re = new RegExp(pattern, withG)
    const hits: RegexHit[] = []
    let match: RegExpExecArray | null
    const clone = new RegExp(pattern, withG)
    while ((match = clone.exec(text))) {
      hits.push({
        index: match.index,
        text: match[0],
        groups: match.slice(1),
      })
      if (match[0] === '' && clone.lastIndex === match.index) clone.lastIndex += 1
      if (hits.length > 2000) break
    }
    return { flags: withG, hits, replaced: text.replace(re, replace), error: null }
  } catch (err) {
    return {
      flags: withG,
      hits: [],
      replaced: text,
      error: err instanceof Error ? err.message : 'Invalid regular expression.',
    }
  }
}

/** Escapes text so it matches literally, including with the u flag (where `\-` is a syntax error). */
export function escapeRegex(text: string): string {
  return text.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&')
}

/** The text between matches, the way String.split works but without the captured groups mixed in. */
export function splitByHits(text: string, hits: RegexHit[]): string[] {
  const parts: string[] = []
  let cursor = 0
  for (const hit of hits) {
    // An empty match at the very start or end does not cut anything off, as in String.split.
    if (hit.text === '' && (hit.index === 0 || hit.index >= text.length)) continue
    if (hit.index < cursor) continue
    parts.push(text.slice(cursor, hit.index))
    cursor = hit.index + hit.text.length
  }
  parts.push(text.slice(cursor))
  return parts
}

/** Each match, or one capture group of each match (0 means the whole match). */
export function extractMatches(hits: RegexHit[], group = 0, skipEmpty = false): string[] {
  const values = hits.map((hit) => (group === 0 ? hit.text : (hit.groups[group - 1] ?? '')))
  return skipEmpty ? values.filter((value) => value !== '') : values
}

/** A one-column CSV of values, with a header row. */
export function valuesToCsv(values: string[], header = 'match'): string {
  const cell = (value: string) => (/[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value)
  return [cell(header), ...values.map(cell)].join('\n')
}
