import type { PDFDocumentProxy } from 'pdfjs-dist'
import type { PdfAssetKind } from './pdfAssets'
import { loadPdfLib } from './pdfLib'

type PdfJsModule = {
  getDocument: (src: { data: Uint8Array; password?: string; stopAtErrors?: boolean }) => {
    promise: Promise<PDFDocumentProxy>
    destroy?: () => Promise<void>
  }
  OPS?: Readonly<Record<string, number>>
}

type OpenedWith = { pdfjs: PdfJsModule; password?: string }

const openedWith = new WeakMap<PDFDocumentProxy, OpenedWith>()
const strictCopies = new WeakMap<PDFDocumentProxy, Promise<PDFDocumentProxy | null>>()
/** The file again, with a page of its own for every place in the list of pages. */
const mendedCopies = new WeakMap<PDFDocumentProxy, Promise<PDFDocumentProxy>>()
const missingFiles = new WeakMap<PDFDocumentProxy, ReadonlySet<PdfAssetKind>>()

export class PdfPasswordError extends Error {
  readonly kind: 'needed' | 'incorrect'

  constructor(kind: 'needed' | 'incorrect') {
    super(kind === 'incorrect' ? 'That password is wrong.' : 'This PDF needs a password.')
    this.name = 'PdfPasswordError'
    this.kind = kind
  }
}

export function isPdfPasswordError(err: unknown): err is PdfPasswordError {
  return err instanceof PdfPasswordError
}

function passwordKind(err: unknown, hadPassword: boolean): 'needed' | 'incorrect' | null {
  if (!err || typeof err !== 'object') return null
  const name = 'name' in err ? String(err.name) : ''
  const message = 'message' in err ? String(err.message) : ''
  const code = 'code' in err ? Number(err.code) : 0
  if (name === 'PasswordException' || /password/i.test(message) || code === 1 || code === 2) {
    return hadPassword || code === 2 || /incorrect|invalid/i.test(message) ? 'incorrect' : 'needed'
  }
  return null
}

/** A file that will not open, such as one with a wrong password, would otherwise leave its worker running. */
async function openOrStop(task: ReturnType<PdfJsModule['getDocument']>): Promise<PDFDocumentProxy> {
  try {
    return await task.promise
  } catch (err) {
    void task.destroy?.().catch(() => undefined)
    throw err
  }
}

/** Open a PDF with pdf.js. Copies the buffer because pdf.js transfers (detaches) it. */
export async function openPdfJs(pdfjs: PdfJsModule, data: Uint8Array, password?: string): Promise<PDFDocumentProxy> {
  try {
    const doc = await openOrStop(pdfjs.getDocument({ data: data.slice(), password: password || undefined }))
    openedWith.set(doc, { pdfjs, password: password || undefined })
    return await withRepeatedPages(doc, pdfjs, password || undefined)
  } catch (err) {
    const kind = passwordKind(err, Boolean(password))
    if (kind) throw new PdfPasswordError(kind)
    throw err
  }
}

const isRepeat = (err: unknown) => err instanceof Error && /circular reference/i.test(err.message)

/**
 * pdf.js refuses a page that the list of pages names twice, though other
 * readers show it. It mostly notices at the last page, which it looks at while
 * opening, and then loses count of the pages. Otherwise it is at the page itself.
 */
async function withRepeatedPages(
  doc: PDFDocumentProxy,
  pdfjs: PdfJsModule,
  password?: string,
): Promise<PDFDocumentProxy> {
  const reopen = async () => {
    const data = new Uint8Array(await doc.getData())
    const { withOwnPages } = await import('./pdfSharedPages')
    // Not unlockPdf: that opens the file here first, which would start this over.
    let open: Uint8Array = data
    if (password) {
      const { isEncrypted, removePdfPassword } = await import('./pdfLock')
      // Two files can be opened with one password while only one of them is locked.
      if (await isEncrypted(data)) open = await removePdfPassword(data, password)
    }
    const copy = await openOrStop(pdfjs.getDocument({ data: await withOwnPages(open) }))
    openedWith.set(copy, { pdfjs })
    return copy
  }
  if (!(doc.numPages > 1)) return doc
  const getPage = doc.getPage.bind(doc)
  try {
    await getPage(doc.numPages)
  } catch (err) {
    if (!isRepeat(err)) return doc
    const copy = await reopen().catch(() => null)
    if (!copy) return doc
    await destroyPdfJs(doc)
    return copy
  }
  doc.getPage = async (pageNumber) => {
    try {
      return await getPage(pageNumber)
    } catch (err) {
      if (!isRepeat(err)) throw err
      const known = mendedCopies.get(doc)
      const copy = known ?? reopen()
      if (!known) mendedCopies.set(doc, copy)
      return (await copy).getPage(pageNumber)
    }
  }
  return doc
}

/**
 * Opens a PDF for drawing and reading. The first call also fetches pdf.js,
 * which is why tool pages use this and never import pdfjsRuntime themselves:
 * the page would stay blank until all of pdf.js had arrived.
 */
export async function openPdf(data: Uint8Array, password?: string): Promise<PDFDocumentProxy> {
  const { pdfjs } = await import('./pdfjsRuntime')
  return openPdfJs(pdfjs, data, password)
}

/** Fetches pdf.js without opening anything. For useWarmEngine. */
export function warmPdfJs(): Promise<unknown> {
  return import('./pdfjsRuntime')
}

/** The same for a tool that both draws pages and writes a new PDF. */
export function warmPdfEngines(): Promise<unknown> {
  return Promise.all([import('./pdfjsRuntime'), loadPdfLib()])
}

/** Called by the runtime with the live set of decoder files this document asked for and did not get. */
export function trackMissingFiles(doc: PDFDocumentProxy, missing: ReadonlySet<PdfAssetKind>): void {
  missingFiles.set(doc, missing)
}

/** Kinds of decoder file this document needed but could not download, usually because the device is offline. */
export function missingPdfFiles(doc: PDFDocumentProxy): ReadonlySet<PdfAssetKind> {
  return missingFiles.get(doc) ?? new Set()
}

/** The pdf.js and password a document was opened with, for anything that has to look at the file again. */
export function pdfOpenedWith(doc: PDFDocumentProxy): OpenedWith | undefined {
  return openedWith.get(doc)
}

/**
 * The same file opened so that a broken part stops the page instead of leaving
 * a gap. Kept until destroyPdfJs. Null when the file will not open that way.
 */
export function openStrictCopy(doc: PDFDocumentProxy): Promise<PDFDocumentProxy | null> {
  const known = strictCopies.get(doc)
  if (known) return known
  const opened = (async () => {
    const how = openedWith.get(doc)
    if (!how) return null
    try {
      const data = await doc.getData()
      return await openOrStop(how.pdfjs.getDocument({ data, password: how.password, stopAtErrors: true }))
    } catch {
      return null
    }
  })()
  strictCopies.set(doc, opened)
  return opened
}

/** Closes a document for good. Each one has a worker of its own that keeps the whole file in memory until it is stopped. */
export async function destroyPdfJs(doc: PDFDocumentProxy | null | undefined): Promise<void> {
  if (!doc) return
  const strict = strictCopies.get(doc)
  strictCopies.delete(doc)
  void strict?.then((copy) => copy?.loadingTask.destroy()).catch(() => undefined)
  const mended = mendedCopies.get(doc)
  mendedCopies.delete(doc)
  void mended?.then((copy) => copy.loadingTask.destroy()).catch(() => undefined)
  try {
    await doc.loadingTask.destroy()
  } catch {
    /* already torn down */
  }
}
