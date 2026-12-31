/**
 * One entry point from "a file the user dropped" to the shared block model.
 *
 * Everything here runs on the file's bytes in this tab. Each kind of file has
 * a reader of its own, loaded when the first file of that kind comes.
 */
import { blocksToText, type DocBlock } from './docBlocks'
import type { Cut } from './docPicture'
import { isOldContainer, lose, OfficeError, type Lost } from './officeXml'
import type { SlideDeck } from './slides'

export type SourceKind =
  'docx' | 'pptx' | 'xlsx' | 'odt' | 'odp' | 'ods' | 'csv' | 'markdown' | 'html' | 'rtf' | 'epub' | 'eml' | 'text'

export const OFFICE_ACCEPT =
  '.docx,.docm,.dotx,.pptx,.pptm,.ppsx,.potx,.xlsx,.xlsm,.odt,.ott,.odp,.otp,.ods,.ots,.csv,.tsv,.md,.markdown,.html,.htm,.xhtml,.rtf,.epub,.eml,.txt,text/plain,text/markdown,text/html,text/csv,message/rfc822,application/epub+zip'

const BY_EXTENSION: Record<string, SourceKind> = {
  ...{ docx: 'docx', docm: 'docx', dotx: 'docx', dotm: 'docx' },
  ...{ pptx: 'pptx', pptm: 'pptx', ppsx: 'pptx', ppsm: 'pptx', potx: 'pptx' },
  ...{ xlsx: 'xlsx', xlsm: 'xlsx', xltx: 'xlsx' },
  ...{ odt: 'odt', ott: 'odt', odp: 'odp', otp: 'odp', ods: 'ods', ots: 'ods' },
  ...{ csv: 'csv', tsv: 'csv', md: 'markdown', markdown: 'markdown' },
  ...{ html: 'html', htm: 'html', xhtml: 'html', rtf: 'rtf', epub: 'epub', eml: 'eml', txt: 'text', log: 'text' },
}

const BY_TYPE: Record<string, SourceKind> = {
  'text/html': 'html',
  'text/markdown': 'markdown',
  'text/csv': 'csv',
  'text/rtf': 'rtf',
  'application/rtf': 'rtf',
  'application/epub+zip': 'epub',
  'message/rfc822': 'eml',
}

export const SOURCE_LABEL: Record<SourceKind, string> = {
  docx: 'Word document',
  pptx: 'PowerPoint deck',
  xlsx: 'Excel workbook',
  odt: 'OpenDocument text',
  odp: 'OpenDocument slides',
  ods: 'OpenDocument spreadsheet',
  csv: 'Delimited text',
  markdown: 'Markdown',
  html: 'HTML',
  rtf: 'Rich text',
  epub: 'EPUB book',
  eml: 'E-mail',
  text: 'Plain text',
}

export const SOURCE_LABEL_HI: Record<SourceKind, string> = {
  docx: 'Word दस्तावेज़',
  pptx: 'PowerPoint स्लाइड',
  xlsx: 'Excel वर्कबुक',
  odt: 'OpenDocument टेक्स्ट',
  odp: 'OpenDocument स्लाइड',
  ods: 'OpenDocument स्प्रेडशीट',
  csv: 'CSV टेबल',
  markdown: 'Markdown',
  html: 'HTML',
  rtf: 'रिच टेक्स्ट',
  epub: 'EPUB किताब',
  eml: 'ई-मेल',
  text: 'सादा टेक्स्ट',
}

export function detectSource(file: File): SourceKind | null {
  const ext = file.name.toLowerCase().split('.').pop() ?? ''
  const known = BY_EXTENSION[ext] ?? BY_TYPE[file.type]
  if (known) return known
  return file.type.startsWith('text/') ? 'text' : null
}

