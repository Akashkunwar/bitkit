import {
  builtInFormat,
  hasDay,
  hasTime,
  isDateFormat,
  serialToDate,
  showCell,
  showWords,
  type CellLocale,
} from './cellFormat'
import { showDate } from './numberStyle'
import { unzip, type ZipFile } from './zipRead'
import { zipStore, type ZipEntry } from './zip'

/**
 * XLSX is a ZIP of XML parts. Writing uses STORE (no compression), which is
 * valid and lets us reuse the existing zip writer; reading needs raw inflate,
 * which every current browser provides natively via DecompressionStream.
 */

const CONTENT_TYPES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>`

const ROOT_RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`

const WORKBOOK_RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
</Relationships>`

function workbookXml(name: string): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheets><sheet name="${escapeXml(name).slice(0, 31) || 'Sheet1'}" sheetId="1" r:id="rId1"/></sheets>
</workbook>`
}

/** XML 1.0 forbids most control characters outright, so they are dropped. */
// eslint-disable-next-line no-control-regex
const FORBIDDEN = /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g

export function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')
    .replace(FORBIDDEN, '')
}

/** 0-based column index to spreadsheet letters: 0 -> A, 26 -> AA. */
export function columnName(index: number): string {
  let n = index
  let out = ''
  for (;;) {
    out = String.fromCharCode(65 + (n % 26)) + out
    n = Math.floor(n / 26) - 1
    if (n < 0) break
  }
  return out
}

/** Column letters back to a 0-based index. */
export function columnIndex(ref: string): number {
  const letters = ref.match(/^[A-Z]+/)?.[0] ?? 'A'
  let n = 0
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64)
  return n - 1
}

const NUMERIC = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/

function looksLikePlainNumber(value: string): boolean {
  const t = value.trim()
  if (!NUMERIC.test(t)) return false
  // Keep leading zeros as text so IDs like 01234 survive a round-trip.
  if (/^0\d/.test(t)) return false
  return true
}

function cellXml(ref: string, value: string): string {
  if (value === '') return ''
  if (looksLikePlainNumber(value)) return `<c r="${ref}"><v>${value.trim()}</v></c>`
  return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`
}

export function sheetXml(rows: string[][]): string {
  const body = rows
    .map((cells, r) => {
      const inner = cells.map((cell, c) => cellXml(`${columnName(c)}${r + 1}`, cell ?? '')).join('')
      return `<row r="${r + 1}">${inner}</row>`
    })
    .join('')
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${body}</sheetData></worksheet>`
}

export function buildXlsx(rows: string[][], sheetName = 'Sheet1'): Uint8Array {
  const enc = new TextEncoder()
  const entries: ZipEntry[] = [
    { name: '[Content_Types].xml', data: enc.encode(CONTENT_TYPES) },
    { name: '_rels/.rels', data: enc.encode(ROOT_RELS) },
    { name: 'xl/workbook.xml', data: enc.encode(workbookXml(sheetName)) },
    { name: 'xl/_rels/workbook.xml.rels', data: enc.encode(WORKBOOK_RELS) },
    { name: 'xl/worksheets/sheet1.xml', data: enc.encode(sheetXml(rows)) },
  ]
  return zipStore(entries)
}

// --- reading ---

function unescapeXml(value: string): string {
  return value
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&apos;', "'")
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replaceAll('&amp;', '&')
}

const patterns = new Map<string, RegExp>()

/** Asked for once or more for every cell, so each one is made only once. */
function pattern(source: string, flags = ''): RegExp {
  let made = patterns.get(source)
  if (!made) patterns.set(source, (made = new RegExp(source, flags)))
  return made
}

/** Some programs write every tag with a prefix, such as <x:row>. */
function textOf(xml: string, tag: string): string[] {
  const out: string[] = []
  const re = pattern(`<(?:\\w+:)?${tag}(?:\\s[^>]*?)?(?:/>|>([\\s\\S]*?)</(?:\\w+:)?${tag}>)`, 'g')
  for (const m of xml.matchAll(re)) out.push(m[1] ?? '')
  return out
}

