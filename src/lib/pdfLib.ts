import type * as PdfLibModule from '@cantoo/pdf-lib'

/**
 * The library that writes PDFs, fetched the first time a tool needs it.
 *
 * It is about 250 KB compressed, more than most tools. A page that imports it
 * at the top of a file makes every visitor wait for it before the title shows,
 * so code that runs in a tool page asks for it here instead:
 *
 *   const { PDFDocument, rgb } = await loadPdfLib()
 *
 * Types cost nothing and can be imported from '@cantoo/pdf-lib' as usual.
 */
export type PdfLib = typeof PdfLibModule

export function loadPdfLib(): Promise<PdfLib> {
  return import('@cantoo/pdf-lib')
}
