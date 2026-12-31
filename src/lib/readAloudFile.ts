/** Turns a file into parts that can be read aloud: the pages of a PDF, or the chapters of a book or document. */

import type { DocBlock } from './docBlocks'
import type { EpubError } from './epubText'
import { isLoadFailure } from './loadFailure'

export const READ_ALOUD_ACCEPT =
  '.pdf,.docx,.epub,.txt,.md,.markdown,.rtf,.html,.htm,.pptx,application/pdf,application/epub+zip,text/plain'

export type BookPart = {
  /** Empty when the file gives it no name. */
  title: string
  text: string
  /** The page of a PDF, from 1. Empty pages are left out, so the numbers can skip. */
  page?: number
}

export type Book = {
  /** Made from the contents, so the same file is known again under any name. */
  id: string
  name: string
  kind: 'pages' | 'chapters'
  parts: BookPart[]
}

export class ReadFileError extends Error {
  /** `scan` is a PDF of pictures, `locked` a book with copy protection. */
  constructor(readonly code: 'scan' | 'empty' | 'locked' | 'unreadable' | 'kind') {
    super(code)
    this.name = 'ReadFileError'
  }
}

/** Letters in a part when a long text has no chapters: about twenty minutes of listening. */
const LONG = 18_000

/** The first line of a chapter in a plain text file. */
const CHAPTER_LINE =
  /^[ \t]*(?:chapter|part|book|अध्याय|भाग)[ \t]+(?:(?:\d+|[ivxlc]+|one|two|three|four|five|six|seven|eight|nine|ten)\b|[०-९]+)[^\n]{0,70}$/i

/** Cuts a long text between paragraphs, or at a space when a single paragraph is too long. */
function cutLong(text: string, max = LONG): string[] {
  const parts: string[] = []
  let rest = text
  while (rest.length > max * 1.3) {
    const cut = [rest.lastIndexOf('\n\n', max), rest.lastIndexOf('\n', max), rest.lastIndexOf(' ', max)].find(
      (at) => at > max / 2,
    )
    const at = cut ?? max
    parts.push(rest.slice(0, at).trim())
    rest = rest.slice(at).trim()
  }
  if (rest.trim()) parts.push(rest.trim())
  return parts
}

/** Chapters of a plain text, by its own "Chapter 1" lines when it has them. */
export function textParts(text: string): BookPart[] {
  const plain = text.replace(/\r\n?/g, '\n').trim()
  // Only after an empty line, and not with another one below: that is a table of contents.
  const starts = [...plain.matchAll(/(?:^|\n[ \t]*\n)([^\n]+)(?=\n|$)/g)]
    .filter((match) => {
      const below = plain.slice(match.index + match[0].length + 1).split('\n', 1)[0]
      return CHAPTER_LINE.test(match[1]) && !CHAPTER_LINE.test(below)
    })
    .map((match) => match.index + match[0].length - match[1].length)
  if (starts.length < 2) return cutLong(plain).map((part) => ({ title: '', text: part }))
  const parts = [0, ...starts.filter((at) => at > 0)].map((at, i, list) => plain.slice(at, list[i + 1]).trim())
  return parts.filter(Boolean).map((part) => {
    const first = part.split('\n')[0].trim()
    return { title: CHAPTER_LINE.test(first) ? first : '', text: part }
  })
}

function blockSpeech(block: DocBlock): string {
  if (block.kind === 'break' || block.kind === 'image') return ''
  if (block.kind === 'pre') return block.text
  if (block.kind === 'table') {
    return block.rows.map((row) => row.filter((cell) => cell.trim()).join(', ')).join('\n\n')
  }
  return block.runs.map((run) => run.text).join('')
}

const joinBlocks = (blocks: DocBlock[]) =>
  blocks
    .map((block) => blockSpeech(block).trim())
    .filter(Boolean)
    .join('\n\n')

