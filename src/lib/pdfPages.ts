import type { PDFDocument, PDFPage } from '@cantoo/pdf-lib'
import { plainDigits } from './digits'
import type { CarryNotes } from './pdfCarry'
import { loadPdf } from './pdfLoad'
import { loadPdfLib } from './pdfLib'
import { placeOfPage, shareToRect, type Share } from './pdfPagePlace'

export async function inspectPdf(bytes: Uint8Array): Promise<{ pages: number; encrypted: boolean }> {
  const { doc, encrypted } = await loadPdf(bytes)
  return { pages: doc.getPageCount(), encrypted }
}

export async function pdfPageCount(bytes: Uint8Array): Promise<number> {
  return (await inspectPdf(bytes)).pages
}

/**
 * A new document with only these pages and nothing of the ones left out, but
 * with the bookmarks, form fields and title that go with them.
 * `src` is changed in place, so load it again before using it for anything else.
 */
export async function takePages(src: PDFDocument, indices: number[], notes?: CarryNotes): Promise<PDFDocument> {
  const { PDFDocument } = await loadPdfLib()
  const { carryInto } = await import('./pdfCarry')
  const out = await PDFDocument.create()
  const carry = carryInto(out)
  for (const page of await carry.copy(src, indices)) out.addPage(page)
  carry.finish()
  addNotes(notes, carry.notes)
  return out
}

function addNotes(notes: CarryNotes | undefined, found: CarryNotes): void {
  if (!notes) return
  notes.signatures += found.signatures
  notes.xfa ||= found.xfa
}

/**
 * Opens a file whose pages stay where they are. One that is signed is rebuilt
 * first: the change ends the signature, and readers would warn about a broken one.
 */
export async function openForChange(
  bytes: Uint8Array,
  notes?: CarryNotes,
  updateMetadata = true,
): Promise<PDFDocument> {
  const { doc } = await loadPdf(bytes, updateMetadata)
  const { countSignatures } = await import('./pdfObjects')
  return countSignatures(doc) ? takePages(doc, doc.getPageIndices(), notes) : doc
}

export type MergeOptions = {
  /** A name for each file. The file's own bookmarks go under one with that name. */
  headings?: string[]
  /** Filled with what could not come along. */
  notes?: CarryNotes
}

export async function mergePdfs(files: Uint8Array[], { headings, notes }: MergeOptions = {}): Promise<Uint8Array> {
  if (!files.length) throw new Error('Drop at least one PDF.')
  const { PDFDocument } = await loadPdfLib()
  const { carryInto } = await import('./pdfCarry')
  const out = await PDFDocument.create()
  const carry = carryInto(out)
  for (const [i, bytes] of files.entries()) {
    const { doc: src } = await loadPdf(bytes)
    for (const page of await carry.copy(src, src.getPageIndices(), { heading: headings?.[i] })) out.addPage(page)
  }
  carry.finish()
  addNotes(notes, carry.notes)
  return out.save()
}

export async function extractPages(bytes: Uint8Array, indices: number[], notes?: CarryNotes): Promise<Uint8Array> {
  const { doc: src } = await loadPdf(bytes)
  const count = src.getPageCount()
  const unique = [...new Set(indices.filter((i) => i >= 0 && i < count))]
  if (!unique.length) throw new Error('No pages in that range.')
  return (await takePages(src, unique, notes)).save()
}

export async function splitPdf(bytes: Uint8Array, notes?: CarryNotes): Promise<{ index: number; bytes: Uint8Array }[]> {
  const out: { index: number; bytes: Uint8Array }[] = []
  const { twinOf } = await import('./pdfObjects')
  // Taking pages uses up the document. Halving it needs far fewer copies than one for every page.
  const halve = async (src: PDFDocument): Promise<void> => {
    const all = src.getPageIndices()
    if (all.length < 2) {
      out.push({ index: out.length, bytes: await src.save() })
      return
    }
    const middle = Math.ceil(all.length / 2)
    const spare = twinOf(src)
    await halve(await takePages(src, all.slice(0, middle)))
    await halve(await takePages(spare, all.slice(middle)))
  }
  const { doc } = await loadPdf(bytes)
  await halve(await takePages(doc, doc.getPageIndices(), notes))
  return out
}

export type PageMargins = { top: number; right: number; bottom: number; left: number }

/** PDF crop box. Origin is the bottom-left of the page, in points. */
export function cropBox(
  pageWidth: number,
  pageHeight: number,
  margin: PageMargins,
): { x: number; y: number; width: number; height: number } {
  const width = pageWidth - margin.left - margin.right
  const height = pageHeight - margin.top - margin.bottom
  if (!(width >= 1) || !(height >= 1)) throw new Error('Those margins leave no page.')
  return { x: margin.left, y: margin.bottom, width, height }
}

/** Leaves only this part of the page in view. What is outside stays in the file, unseen. */
export function setCropShare(page: PDFPage, share: Share): void {
  const { x, y, width, height } = shareToRect(share, placeOfPage(page))
  // A thousandth of a point is finer than any printer.
  const [left, bottom, wide, high] = [x, y, width, height].map((value) => Math.round(value * 1000) / 1000)
  if (!(wide >= 1) || !(high >= 1)) throw new Error('Those margins leave no page.')
  page.setCropBox(left, bottom, wide, high)
}

/**
 * Cuts margins, in points, off what a reader shows of every page: "top" is the
 * top of the page as it lies on the screen, also when it is turned or was
 * cropped before. The file is not re-rendered.
 */
export async function cropPdf(bytes: Uint8Array, margin: PageMargins, notes?: CarryNotes): Promise<Uint8Array> {
  const doc = await openForChange(bytes, notes)
  for (const page of doc.getPages()) {
    const { width: w, height: h } = placeOfPage(page)
    const kept = cropBox(w, h, margin)
    const share = { x: margin.left / w, y: margin.top / h, w: kept.width / w, h: kept.height / h }
    setCropShare(page, share)
  }
  return doc.save()
}

/** Parse 1-based ranges like `1-3,5,8-9` into 0-based page indices. */
export function parsePageRange(input: string, pageCount: number): number[] {
  // These sentences are shown as they are, so they come in the language of the page.
  const hindi = typeof document !== 'undefined' && document.documentElement.lang === 'hi'
  const parts = plainDigits(input)
    .replace(/[–—−]/g, '-')
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean)
  const indices: number[] = []
  for (const part of parts) {
    const m = part.match(/^(\d+)(?:\s*-\s*(\d+))?$/)
    if (!m) {
      throw new Error(
        hindi
          ? `“${part}” कोई पेज नहीं है। पेज ऐसे लिखें: 1-3, 5।`
          : `“${part}” is not a page. Write pages like this: 1-3, 5.`,
      )
    }
    const start = Number(m[1])
    const end = m[2] ? Number(m[2]) : start
    const from = Math.min(start, end)
    const to = Math.max(start, end)
    if (from < 1 || to > pageCount) {
      throw new Error(hindi ? `पेज 1 से ${pageCount} के बीच होने चाहिए।` : `Pages must be between 1 and ${pageCount}.`)
    }
    for (let n = from; n <= to; n += 1) indices.push(n - 1)
  }
  return indices
}
