import type { PDFDocument } from '@cantoo/pdf-lib'
import { loadPdfLib } from './pdfLib'

/** `updateMetadata` false leaves the date and the name of the program that made the file alone. */
export async function loadPdf(
  bytes: Uint8Array,
  updateMetadata = true,
): Promise<{ doc: PDFDocument; encrypted: boolean }> {
  const [{ PDFDocument }, { splitSharedPages }] = await Promise.all([loadPdfLib(), import('./pdfSharedPages')])
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata })
  const encrypted = Boolean(doc.isEncrypted)
  // The library accepts any file, and fails with a message about its own insides once the pages are asked for.
  if (!encrypted) requirePages(doc, splitSharedPages)
  return { doc, encrypted }
}

/** Throws words that ErrorText can explain when a file has no list of pages to read. */
export function requirePages(doc: PDFDocument, prepare?: (doc: PDFDocument) => unknown): void {
  try {
    prepare?.(doc)
    doc.getPageCount()
  } catch {
    throw new Error('Invalid PDF structure.')
  }
}
