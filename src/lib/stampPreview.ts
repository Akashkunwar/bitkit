/** One page of a PDF as a small file of its own, to try marks on before the whole file gets them. */
import type { PDFDocument } from '@cantoo/pdf-lib'
import { loadPdfLib } from './pdfLib'
import { loadPdf } from './pdfLoad'

export type PageSampler = (index: number) => Promise<Uint8Array>

/** `bytes` is read once, at the first page asked for. */
export function pageSampler(bytes: Uint8Array): PageSampler {
  let source: Promise<PDFDocument> | null = null
  const known = new Map<number, Promise<Uint8Array>>()

  const open = async () => {
    const { doc } = await loadPdf(bytes)
    const { loosenPageLinks } = await import('./pdfLinks')
    // A link or a form field would bring every page it leads to.
    loosenPageLinks(doc)
    return doc
  }

  const cut = async (index: number) => {
    source ??= open()
    const [src, { PDFDocument }, { N, annotationsOf }] = await Promise.all([
      source,
      loadPdfLib(),
      import('./pdfObjects'),
    ])
    const page = src.getPage(index)
    for (const note of annotationsOf(page)) for (const key of ['Parent', 'P', 'Popup', 'IRT']) note.delete(N(key))
    const out = await PDFDocument.create()
    const [copy] = await out.copyPages(src, [index])
    out.addPage(copy)
    return out.save()
  }

  return (index) => {
    const found = known.get(index) ?? cut(index)
    known.delete(index)
    known.set(index, found)
    found.catch(() => known.delete(index))
    if (known.size > 6) known.delete(known.keys().next().value!)
    return found
  }
}
