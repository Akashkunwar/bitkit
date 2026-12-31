/** Pictures and PDFs as a row of pages for OCR: drawing them, reading them, and putting what was read into files. */
import type { PDFDocumentProxy } from 'pdfjs-dist'
import type { DocBlock } from './docBlocks'
import type { OcrLanguage } from './engineAssets'
import { decodeToCanvas, encodeCanvas } from './imagePixels'
import type { OcrLayout, OcrWord } from './ocr'
import { readPage, uprightCanvas, type PageOptions, type PageReading, type Upright } from './ocrPage'
import { correctWords } from './ocrWords'
import type { CarryNotes } from './pdfCarry'
import { destroyPdfJs, openPdf } from './pdfJs'
import { renderPageCanvas } from './pdfRaster'
import type { PicturePage, ReadPage } from './searchablePdf'

export type OcrSource = {
  id: number
  file: File
  /** The PDF, without its password. Null for a picture. */
  pdf: Uint8Array | null
  pages: number
}

export type OcrPage = PageReading & {
  /** The words can be corrected by hand. `words` stay as they were read. */
  text: string
  /** Dots of the picture that was read for each point of the PDF page. For a picture, for each of its own dots. */
  scale: number
  /** `text` is what the PDF page already held, and nothing was read. */
  own: boolean
  /** The page has text of its own that the words read here have to replace. */
  replace: boolean
}

/** Sharp enough for small print. More takes longer and reads no better. */
const READING_DPI = 250
const LONGEST = 4000
/** What goes into a new PDF: A4 at 260 dots an inch. */
const LONGEST_KEPT = 3000

type Drawn = { canvas: HTMLCanvasElement; scale: number }

/** Draws pages and keeps the last PDF open, so that going through it does not open it again for every page. */
export class PageDrawer {
  private last: { id: number; doc: Promise<PDFDocumentProxy> } | null = null

  doc(source: OcrSource): Promise<PDFDocumentProxy> {
    if (this.last?.id === source.id) return this.last.doc
    this.close()
    const doc = openPdf(source.pdf!.slice())
    // Forgotten when it fails, so that the next try is a new one.
    doc.catch(() => {
      if (this.last?.doc === doc) this.last = null
    })
    this.last = { id: source.id, doc }
    return doc
  }

  async draw(source: OcrSource, index: number, { dpi = READING_DPI, longest = LONGEST } = {}): Promise<Drawn> {
    if (!source.pdf) {
      const { canvas, width, fullWidth } = await decodeToCanvas(source.file, longest)
      return { canvas, scale: width / fullWidth }
    }
    const doc = await this.doc(source)
    const { width, height } = (await doc.getPage(index + 1)).getViewport({ scale: 1 })
    return renderPageCanvas(doc, index + 1, Math.min(dpi, (longest * 72) / Math.max(width, height)))
  }

  close(): void {
    const { last } = this
    this.last = null
    void last?.doc.then(destroyPdfJs, () => undefined)
  }
}

/** Below this, the text on a page with a picture is a page number or the name of a scanning app. */
const REAL_TEXT = 100

/** The text a PDF page already holds, or null for a scan. */
async function ownText(doc: PDFDocumentProxy, index: number): Promise<string | null> {
  const page = await doc.getPage(index + 1)
  const { items } = await page.getTextContent()
  const text = items
    .map((item) => ('str' in item ? item.str + (item.hasEOL ? '\n' : '') : ''))
    .join('')
    .trim()
  const letters = text.replace(/\s/g, '').length
  if (!letters) return null
  if (letters >= REAL_TEXT) return text
  const { OPS } = (await import('./pdfjsRuntime')).pdfjs
  const pictures: number[] = [OPS.paintImageXObject, OPS.paintInlineImageXObject, OPS.paintImageMaskXObject]
  const { fnArray } = await page.getOperatorList()
  return fnArray.some((op) => pictures.includes(op)) ? null : text
}

export type ReadOptions = PageOptions & {
  /** Quarter turns the visitor gave the page. The tool then no longer decides which way is up. */
  byHand?: number
  /** Read pages that already have text as well, and put the new words in place of the old. */
  again?: boolean
}

