/** Pieces shared by the axis charts (chart.ts) and the round ones (chartPie.ts). */

/**
 * Categorical palette. Hues are spaced far enough apart to stay distinct, and
 * each is dark enough to carry white text and to show on a white page.
 */
export const PALETTE = [
  '#0d8a78',
  '#7c3aed',
  '#c2610a',
  '#2563eb',
  '#b52d6b',
  '#3f7d1f',
  '#0e7490',
  '#a13a3a',
  '#1e2f7a',
  '#7a6a00',
  '#5a2a0c',
]

/** A colour is what ties a mark to its name in the legend, so it is never used twice. */
export function seriesColor(index: number): string {
  return PALETTE[index] ?? `hsl(${Math.round((index * 137.508) % 360)} 55% ${index % 2 ? 30 : 42}%)`
}

/** Escapes text for SVG and drops control characters, which would stop the picture from opening. */
export function escapeXml(value: string): string {
  let clean = ''
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0
    clean += code < 0x20 ? ' ' : code >= 0xd800 && code <= 0xdfff ? '\ufffd' : char
  }
  return clean.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
}

const segmenter =
  typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null

/** Whole visible characters, so an emoji or a Hindi syllable is never cut in half. */
export function visibleChars(text: string): string[] {
  return segmenter ? Array.from(segmenter.segment(text), (part) => part.segment) : Array.from(text)
}

const PICTURE = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u
const FULL_WIDTH = /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe4f\uff00-\uff60]/

function charEms(char: string): number {
  if (PICTURE.test(char)) return 1.4
  if (FULL_WIDTH.test(char)) return 1
  if (/^[ -~]/.test(char)) {
    if (/^[ijl.,:;'|!()[\] ]/.test(char)) return 0.34
    if (/^[mwMW@%]/.test(char)) return 0.95
    if (/^[frst]/.test(char)) return 0.44
    return /^[A-Z0-9#&$]/.test(char) ? 0.7 : 0.58
  }
  // Other scripts: one letter each, with the marks above and below taking no room.
  return Math.max(1, char.replace(/\p{M}/gu, '').length) * 0.68
}

/** Estimated width in pixels, a little on the wide side. There is no page to measure against here. */
export function textWidth(text: string, fontSize: number): number {
  return visibleChars(text).reduce((sum, char) => sum + charEms(char), 0) * fontSize
}

export function clipText(text: string, maxWidth: number, fontSize: number): string {
  // Longer than any label can be, so a pasted paragraph is not measured to its end.
  const chars = visibleChars(text.slice(0, 400))
  const room = maxWidth / fontSize
  let used = 0
  let fits = 0
  for (const char of chars) {
    used += charEms(char)
    if (used > room) break
    fits += 1
  }
  if (fits === chars.length && text.length <= 400) return text
  while (fits > 1 && textWidth(chars.slice(0, fits).join(''), fontSize) > maxWidth - fontSize) fits -= 1
  return `${chars.slice(0, Math.max(1, fits)).join('').trimEnd()}…`
}

/** A text element that keeps the full wording as a tooltip when the shown part is cut. */
export function svgText(attrs: string, shown: string, full = shown): string {
  const tip = shown === full ? '' : `<title>${escapeXml(full)}</title>`
  return `<text ${attrs}>${tip}${escapeXml(shown)}</text>`
}
