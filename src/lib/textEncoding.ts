/**
 * Opening text files that are not UTF-8.
 *
 * `File.text()` always reads UTF-8, so an old subtitle file turns into broken characters. `readText` works out the
 * encoding from the bytes, and the visitor can override it.
 */

/** Names are the ones TextDecoder uses. */
export const ENCODINGS: { id: string; en: string; hi: string }[] = [
  { id: 'utf-8', en: 'UTF-8 (most files)', hi: 'UTF-8 (ज़्यादातर फ़ाइलें)' },
  { id: 'utf-16le', en: 'UTF-16 (Windows “Unicode”)', hi: 'UTF-16 (Windows “Unicode”)' },
  { id: 'utf-16be', en: 'UTF-16, big-endian', hi: 'UTF-16, big-endian' },
  { id: 'windows-1252', en: 'Western European (1252)', hi: 'पश्चिमी यूरोपीय (1252)' },
  { id: 'windows-1250', en: 'Central European (1250)', hi: 'मध्य यूरोपीय (1250)' },
  { id: 'windows-1251', en: 'Cyrillic (1251)', hi: 'सिरिलिक (1251)' },
  { id: 'koi8-r', en: 'Cyrillic (KOI8-R)', hi: 'सिरिलिक (KOI8-R)' },
  { id: 'windows-1253', en: 'Greek (1253)', hi: 'ग्रीक (1253)' },
  { id: 'windows-1254', en: 'Turkish (1254)', hi: 'तुर्की (1254)' },
  { id: 'windows-1255', en: 'Hebrew (1255)', hi: 'हिब्रू (1255)' },
  { id: 'windows-1256', en: 'Arabic (1256)', hi: 'अरबी (1256)' },
  { id: 'windows-1257', en: 'Baltic (1257)', hi: 'बाल्टिक (1257)' },
  { id: 'windows-1258', en: 'Vietnamese (1258)', hi: 'वियतनामी (1258)' },
  { id: 'windows-874', en: 'Thai (874)', hi: 'थाई (874)' },
  { id: 'gb18030', en: 'Chinese, simplified (GBK)', hi: 'चीनी, सरल (GBK)' },
  { id: 'big5', en: 'Chinese, traditional (Big5)', hi: 'चीनी, पारंपरिक (Big5)' },
  { id: 'shift_jis', en: 'Japanese (Shift JIS)', hi: 'जापानी (Shift JIS)' },
  { id: 'euc-jp', en: 'Japanese (EUC-JP)', hi: 'जापानी (EUC-JP)' },
  { id: 'euc-kr', en: 'Korean (EUC-KR)', hi: 'कोरियाई (EUC-KR)' },
]

export type DecodedText = { text: string; encoding: string }

/** Decodes with a chosen encoding. The byte order mark is never part of the text. */
export function decodeText(bytes: Uint8Array, encoding: string): string {
  return new TextDecoder(encoding).decode(bytes).replace(/^\uFEFF/, '')
}

/** UTF-16 without a byte order mark: line breaks and spaces give away which half of each pair is the high one. */
function sniffUtf16(bytes: Uint8Array): string | null {
  const pairs = Math.floor(Math.min(bytes.length, 65536) / 2)
  if (pairs < 4) return null
  let low = 0
  let high = 0
  for (let i = 0; i < pairs; i += 1) {
    const a = bytes[i * 2]
    const b = bytes[i * 2 + 1]
    const common = (value: number) =>
      value === 0x20 || value === 0x0a || value === 0x0d || (value >= 0x30 && value < 0x3b)
    if (b === 0 && common(a)) low += 1
    if (a === 0 && common(b)) high += 1
  }
  if (Math.max(low, high) < pairs * 0.05 || Math.min(low, high) > Math.max(low, high) / 4) return null
  return low > high ? 'utf-16le' : 'utf-16be'
}