function attrOf(attrs: string, name: string): string | undefined {
  const found = pattern(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(attrs)
  const value = found?.[1] ?? found?.[2]
  return value === undefined ? undefined : unescapeXml(value)
}

const isOn = (value: string | undefined) => value === '1' || value === 'true'

/** Excel writes a line break and other signs that XML forbids as _x000D_. */
function cellWords(xml: string): string {
  // The small letters that say how a Japanese name is read are kept beside it, and are not part of it.
  const plain = xml.replace(/<(?:\w+:)?rPh\b[\s\S]*?<\/(?:\w+:)?rPh>/g, '')
  return unescapeXml(textOf(plain, 't').join(''))
    .replace(/_x([0-9A-Fa-f]{4})_/g, (_, code: string) => String.fromCharCode(parseInt(code, 16)))
    .replace(/\r\n?/g, '\n')
}

export type XlsxSheet = {
  name: string
  /**
   * Values to work with: a day as 2026-12-22, TRUE and FALSE, and numbers without
   * the signs around them, so 18% is 0.18 and ₹1,234.50 is 1234.5.
   */
  rows: string[][]
  /** The same cells as the spreadsheet shows them, such as 22-Dec-2026, 18% and ₹1,234.50. */
  shown: string[][]
  /** Set when the sheet is hidden in the spreadsheet. */
  hidden: boolean
  /** Rows and columns that are hidden in the spreadsheet, as places in `rows`. */
  hiddenRows: Set<number>
  hiddenColumns: Set<number>
  /** Sums saved without their answer, as files made by a script are. Their cells are empty. */
  unsolved: number
}

function sheetPathFromRel(target: string): string {
  if (target.startsWith('/')) return target.slice(1)
  if (target.startsWith('xl/')) return target
  return `xl/${target.replace(/^\.\//, '')}`
}

type ListedSheet = { name: string; path: string; hidden: boolean }

function parseWorkbookSheets(files: ZipFile[]): ListedSheet[] {
  const decoder = new TextDecoder()
  const workbook = files.find((f) => f.name === 'xl/workbook.xml')
  const rels = files.find((f) => f.name === 'xl/_rels/workbook.xml.rels')
  if (!workbook) return []
  const relMap = new Map<string, string>()
  if (rels) {
    for (const m of decoder.decode(rels.data).matchAll(/<(?:\w+:)?Relationship\b([^>]*)>/g)) {
      const id = attrOf(m[1], 'Id')
      const target = attrOf(m[1], 'Target')
      if (id && target) relMap.set(id, sheetPathFromRel(target))
    }
  }
  const book = decoder.decode(workbook.data)
  const sheets: ListedSheet[] = []
  for (const m of book.matchAll(/<(?:\w+:)?sheet\b([^>]+)>/g)) {
    const attrs = m[1]
    const rid = attrOf(attrs, '\\w+:id')
    sheets.push({
      name: attrOf(attrs, 'name') ?? `Sheet${sheets.length + 1}`,
      path: (rid && relMap.get(rid)) || `xl/worksheets/sheet${sheets.length + 1}.xml`,
      hidden: /hidden/i.test(attrOf(attrs, 'state') ?? ''),
    })
  }
  return sheets
}

/** The number format of each cell style, in the order the cells refer to them. */
function cellFormats(xml: string): string[] {
  const own = new Map<number, string>()
  for (const m of xml.matchAll(/<(?:\w+:)?numFmt\b([^>]*)>/g)) {
    own.set(Number(attrOf(m[1], 'numFmtId')), attrOf(m[1], 'formatCode') ?? 'General')
  }
  const styles = textOf(xml, 'cellXfs')[0] ?? ''
  return [...styles.matchAll(/<(?:\w+:)?xf\b([^>]*)>/g)].map((m) => {
    const id = Number(attrOf(m[1], 'numFmtId') ?? 0)
    return own.get(id) ?? builtInFormat(id)
  })
}

type Book = { shared: string[]; formats: string[]; date1904: boolean; locale: CellLocale }
type Cell = { value: string; shown: string }

/** A day as 2026-12-22, with the time behind it when there is one. */
function plainDate(serial: number, format: string, date1904: boolean): string | null {
  const date = serialToDate(Math.round(serial * 86_400) / 86_400, date1904)
  if (!date) return null
  const [day, time] = date.toISOString().slice(0, 19).split('T')
  const clock = time.endsWith(':00') ? time.slice(0, 5) : time
  if (!hasDay(format)) return serial < 1 ? clock : null
  return hasTime(format) || time !== '00:00:00' ? `${day} ${clock}` : day
}

function readCell(attrs: string, body: string, book: Book): Cell {
  const type = attrOf(attrs, 't')
  const format = book.formats[Number(attrOf(attrs, 's') ?? 0)] ?? 'General'
  const words = (value: string): Cell => ({ value, shown: showWords(value, format) })
  if (type === 'inlineStr') return words(cellWords(body))
  const raw = unescapeXml(textOf(body, 'v')[0] ?? '')
  if (type === 's') return words(book.shared[Number(raw)] ?? '')
  if (type === 'str') return words(raw)
  if (type === 'e' || !raw.trim()) return { value: raw.trim(), shown: raw.trim() }
  if (type === 'b') {
    const value = isOn(raw.trim()) ? 'TRUE' : 'FALSE'
    return { value, shown: value }
  }
  if (type === 'd') {
    const value = raw
      .replace('T00:00:00', '')
      .replace('T', ' ')
      .replace(/(?:\.0+)?Z?$/, '')
    return { value, shown: value }
  }
  const number = Number(raw)
  if (!Number.isFinite(number)) return { value: raw, shown: raw }
  const { date1904, locale } = book
  const shown = showCell(number, format, { date1904, locale })
  const day = isDateFormat(format) ? plainDate(number, format, date1904) : null
  if (day) return { value: day, shown }
  // 0.1 + 0.2 is stored as 0.30000000000000004. A spreadsheet has fifteen digits, and so has this.
  const noisy = raw.includes('.') && raw.replace(/[eE].*$|\D/g, '').replace(/^0+/, '').length > 15
  return { value: noisy ? String(Number(number.toPrecision(15))) : raw.trim(), shown }
}

function readSheet(xml: string, book: Book): Omit<XlsxSheet, 'name' | 'hidden'> {
  const rows: Cell[][] = []
  const hiddenRows = new Set<number>()
  const hiddenColumns = new Set<number>()
  let unsolved = 0
  for (const m of xml.matchAll(/<(?:\w+:)?col\b([^>]*)>/g)) {
    if (!isOn(attrOf(m[1], 'hidden'))) continue
    const last = Math.min(Number(attrOf(m[1], 'max')), 16_384)
    for (let c = Number(attrOf(m[1], 'min')); c <= last; c += 1) hiddenColumns.add(c - 1)
  }
  for (const m of xml.matchAll(/<(?:\w+:)?row(?:\s([^>]*?))?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?row>)/g)) {
    if (isOn(attrOf(m[1] ?? '', 'hidden'))) hiddenRows.add(rows.length)
    const cells: Cell[] = []
    for (const c of (m[2] ?? '').matchAll(/<(?:\w+:)?c(?:\s([^>]*?))?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
      const attrs = c[1] ?? ''
      const ref = attrOf(attrs, 'r')
      const at = ref ? columnIndex(ref) : cells.length
      if (at > 16_383) continue
      while (cells.length < at) cells.push({ value: '', shown: '' })
      cells[at] = readCell(attrs, c[2] ?? '', book)
      // An answer that is no letters at all is marked as text.
      if (!cells[at].value && /<(?:\w+:)?f[\s>/]/.test(c[2] ?? '') && attrOf(attrs, 't') !== 'str') unsolved += 1
    }
    rows.push(cells)
  }
  const width = rows.reduce((n, row) => Math.max(n, row.length), 0)
  const grid = (part: keyof Cell) => rows.map((row) => Array.from({ length: width }, (_, c) => row[c]?.[part] ?? ''))
  return { rows: grid('value'), shown: grid('shown'), hiddenRows, hiddenColumns, unsolved }
}

const DEVICE: CellLocale = {
  shortDate: (date) => showDate(date, { day: 'numeric', month: 'numeric', year: 'numeric', timeZone: 'UTC' }),
}

export async function readXlsxWorkbook(bytes: Uint8Array): Promise<XlsxSheet[]> {
  // Pictures and charts can be most of the file, and nothing here reads them.
  const files = await unzip(bytes, (name) => /\.(?:xml|rels)$/i.test(name))
  const decoder = new TextDecoder()
  const part = (name: string) => {
    const file = files.find((f) => f.name.toLowerCase() === name.toLowerCase())
    return file ? decoder.decode(file.data) : ''
  }
  const book: Book = {
    shared: textOf(part('xl/sharedStrings.xml'), 'si').map(cellWords),
    formats: cellFormats(part('xl/styles.xml')),
    date1904: /<(?:\w+:)?workbookPr\b[^>]*\bdate1904\s*=\s*["'](?:1|true)["']/.test(part('xl/workbook.xml')),
    locale: DEVICE,
  }
  const listed = parseWorkbookSheets(files)
  const fallback = files.filter((f) => /^xl\/worksheets\/sheet\d+\.xml$/.test(f.name))
  const targets: ListedSheet[] = listed.length
    ? listed
    : fallback.map((f, i) => ({ name: `Sheet${i + 1}`, path: f.name, hidden: false }))
  const out: XlsxSheet[] = []
  for (const { name, path, hidden } of targets) {
    // A sheet that is only a chart has no cells.
    if (/chartsheets\//.test(path)) continue
    const file = files.find((f) => f.name === path || f.name.endsWith(path.replace(/^xl\//, '')))
    if (file) out.push({ name, hidden, ...readSheet(decoder.decode(file.data), book) })
  }
  if (!out.length) throw new Error('No worksheet found in that .xlsx file.')
  return out
}

export async function readXlsx(bytes: Uint8Array, sheetName?: string): Promise<string[][]> {
  const sheets = await readXlsxWorkbook(bytes)
  if (sheetName) {
    const found = sheets.find((s) => s.name === sheetName)
    if (!found) throw new Error(`No sheet named “${sheetName}”.`)
    return found.rows
  }
  return sheets[0].rows
}

/** Re-exported so callers that already import from `xlsx` keep working. */
export { unzip }
