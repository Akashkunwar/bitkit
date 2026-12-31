import QRCode from 'qrcode'
import { urlPayload } from './qr'
import type { EcLevel } from './qrDraw'
import { detectDelimiter, tableFromCsv } from './table'
import { splitLetters } from './textCount'

/** A pasted list or a table, turned into one QR code for each line. */

export const MOST_CODES = 500

export type ListKind = 'lines' | 'table'
export type CodeRow = { payload: string; name: string }

function rowsOf(text: string): string[][] {
  // The first line is renamed when it is read as headings, and here it may be data.
  return tableFromCsv(`x\n${text}`, detectDelimiter(text)).rows
}

/**
 * Columns, or whole lines? A comma inside a sentence is no column, so commas count
 * only when every line has the same number of them.
 */
export function guessKind(text: string): ListKind {
  const lines = text.split(/\r?\n/).filter((line) => line.trim())
  if (!lines.length) return 'lines'
  if (lines.every((line) => line.includes('\t'))) return 'table'
  if (lines.length < 2) return 'lines'
  for (const mark of [',', ';', '|']) {
    const counts = lines.map((line) => line.replace(/"(?:[^"]|"")*"/g, '').split(mark).length - 1)
    // "Hello, world" on every line is still a list. A space after the comma gives it away.
    const prose = lines.filter((line) => line.includes(`${mark} `)).length > lines.length / 2
    if (counts[0] > 0 && !prose && counts.every((count) => count === counts[0])) return 'table'
  }
  return 'lines'
}

/** Every cell as text, the first line included. */
export function readTable(text: string): string[][] {
  return rowsOf(text)
    .map((row) => row.map((cell) => cell.trim()))
    .filter((row) => row.some(Boolean))
}

/** example.com/menu, typed without https:// in front. */
const BARE_SITE = /^(?:[\p{L}\p{N}-]+\.)+\p{L}{2,}(?::\d+)?(?:[/?#]\S*)?$/u
export const isBareSite = (text: string) => BARE_SITE.test(text)

/** The most bytes that fit at each strength. Digits and capitals take less room than this. */
const BYTES: Record<EcLevel, number> = { L: 2953, M: 2331, Q: 1663, H: 1273 }

export function fitsInCode(text: string, level: EcLevel): boolean {
  if (new TextEncoder().encode(text).length <= BYTES[level]) return true
  try {
    QRCode.create(text, { errorCorrectionLevel: level })
    return true
  } catch {
    return false
  }
}

const isSite = (text = '') => /^https?:\/\//i.test(text) || isBareSite(text)

/** What people call the column that goes into the code. */
const CODE_HEADING =
  /^(url|link|links|website|web address|address|qr|qr code|code|codes|content|text|value|data|लिंक|कोड|पता)$/i

/** Is the first line a heading? Only when it is the one line whose code is no link, or it says so. */
export function guessHeading(rows: string[][], column: number): boolean {
  if (rows.length < 2) return false
  const first = rows[0][column] ?? ''
  if (CODE_HEADING.test(first) || /^(name|नाम)$/i.test(first)) return true
  return !isSite(first) && rows.slice(1).every((row) => isSite(row[column]))
}

/** The column that most looks like what the code should hold. */
export function guessColumn(rows: string[][]): number {
  const width = rows[0]?.length ?? 0
  let best = 0
  let most = 0
  for (let column = 0; column < width; column += 1) {
    const links = rows.filter((row) => isSite(row[column])).length
    if (links > most) [best, most] = [column, links]
  }
  if (!most && rows.length > 1) {
    const named = rows[0].findIndex((cell) => CODE_HEADING.test(cell))
    if (named >= 0) return named
  }
  return best
}

export type ListOptions = {
  kind: ListKind
  column: number
  /** -1 for none: the code is then named after what it holds. */
  nameColumn: number
  heading: boolean
  /** Add https:// to web addresses that lack it. */
  links: boolean
}

export function codeRows(text: string, options: ListOptions): CodeRow[] {
  const finish = (raw: string, name: string): CodeRow => ({
    payload: options.links && isBareSite(raw) ? urlPayload(raw) : raw,
    name: name || raw,
  })
  if (options.kind === 'lines') {
    return text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => finish(line, ''))
  }
  return readTable(text)
    .slice(options.heading ? 1 : 0)
    .map((row) => finish(row[options.column] ?? '', options.nameColumn < 0 ? '' : (row[options.nameColumn] ?? '')))
    .filter((row) => row.payload)
}

/** A file name from any text, in any script. */
export function codeFileName(name: string): string {
  const clean = name
    .replace(/^https?:\/\/(www\.)?/i, '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f<>:"/\\|?*#%&=]+/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/^[\s.-]+|[\s.-]+$/g, '')
  return (
    splitLetters(clean)
      .slice(0, 60)
      .join('')
      .replace(/[\s.-]+$/, '') || 'qr-code'
  )
}
