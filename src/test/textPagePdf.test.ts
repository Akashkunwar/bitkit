// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { PDFDocument } from '@cantoo/pdf-lib'
import { textPagePdf } from '../lib/textPagePdf'

const read = async (blob: Blob) => PDFDocument.load(new Uint8Array(await blob.arrayBuffer()))

describe('text as a PDF', () => {
  it('makes one A4 page with its title', async () => {
    const doc = await read(await textPagePdf('Dear Sir,\n\nThank you.\n', { title: 'Letter' }))
    expect(doc.getPageCount()).toBe(1)
    expect(doc.getTitle()).toBe('Letter')
    expect(Math.round(doc.getPage(0).getWidth())).toBe(595)
  })

  it('goes on to further pages', async () => {
    const text = Array.from({ length: 120 }, (_, i) => `Line ${i}`).join('\n')
    expect((await read(await textPagePdf(text, { title: 'Long' }))).getPageCount()).toBe(3)
  })

  it('takes empty text', async () => {
    expect((await read(await textPagePdf('', { title: 'Empty' }))).getPageCount()).toBe(1)
  })
})
