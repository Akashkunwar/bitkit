/** Abbreviations whose full stop does not end a sentence. */
const ABBREVIATIONS = /\b(?:mr|mrs|ms|dr|prof|sr|jr|st|vs|etc|fig|no|vol|approx)\.$/i

/** The Hindi danda and the full-width marks of Chinese and Japanese end one too. */
const TERMINATORS = '.!?\u2026\u0964\u0965。！？'
/** Chinese and Japanese leave no space after a sentence. */
const NO_SPACE_AFTER = '。！？'

export function splitSentences(input: string): string[] {
  const out: string[] = []
  const chars = [...input]
  let from = 0

  for (let i = 0; i < chars.length; i += 1) {
    const ch = chars[i]
    if (!TERMINATORS.includes(ch)) continue

    const next = chars[i + 1] ?? ''
    // Run on through decimals (3.5), mid-word dots, and known abbreviations.
    if (next && !/\s/.test(next) && !NO_SPACE_AFTER.includes(ch)) continue
    if (ch === '.' && ABBREVIATIONS.test(chars.slice(Math.max(from, i - 8), i + 1).join(''))) continue

    out.push(
      chars
        .slice(from, i + 1)
        .join('')
        .trim(),
    )
    from = i + 1
  }
  out.push(chars.slice(from).join('').trim())
  return out.filter(Boolean)
}