/** Chapters of a document, by the largest kind of heading that it uses more than once. */
export function blockParts(blocks: DocBlock[]): BookPart[] {
  const counts = [0, 0, 0, 0, 0]
  for (const block of blocks) if (block.kind === 'h') counts[block.level] += 1
  const level = counts.findIndex((count) => count > 1)
  if (level < 0) return cutLong(joinBlocks(blocks)).map((text) => ({ title: '', text }))
  const parts: BookPart[] = []
  let open: { title: string; blocks: DocBlock[] } = { title: '', blocks: [] }
  const close = () => {
    const text = joinBlocks(open.blocks)
    if (text) parts.push({ title: open.title, text })
  }
  for (const block of blocks) {
    if (block.kind === 'h' && block.level <= level) {
      close()
      open = { title: blockSpeech(block).trim(), blocks: [] }
    }
    open.blocks.push(block)
  }
  close()
  return parts
}

async function fingerprint(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes as BufferSource)
  return [...new Uint8Array(digest).subarray(0, 12)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

async function pdfParts(
  bytes: Uint8Array,
  password: string | undefined,
  onProgress: (fraction: number) => void,
): Promise<BookPart[]> {
  const [{ destroyPdfJs, openPdf }, { extractPdfText }] = await Promise.all([import('./pdfJs'), import('./pdfText')])
  const doc = await openPdf(bytes, password)
  try {
    const { blocks, hasTextLayer } = await extractPdfText(doc, { pageBreaks: true }, (page, total) =>
      onProgress(page / total),
    )
    if (!hasTextLayer) throw new ReadFileError('scan')
    const pages: DocBlock[][] = [[]]
    for (const block of blocks) {
      if (block.kind === 'break') pages.push([])
      else pages[pages.length - 1].push(block)
    }
    return pages
      .map((page, i) => ({ title: '', text: joinBlocks(page), page: i + 1 }))
      .filter((page) => page.text.trim())
  } finally {
    await destroyPdfJs(doc)
  }
}

/** Rejects with a PdfPasswordError when a PDF needs a password, and with a ReadFileError for everything else. */
export async function readBook(
  file: File,
  password?: string,
  onProgress: (fraction: number) => void = () => undefined,
): Promise<Book> {
  const ending = file.name.toLowerCase().split('.').pop() ?? ''
  try {
    const bytes = new Uint8Array(await file.arrayBuffer())
    if (!bytes.length) throw new ReadFileError('empty')
    const isPdf = ending === 'pdf' || file.type === 'application/pdf'
    let parts: BookPart[]
    if (isPdf) parts = await pdfParts(bytes, password, onProgress)
    else if (ending === 'epub' || file.type === 'application/epub+zip') {
      parts = await (await import('./epubText')).epubChapters(bytes)
    } else if (
      ending === 'txt' ||
      ending === 'text' ||
      (file.type === 'text/plain' && !/^(md|markdown)$/.test(ending))
    ) {
      parts = textParts((await (await import('./textEncoding')).readText(file)).text)
    } else {
      const { detectSource, fileToBlocks } = await import('./office')
      if (!detectSource(file)) throw new ReadFileError('kind')
      parts = blockParts((await fileToBlocks(file)).blocks)
    }
    if (!parts.length) throw new ReadFileError('empty')
    return { id: await fingerprint(bytes), name: file.name, kind: isPdf ? 'pages' : 'chapters', parts }
  } catch (error) {
    if (error instanceof ReadFileError || isLoadFailure(error)) throw error
    const { name, code } = (error ?? {}) as { name?: string; code?: EpubError['code'] }
    if (name === 'PdfPasswordError') throw error
    throw new ReadFileError(name === 'EpubError' && code === 'locked' ? 'locked' : 'unreadable')
  }
}

/** Where the reading of a file stopped. Neither its name nor its words are kept. */
export type ReadingPlace = {
  id: string
  /** Counted from 0. */
  part: number
  /** Letters into the part. */
  at: number
  saved: number
}

export const PLACES_KEY = 'read-aloud-places'
const PLACES = 30

export function keepPlace(list: ReadingPlace[], place: ReadingPlace): ReadingPlace[] {
  return [place, ...list.filter((item) => item.id !== place.id)].slice(0, PLACES)
}

/** The kept place, if the file still has it. */
export function findPlace(list: ReadingPlace[], book: Book): ReadingPlace | null {
  const place = list.find((item) => item.id === book.id)
  if (!place || !book.parts[place.part]) return null
  if (place.part === 0 && place.at === 0) return null
  return place.at < book.parts[place.part].text.length ? place : { ...place, at: 0 }
}