const NUMBER =
  /^[-+(]?\s*[^\s\d\p{L}.,()%-]{0,3}\s*[-+]?\d[\d.,'\u00a0\u202f ]*(?:e[-+]?\d+)?\s*(?:%|[^\s\d\p{L}.,()%-]{0,3})?\)?$/iu

/** Columns that hold numbers, below their names. They are read from the right. */
export function numberColumns(rows: string[][]): boolean[] {
  const width = rows.reduce((most, row) => Math.max(most, row.length), 0)
  return Array.from({ length: width }, (_, c) => {
    const cells = rows.slice(1).flatMap((row) => (row[c]?.trim() ? [row[c].trim()] : []))
    return cells.length > 0 && cells.filter((cell) => NUMBER.test(cell)).length >= cells.length * 0.8
  })
}

function tableBlock(source: string[][]): DocBlock[] {
  const rows = source.filter((row) => row.some((cell) => cell.trim()))
  const used = rows.reduce((most, row) => Math.max(most, row.findLastIndex((cell) => cell.trim()) + 1), 0)
  if (!rows.length) return []
  const right = numberColumns(rows)
  return [
    {
      kind: 'table',
      rows: rows.map((row) => Array.from({ length: used }, (_, c) => row[c] ?? '')),
      header: rows.length > 1,
      ...(right.some(Boolean) ? { right } : {}),
    },
  ]
}

function textBlocks(text: string): DocBlock[] {
  return text
    .replace(/\r\n?/g, '\n')
    .replaceAll('\f', '\n\n')
    .split(/\n[ \t]*\n+/)
    .map((part) => part.replace(/[ \t]+$/gm, '').replace(/^\n+|\n+$/g, ''))
    .filter((part) => part.trim())
    .map((part): DocBlock => {
      const lines = part.split('\n')
      // Lines that all end near the same place were broken by a program, so they flow together again.
      const full = lines.slice(0, -1)
      const folded = full.length > 1 && full.every((line) => line.length >= 50 && line.length <= 100)
      return { kind: 'p', runs: [{ text: folded ? lines.map((line) => line.trim()).join(' ') : part }] }
    })
}

/** One letter for each byte, which is how an RTF file is written. */
function byteText(bytes: Uint8Array): string {
  let out = ''
  for (let at = 0; at < bytes.length; at += 0x8000) out += String.fromCharCode(...bytes.subarray(at, at + 0x8000))
  return out
}

export type ReadFile = {
  kind: SourceKind
  blocks: DocBlock[]
  /** What the file has that did not come along. */
  lost: Lost
  /** The slides as they look, when the file is a presentation. */
  deck?: SlideDeck
}

function sheetBlocks(sheets: { name: string; shown: string[][] }[], language: 'en' | 'hi'): DocBlock[] {
  return sheets.flatMap((sheet, index): DocBlock[] => {
    const table = tableBlock(sheet.shown)
    return [
      ...(index ? [{ kind: 'break' as const }] : []),
      { kind: 'h', level: 2, runs: [{ text: sheet.name }] },
      ...(table.length
        ? table
        : [
            {
              kind: 'p' as const,
              runs: [{ text: language === 'hi' ? 'यह शीट ख़ाली है।' : 'Empty sheet.', italic: true }],
            },
          ]),
    ]
  })
}

function oldFile(name: string): OfficeError {
  const ext = name.toLowerCase().split('.').pop() ?? ''
  const modern = /^(?:docx|xlsx|pptx|docm|xlsm|pptm)$/.test(ext)
  if (modern) {
    return new OfficeError(
      `“${name}” is locked with a password. Open it in Office, save it without the password, and try again.`,
      `“${name}” पासवर्ड से बंद है। इसे Office में खोलें, बिना पासवर्ड सेव करें और फिर कोशिश करें।`,
    )
  }
  const better = ext === 'xls' ? '.xlsx' : ext === 'ppt' || ext === 'pps' ? '.pptx' : '.docx'
  return new OfficeError(
    `“${name}” is in the old Office format from before 2007, which browsers cannot read. Open it in Office, LibreOffice or Google Docs, save it as ${better}, and use that file.`,
    `“${name}” 2007 से पहले वाले पुराने Office रूप में है, जिसे ब्राउज़र नहीं पढ़ सकता। इसे Office, LibreOffice या Google Docs में खोलकर ${better} में सेव करें और वही फ़ाइल डालें।`,
  )
}

export async function fileToBlocks(file: File, language: 'en' | 'hi' = 'en'): Promise<ReadFile> {
  const kind = detectSource(file)
  const old = /\.(?:doc|dot|xls|ppt|pps)$/i.test(file.name)
  if (!kind && !old) {
    throw new OfficeError(
      `“${file.name}” is not a kind of file this tool can read. It reads Word, PowerPoint, Excel, OpenDocument, EPUB, e-mail (.eml), CSV, Markdown, HTML, RTF and plain text.`,
      `“${file.name}” ऐसी फ़ाइल नहीं है जिसे यह टूल पढ़ सके। यह Word, PowerPoint, Excel, OpenDocument, EPUB, ई-मेल (.eml), CSV, Markdown, HTML, RTF और सादा टेक्स्ट पढ़ता है।`,
    )
  }
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (!bytes.length) throw new OfficeError(`“${file.name}” is empty.`, `“${file.name}” ख़ाली है।`)
  if (isOldContainer(bytes)) throw oldFile(file.name)
  // Many programs give web pages and tables the ending .xls or .doc.
  if (!kind) {
    const start = byteText(bytes.subarray(0, 400))
    if (/^\s*\{\\rtf/.test(start)) return readFor('rtf', file, bytes, language)
    if (/<(?:html|table|!doctype|head|meta)\b/i.test(start)) return readFor('html', file, bytes, language)
    if (start.startsWith('PK'))
      return readFor(/\.x/i.test(file.name) ? 'xlsx' : /\.p/i.test(file.name) ? 'pptx' : 'docx', file, bytes, language)
    if (/\.xls$/i.test(file.name) && /[\t,;]/.test(start) && !/\0/.test(start))
      return readFor('csv', file, bytes, language)
    throw oldFile(file.name)
  }
  return readFor(kind, file, bytes, language)
}

/** Words added to a document, such as the heading over its notes, are in Hindi only where the document is. */
async function readFor(kind: SourceKind, file: File, bytes: Uint8Array, language: 'en' | 'hi'): Promise<ReadFile> {
  const read = await readAs(kind, file, bytes, 'en')
  const hindi = language === 'hi' && /[\u0900-\u097f]/.test(blocksToText(read.blocks))
  return hindi ? readAs(kind, file, bytes, 'hi') : read
}

async function readAs(kind: SourceKind, file: File, bytes: Uint8Array, language: 'en' | 'hi'): Promise<ReadFile> {
  switch (kind) {
    case 'docx':
      return { kind, ...(await (await import('./docxRead')).readWordFile(bytes, language)) }
    case 'odt':
      return { kind, ...(await (await import('./odf')).readOdt(bytes, language)) }
    case 'rtf':
      return { kind, ...(await import('./rtf')).readRtf(byteText(bytes), language) }
    case 'epub':
      return { kind, ...(await (await import('./epubBlocks')).readEpub(bytes)) }
    case 'eml':
      return { kind, ...(await import('./eml')).readEml(bytes, language) }
    case 'pptx':
    case 'odp': {
      const { deck, lost } =
        kind === 'pptx'
          ? await (await import('./slidesPptx')).readPptx(bytes)
          : await (await import('./slidesOdp')).readOdp(bytes)
      const [{ deckBlocks }, { cutPicture }] = await Promise.all([import('./slides'), import('./docPicture')])
      const cuts = new Map<DocBlock, Cut>()
      const blocks: DocBlock[] = []
      for (const block of deckBlocks(deck, language, cuts)) {
        const cut = block.kind === 'image' && cuts.get(block)
        blocks.push(cut ? await cutPicture(block, cut) : block)
      }
      return { kind, blocks, lost, deck }
    }
    case 'ods': {
      const { sheets, lost } = await (await import('./odf')).readOds(bytes)
      return { kind, blocks: sheetBlocks(sheets, language), lost }
    }
    case 'xlsx': {
      const all = await (await import('./xlsx')).readXlsxWorkbook(bytes)
      const lost: Lost = {}
      const open = all.filter((sheet) => !sheet.hidden)
      lose(lost, 'hiddenSheets', all.length - open.length)
      for (const { unsolved } of open) lose(lost, 'formulas', unsolved)
      const sheets = open.map(({ name, shown, hiddenRows, hiddenColumns }) => {
        if (!hiddenRows.size && !hiddenColumns.size) return { name, shown }
        const secret = shown.some((row, r) =>
          row.some((cell, c) => cell.trim() && (hiddenRows.has(r) || hiddenColumns.has(c))),
        )
        if (secret) lose(lost, 'hiddenCells')
        return {
          name,
          shown: shown.filter((_, r) => !hiddenRows.has(r)).map((row) => row.filter((_, c) => !hiddenColumns.has(c))),
        }
      })
      return { kind, blocks: sheetBlocks(sheets, language), lost }
    }
  }

  const text = (await (await import('./textEncoding')).readText(file)).text
  const lost: Lost = {}
  if (kind === 'csv') {
    const { detectDelimiter, tableFromCsv } = await import('./table')
    const { headers, rows } = tableFromCsv(text, detectDelimiter(text))
    return { kind, blocks: tableBlock([headers, ...rows]), lost }
  }
  if (kind === 'text') return { kind, blocks: textBlocks(text), lost }
  const [{ blocksFromHtml }, { renderMarkdown, sanitizeHtml }] = await Promise.all([
    import('./pdf'),
    import('./markdown'),
  ])
  const html = kind === 'markdown' ? renderMarkdown(text) : sanitizeHtml(text)
  // Pictures beside the file or on the web are not in it. Markup of its own document loads nothing.
  const page = document.implementation.createHTMLDocument('')
  page.body.innerHTML = html
  const outside = [...page.querySelectorAll('img')]
    .map((image) => image.getAttribute('src') ?? '')
    .filter((src) => src && !src.startsWith('data:'))
  lose(lost, 'webPictures', outside.length)
  return { kind, blocks: blocksFromHtml(html), lost }
}