export async function readSourcePage(
  drawer: PageDrawer,
  source: OcrSource,
  index: number,
  { byHand, again = false, ...options }: ReadOptions,
): Promise<OcrPage> {
  const own = source.pdf ? await ownText(await drawer.doc(source), index) : null
  if (own !== null && !again) {
    return {
      own: true,
      replace: false,
      text: own,
      words: [],
      confidence: 100,
      turn: 0,
      tilt: 0,
      width: 0,
      height: 0,
      scale: 1,
    }
  }
  const { canvas, scale } = await drawer.draw(source, index)
  options.signal?.throwIfAborted()
  const turned = byHand === undefined ? canvas : uprightCanvas(canvas, { turn: byHand, tilt: 0 })
  try {
    const reading = await readPage(turned, { ...options, autoTurn: options.autoTurn && byHand === undefined })
    return { ...reading, turn: (reading.turn + (byHand ?? 0)) % 4, scale, own: false, replace: own !== null }
  } finally {
    canvas.width = 0
    turned.width = 0
  }
}

/** The page as it stands after reading, for the screen. */
export async function drawUpright(
  drawer: PageDrawer,
  source: OcrSource,
  index: number,
  upright: Upright,
  longest: number,
): Promise<HTMLCanvasElement> {
  const { canvas } = await drawer.draw(source, index, { longest })
  if (!upright.turn && !upright.tilt) return canvas
  const shown = uprightCanvas(canvas, upright)
  canvas.width = 0
  return shown
}

async function asPicture(drawer: PageDrawer, source: OcrSource, index: number, page: OcrPage): Promise<PicturePage> {
  const canvas = await drawUpright(drawer, source, index, page, LONGEST_KEPT)
  const jpeg = new Uint8Array(await (await encodeCanvas(canvas, 'image/jpeg', 0.88)).arrayBuffer())
  canvas.width = 0
  return { jpeg, width: page.width, height: page.height, words: corrected(page) }
}

const corrected = (page: OcrPage): OcrWord[] => correctWords(page.words, page.text)

export type ReadSource = { source: OcrSource; pages: ReadonlyMap<number, OcrPage> }

/** One PDF whose pages can be searched. Pages of a PDF that were not read stay as they are. */
export async function searchablePdf(
  { source, pages }: ReadSource,
  language: OcrLanguage,
  onPage: () => void,
  signal: AbortSignal,
): Promise<{ bytes: Uint8Array; notes: CarryNotes }> {
  const notes: CarryNotes = { signatures: 0, xfa: false }
  const { addTextToPdf, picturesToSearchablePdf } = await import('./searchablePdf')
  const drawer = new PageDrawer()
  try {
    if (!source.pdf) {
      const picture = await asPicture(drawer, source, 0, pages.get(0)!)
      onPage()
      return { bytes: await picturesToSearchablePdf([picture], language), notes }
    }
    const read = new Map<number, ReadPage | PicturePage>()
    for (const [index, page] of pages) {
      signal.throwIfAborted()
      if (page.replace) read.set(index, await asPicture(drawer, source, index, page))
      else if (!page.own) read.set(index, { ...page, words: corrected(page) })
      onPage()
    }
    return read.size ? await addTextToPdf(source.pdf, read, language) : { bytes: source.pdf, notes }
  } finally {
    drawer.close()
  }
}

/** Lines of a page as paragraphs, so that they flow again in a word processor. A receipt keeps its lines. */
export function textBlocks(pages: string[], layout: OcrLayout): DocBlock[] {
  return pages.flatMap((text, i): DocBlock[] => {
    const parts = layout === 'rows' ? text.split('\n') : text.split(/\n\s*\n/).map(joinLines)
    const blocks = parts
      .filter((part) => part.trim())
      .map((part): DocBlock => ({ kind: 'p', runs: [{ text: part.trim() }] }))
    return i ? [{ kind: 'break' }, ...blocks] : blocks
  })
}

const joinLines = (text: string) => text.replace(/(\p{Ll})-\n(?=\p{Ll})/gu, '$1').replace(/\s*\n\s*/g, ' ')
