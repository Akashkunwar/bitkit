/**
 * Writes the pages a visitor picked, in their order, turned and cropped.
 *
 * One file stays the file it was as far as that is possible, with everything
 * around the pages. Joined files bring along what belongs to their pages.
 */
import type { PDFDocument, PDFPage } from '@cantoo/pdf-lib'
import type { CarryNotes } from './pdfCarry'
import { loadPdfLib } from './pdfLib'
import { loadPdf } from './pdfLoad'
import type { Share } from './pdfPagePlace'
import { openForChange, setCropShare, takePages } from './pdfPages'

export type Placed = {
  /** Counted from 0 in its own file. */
  page: number
  /** Quarter turns to the right, on top of how the page lies now. */
  turn?: number
  /** The part that stays in view, as shares of the page as it is shown after the turn. */
  crop?: Share
}

const isWhole = ({ x, y, w, h }: Share) => x <= 0.0005 && y <= 0.0005 && w >= 0.999 && h >= 0.999

export async function applyLook(page: PDFPage, { turn = 0, crop }: Pick<Placed, 'turn' | 'crop'>): Promise<void> {
  const { degrees } = await loadPdfLib()
  const quarter = ((turn % 4) + 4) % 4
  if (quarter) {
    const now = Math.round(page.getRotation().angle / 90) * 90
    page.setRotation(degrees((((now + quarter * 90) % 360) + 360) % 360))
  }
  if (crop && !isWhole(crop)) setCropShare(page, crop)
}

/** The chosen pages of one file. */
export async function arrangeDocument(
  bytes: Uint8Array,
  pages: readonly Placed[],
  notes?: CarryNotes,
): Promise<PDFDocument> {
  if (!pages.length) throw new Error('No pages in that range.')
  const { doc: src } = await loadPdf(bytes)
  const all = pages.length === src.getPageCount() && pages.every(({ page }, i) => page === i)
  const doc = all
    ? await openForChange(bytes, notes)
    : await takePages(
        src,
        pages.map(({ page }) => page),
        notes,
      )
  for (const [i, page] of doc.getPages().entries()) await applyLook(page, pages[i])
  return doc
}

export async function arrangeFile(
  bytes: Uint8Array,
  pages: readonly Placed[],
  notes?: CarryNotes,
): Promise<Uint8Array> {
  return (await arrangeDocument(bytes, pages, notes)).save()
}

export type JoinSource = {
  bytes: Uint8Array
  /** The file's own bookmarks go under one with this name. */
  heading?: string
}

/** Pages of several files in any order, also mixed. */
export async function joinPages(
  sources: readonly JoinSource[],
  order: readonly (Placed & { file: number })[],
  { notes, progress }: { notes?: CarryNotes; progress?: (done: number, total: number) => void } = {},
): Promise<Uint8Array> {
  if (!order.length) throw new Error('No pages in that range.')
  const { PDFDocument } = await loadPdfLib()
  const { carryInto } = await import('./pdfCarry')
  const out = await PDFDocument.create()
  const carry = carryInto(out)
  const copies = new Map<string, PDFPage>()
  for (const [file, { bytes, heading }] of sources.entries()) {
    progress?.(file, sources.length)
    const wanted = [...new Set(order.filter((item) => item.file === file).map(({ page }) => page))]
    if (!wanted.length) continue
    const { doc: src } = await loadPdf(bytes)
    const pages = await carry.copy(src, wanted, { heading })
    pages.forEach((page, i) => copies.set(`${file}.${wanted[i]}`, page))
  }
  for (const item of order) {
    const page = copies.get(`${item.file}.${item.page}`)
    if (!page) continue
    out.addPage(page)
    await applyLook(page, item)
  }
  carry.finish()
  if (notes) {
    notes.signatures += carry.notes.signatures
    notes.xfa ||= carry.notes.xfa
  }
  return out.save()
}
