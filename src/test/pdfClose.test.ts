import type { PDFDocumentProxy } from 'pdfjs-dist'
import { describe, expect, it, vi } from 'vitest'
import { destroyPdfJs, openPdfJs, openStrictCopy } from '../lib/pdfJs'

/** Ten PDFs shrunk one after another used to leave ten workers behind, each holding a whole file. */
describe('destroyPdfJs', () => {
  const fakeDoc = () => {
    const destroy = vi.fn(() => Promise.resolve())
    const getData = () => Promise.resolve(new Uint8Array(1))
    return { doc: { loadingTask: { destroy }, getData } as unknown as PDFDocumentProxy, destroy }
  }

  it('stops the worker of the document and of its strict copy', async () => {
    const [first, copy] = [fakeDoc(), fakeDoc()]
    const getDocument = vi
      .fn()
      .mockReturnValueOnce({ promise: Promise.resolve(first.doc) })
      .mockReturnValueOnce({ promise: Promise.resolve(copy.doc) })
    const doc = await openPdfJs({ getDocument }, new Uint8Array(1))
    expect(await openStrictCopy(doc)).toBe(copy.doc)
    await destroyPdfJs(doc)
    expect(first.destroy).toHaveBeenCalledTimes(1)
    expect(copy.destroy).toHaveBeenCalledTimes(1)
  })

  it('does not mind nothing to close, or closing twice', async () => {
    await expect(destroyPdfJs(null)).resolves.toBeUndefined()
    const { doc, destroy } = fakeDoc()
    destroy.mockRejectedValue(new Error('already closed'))
    await expect(destroyPdfJs(doc)).resolves.toBeUndefined()
  })
})
