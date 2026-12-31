import type { PDFPage } from '@cantoo/pdf-lib'
import type { PdfLib } from './pdfLib'

/** Makes a part of a page a link. Points, measured from the top left of the page. The library is handed in, so this file does not load it. */
export function addLink(
  { PDFHexString }: Pick<PdfLib, 'PDFHexString'>,
  page: PDFPage,
  href: string,
  box: { x: number; y: number; width: number; height: number },
): void {
  let address: string
  try {
    address = new URL(href).href
  } catch {
    return
  }
  const { context } = page.doc
  const bottom = page.getHeight() - box.y - box.height
  // Addresses in a PDF are plain ASCII, which is what the URL parser gives.
  const hex = [...address].map((ch) => (ch.charCodeAt(0) & 255).toString(16).padStart(2, '0')).join('')
  const link = context.obj({
    Type: 'Annot',
    Subtype: 'Link',
    Rect: [box.x, bottom, box.x + box.width, bottom + box.height],
    Border: [0, 0, 0],
    A: { Type: 'Action', S: 'URI', URI: PDFHexString.of(hex) },
  })
  page.node.addAnnot(context.register(link))
}
