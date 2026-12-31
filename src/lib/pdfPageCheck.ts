/**
 * Did everything on a page really get drawn?
 *
 * When pdf.js cannot decode a picture it logs a warning, leaves a gap and
 * reports success. That is fine for looking at a page and terrible for saving
 * one: a scan is one picture per page, so the gap is the whole page. Anything
 * that saves a drawn page calls assertPageDrawn straight after drawing it.
 */
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist'
import type { Language } from './i18n'
import { missingPdfFiles, openStrictCopy, pdfOpenedWith } from './pdfJs'

/** `offline`: a decoder file did not download, so trying again can work. `unreadable`: the picture itself is damaged. */
export type PageProblem = 'offline' | 'unreadable'

export function pageProblemMessage(problem: PageProblem, pages: number[], language: Language = 'en'): string {
  const list = pages.join(', ')
  if (problem === 'offline') {
    return language === 'hi'
      ? 'इस PDF को पढ़ने के लिए एक छोटी फ़ाइल चाहिए जो अभी डाउनलोड नहीं हो सकी। इंटरनेट से जुड़कर फिर कोशिश करें। कुछ भी सेव नहीं हुआ।'
      : 'This PDF needs a small extra file that could not be downloaded. Connect to the internet and try again. Nothing was saved.'
  }
  if (language === 'hi') {
    return `पेज ${list} की एक तस्वीर पढ़ी नहीं जा सकी, इसलिए कुछ भी सेव नहीं हुआ। आपकी असली फ़ाइल वैसी ही है।`
  }
  return `A picture on page ${list} could not be read, so nothing was saved. Your original file is unchanged.`
}

export class PageDrawError extends Error {
  readonly problem: PageProblem
  readonly pages: number[]

  constructor(problem: PageProblem, pages: number[]) {
    super(pageProblemMessage(problem, pages))
    this.name = 'PageDrawError'
    this.problem = problem
    this.pages = pages
  }
}

export function isPageDrawError(err: unknown): err is PageDrawError {
  return err instanceof PageDrawError
}

async function hasMissingPicture(page: PDFPageProxy): Promise<boolean> {
  // A picture that failed to decode is delivered as null.
  for (const [, data] of page.objs) if (data === null) return true
  // Pictures used on several pages are kept per document, so check this page is one of them.
  const shared = new Set<unknown>()
  for (const [id, data] of page.commonObjs) if (data === null) shared.add(id)
  if (!shared.size) return false
  const { argsArray } = await page.getOperatorList()
  return argsArray.some((args) => Array.isArray(args) && args.some((arg) => shared.has(arg)))
}

function includesName(bytes: Uint8Array, name: string): boolean {
  const wanted = [...name].map((ch) => ch.charCodeAt(0))
  for (let at = bytes.indexOf(wanted[0]); at !== -1; at = bytes.indexOf(wanted[0], at + 1)) {
    if (wanted.every((code, i) => bytes[at + i] === code)) return true
  }
  return false
}

/**
 * Does the file hold one-colour pictures stored as stencils, as fax and
 * black-and-white scans often are? The entry that says so is never compressed
 * or encrypted, so a byte search finds it.
 */
export function hasScanStencils(bytes: Uint8Array): boolean {
  const filters = ['/JBIG2Decode', '/CCITTFaxDecode', '/JPXDecode', '/DCTDecode']
  return includesName(bytes, '/ImageMask') && filters.some((filter) => includesName(bytes, filter))
}

const stencilFiles = new WeakMap<PDFDocumentProxy, Promise<boolean>>()

function usesScanStencils(doc: PDFDocumentProxy): Promise<boolean> {
  let known = stencilFiles.get(doc)
  if (!known) stencilFiles.set(doc, (known = doc.getData().then(hasScanStencils)))
  return known
}

/** A picture is drawn as "place, paint, restore". One that was given up on leaves the paint step out. */
export function hasEmptyPlacement(fnArray: ArrayLike<number>, ops: Readonly<Record<string, number>>): boolean {
  for (let i = 1; i < fnArray.length; i += 1) {
    if (fnArray[i - 1] === ops.transform && fnArray[i] === ops.restore) return true
  }
  return false
}

/**
 * Unlike other pictures, a stencil that will not decode is dropped without a
 * trace. The empty placement it leaves is a strong hint but can also be
 * harmless, so it is checked against a copy that stops at the first fault:
 * if that copy gets just as far, nothing was dropped.
 */
async function hasDroppedStencil(doc: PDFDocumentProxy, page: PDFPageProxy): Promise<boolean> {
  const ops = pdfOpenedWith(doc)?.pdfjs.OPS
  if (!ops || !(await usesScanStencils(doc))) return false
  const drawn = await page.getOperatorList()
  if (!hasEmptyPlacement(drawn.fnArray, ops)) return false
  const strict = await openStrictCopy(doc)
  if (!strict) return true
  const strictPage = await strict.getPage(page.pageNumber)
  const complete = await strictPage.getOperatorList()
  strictPage.cleanup()
  return complete.fnArray.length !== drawn.fnArray.length
}

/** What, if anything, is missing from the page just drawn. Call before page.cleanup(). */
export async function findPageProblem(doc: PDFDocumentProxy, page: PDFPageProxy): Promise<PageProblem | null> {
  const missing = missingPdfFiles(doc)
  // Without its character map, text is laid out as blanks.
  if (missing.has('cMapUrl')) return 'offline'
  if ((await hasMissingPicture(page)) || (await hasDroppedStencil(doc, page))) {
    return missing.has('wasmUrl') ? 'offline' : 'unreadable'
  }
  return null
}

/** Throws a PageDrawError if the page just drawn has a gap in it. */
export async function assertPageDrawn(doc: PDFDocumentProxy, page: PDFPageProxy): Promise<void> {
  const problem = await findPageProblem(doc, page)
  if (problem) throw new PageDrawError(problem, [page.pageNumber])
}
