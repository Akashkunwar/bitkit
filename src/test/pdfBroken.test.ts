import { PDFDocument } from '@cantoo/pdf-lib'
import { describe, expect, it, vi } from 'vitest'
import { imposeBooklet, readPdfMeta } from '../lib/docgap'
import { inspectPdfBytes } from '../lib/pdfInspect'
import { openPdfJs, PdfPasswordError } from '../lib/pdfJs'
import { loadPdf } from '../lib/pdfLoad'
import { isEncrypted } from '../lib/pdfLock'
import { plainError } from '../lib/plainError'

const text = (value: string) => new TextEncoder().encode(value)
const NOT_PDFS: [string, Uint8Array][] = [
  ['only a header', text('%PDF-1.7\nthis is not really a pdf')],
  ['a root that is not a catalog', text('%PDF-1.4\n1 0 obj\n<</A 1>>\nendobj\ntrailer\n<</Root 1 0 R/Size 2>>\n%%EOF')],
]

describe('a file that is not a readable PDF', () => {
  const readers = { loadPdf, inspectPdfBytes, isEncrypted, imposeBooklet, readPdfMeta }

  it.each(NOT_PDFS)('gets a plain message from every reader: %s', async (_name, bytes) => {
    for (const [name, read] of Object.entries(readers)) {
      const message = await read(bytes).then(
        () => 'opened',
        (error: Error) => error.message,
      )
      expect(plainError(message, 'en'), name).toMatch(/could not be read/)
      expect(plainError(`Could not read that PDF: ${message}`, 'hi'), name).toMatch(/पढ़ी नहीं जा सकी/)
    }
  })

  it('still opens a good one', async () => {
    const pdf = await PDFDocument.create()
    pdf.addPage()
    const { doc, encrypted } = await loadPdf(await pdf.save())
    expect([doc.getPageCount(), encrypted]).toEqual([1, false])
  })
})

describe('openPdfJs', () => {
  it('stops the worker when the file does not open, so wrong passwords do not pile up', async () => {
    const destroy = vi.fn(() => Promise.resolve())
    const refused = Object.assign(new Error('Incorrect Password'), { name: 'PasswordException', code: 2 })
    const getDocument = () => ({ promise: Promise.reject(refused), destroy })
    await expect(openPdfJs({ getDocument }, new Uint8Array(1), 'no')).rejects.toBeInstanceOf(PdfPasswordError)
    expect(destroy).toHaveBeenCalledTimes(1)
  })
})
