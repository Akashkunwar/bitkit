/**
 * What the fonts built into every PDF reader can draw.
 *
 * They cover one 8-bit set, WinAnsi: Latin-1 plus the marks listed below.
 * Any other character does not come out as a box, it comes out as two wrong
 * letters, so text has to be checked character by character before it is drawn.
 */

/** The 0x80 to 0x9F block of WinAnsi, which differs from Latin-1. */
const WIN_ANSI_EXTRA = new Set('€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ')

export function isWinAnsi(ch: string): boolean {
  const code = ch.codePointAt(0) ?? 0
  if (ch === '\n' || ch === '\t' || ch === '\r') return true
  if (code >= 0x20 && code <= 0x7e) return true
  if (code >= 0xa0 && code <= 0xff) return true
  return WIN_ANSI_EXTRA.has(ch)
}

/** Distinct characters the built-in fonts cannot draw, in order of first use. */
export function unsupportedChars(text: string): string[] {
  const seen = new Set<string>()
  for (const ch of text) {
    if (!isWinAnsi(ch)) seen.add(ch)
  }
  return [...seen]
}

const LOOKALIKES: [RegExp, string][] = [
  // Thin, figure and other fixed-width spaces, and the two line separators.
  [/[\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]/g, ' '],
  // Hyphens and the minus sign. Word writes U+2011 for a non-breaking hyphen.
  [/[\u2010\u2011]/g, '-'],
  [/\u2212/g, '–'],
  [/\u2015/g, '—'],
  [/\u2027/g, '·'],
  [/\u2032/g, "'"],
  [/\u2033/g, '"'],
  [/\ufb01/g, 'fi'],
  [/\ufb02/g, 'fl'],
  // Marks with no shape of their own: soft hyphen, joiners, direction marks, byte order mark.
  [/\u00ad|[\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069]|\ufeff|\ufe0f/g, ''],
]

/**
 * Text with every character that has an exact Latin twin replaced by it, so a
 * stray thin space or a decomposed "é" does not rule out the built-in fonts.
 * Only for text drawn with those fonts: joiners carry meaning in other scripts.
 */
export function toLatinTwins(text: string): string {
  let out = text.normalize('NFC')
  for (const [pattern, twin] of LOOKALIKES) out = out.replace(pattern, twin)
  return out
}

/** Drops what no PDF or XML page can hold: control characters and broken surrogate halves. */
export function dropControls(text: string): string {
  return (
    text
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\ufffe\uffff]/g, '')
      .replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '')
  )
}