/** The accented or non-Latin letters each language group really uses, commonest first. */
const LETTERS: Record<string, string> = {
  'windows-1252': 'éèàêçñóíáúüöäßåøæâîôûëïãõìòùœœÉÈÀÊÇÑÓÍÁÚÜÖÄÅØÆ',
  'windows-1250': 'ąćęłńśźżěščřžýůťďňőűşţăáíéóúöüäçôŁŚŻŠČŘŽÁÍÉÓÚÖÜ',
  'windows-1254': 'ığşİŞĞçöüâîÇÖÜ',
  'windows-1257': 'āčēģīķļņšūžąęėįųõäöüĀČĒĪŠŪŽĖĮŲÕÄÖÜ',
  'windows-1258': 'đơưăâêôéèàùòóíúáĐƠƯ',
}
const SCRIPTS: Record<string, RegExp> = {
  'windows-1251': /[а-яёіїєґўА-ЯЁІЇЄҐЎђјљњћџ]/,
  'koi8-r': /[а-яёА-ЯЁ]/,
  'windows-1253': /[α-ωΑ-Ωάέήίόύώϊϋΐΰς]/,
  'windows-1255': /[א-ת]/,
  'windows-1256': /[ء-يپچژگکی]/,
  'windows-874': /[ก-๛]/,
}
/** Letters so common in running text that a wrong guess rarely produces them. */
const FREQUENT: Record<string, string> = {
  'windows-1251': 'оеаинтсрвлк',
  'koi8-r': 'оеаинтсрвлк',
  'windows-1253': 'αοιετσνηυρπ',
  'windows-1255': 'יוהלארתבמש',
  'windows-1256': 'اليمنوترهب',
  'windows-874': 'านรอกเง่้ี',
  shift_jis: 'のいなたてにるはしがをかっとですまンー',
  'euc-jp': 'のいなたてにるはしがをかっとですまンー',
  'euc-kr': '이다는에가을지고어나아기하니도네요',
  gb18030: '的一是不了我你他在有这个们来到说要就会',
  big5: '的一是不了我你他在有這個們來到說要就會',
}
const DOUBLE_BYTE = ['shift_jis', 'euc-jp', 'euc-kr', 'gb18030', 'big5']

/** How much a decoded sample looks like writing. Higher is better, on a scale that does not depend on length. */
function scoreDecoded(text: string, encoding: string): number {
  const letters = LETTERS[encoding]
  const script = SCRIPTS[encoding]
  const frequent = FREQUENT[encoding] ?? ''
  let score = 0
  let count = 0
  let previous = ''
  for (const ch of text) {
    const code = ch.codePointAt(0)!
    if (code < 0x80) {
      previous = ch
      continue
    }
    count += 1
    if (code === 0xfffd || (code >= 0x80 && code < 0xa0)) score -= 12
    else if (/[\u2010-\u2026\u00a0\u00ab\u00bb\u00a1\u00bf\u3000-\u303f\uff00-\uff65€£©®™°§·]/.test(ch)) score += 0.5
    else if (DOUBLE_BYTE.includes(encoding)) {
      if (frequent.includes(ch)) score += 4
      else if (/[\u3040-\u30ff]/.test(ch)) score += encoding === 'shift_jis' || encoding === 'euc-jp' ? 2.5 : -2
      else if (/[\uac00-\ud7a3]/.test(ch)) score += encoding === 'euc-kr' ? 2 : -2
      else if (/[\u4e00-\u9fff]/.test(ch)) score += encoding === 'euc-kr' ? 0.2 : 1
      else score -= 4
    } else if (script ? script.test(ch) : letters?.includes(ch)) {
      score += frequent.includes(ch) ? 3 : script ? 1 : 2.5
      // Capital after small inside one word is the usual sign of the wrong Cyrillic or Greek table.
      if (/\p{Lu}/u.test(ch) && /\p{Ll}/u.test(previous)) score -= 5
    } else score -= /\p{L}|\p{M}/u.test(ch) ? 2 : 4
    previous = ch
  }
  return count ? score / count : 0
}

/** Whether nearly every letter outside ASCII is a complete UTF-8 one. The older tables almost never produce those. */
function mostlyUtf8(bytes: Uint8Array): boolean {
  const text = new TextDecoder('utf-8').decode(bytes.subarray(0, 200_000))
  let whole = 0
  let broken = 0
  for (const ch of text) {
    if (ch === '\ufffd') broken += 1
    else if (ch.codePointAt(0)! >= 0x80) whole += 1
  }
  return whole >= 4 && whole > broken * 4
}

/** The most likely encoding of some bytes. */
export function detectEncoding(bytes: Uint8Array): string {
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return 'utf-8'
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return 'utf-16le'
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return 'utf-16be'
  const wide = sniffUtf16(bytes)
  if (wide) return wide
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    return 'utf-8'
  } catch {
    // One damaged letter does not make a UTF-8 file something else.
    if (mostlyUtf8(bytes)) return 'utf-8'
  }
  const sample = bytes.subarray(0, 200_000)
  let best = 'windows-1252'
  let bestScore = -Infinity
  // windows-1252 comes first, so it wins a tie.
  const order = ['windows-1252', ...ENCODINGS.map((item) => item.id).filter((id) => !/^utf|1252/.test(id))]
  for (const encoding of order) {
    let text: string
    try {
      text = new TextDecoder(encoding).decode(sample)
    } catch {
      continue
    }
    const score = scoreDecoded(text, encoding)
    if (score > bestScore + 1e-9) {
      best = encoding
      bestScore = score
    }
  }
  return best
}

/** Reads a text file whatever it was saved as. */
export async function readText(file: Blob, encoding?: string): Promise<DecodedText> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  const used = encoding ?? detectEncoding(bytes)
  return { text: decodeText(bytes, used), encoding: used }
}
