import type { PDFPage } from '@cantoo/pdf-lib'
import { loadPdfLib } from './pdfLib'
import { placeOfPage, uprightMatrix, type PagePlace } from './pdfPagePlace'
import { startAfresh } from './pdfObjects'

/**
 * Lets `draw` work as if the page were not turned or trimmed: it counts from
 * the lower left corner of what a reader shows. Call sealContent(page) before.
 * `behind` puts it under everything that is already on the page.
 */
export async function layerPainter(): Promise<
  (page: PDFPage, draw: (place: PagePlace) => void, behind?: boolean) => void
> {
  const { concatTransformationMatrix, popGraphicsState, pushGraphicsState } = await loadPdfLib()
  return (page, draw, behind = false) => {
    const place = placeOfPage(page)
    if (behind) startAfresh(page)
    page.pushOperators(pushGraphicsState(), concatTransformationMatrix(...uprightMatrix(place)))
    draw(place)
    page.pushOperators(popGraphicsState())
    if (!behind) return
    const contents = page.node.normalizedEntries().Contents
    const last = (contents?.size() ?? 0) - 1
    if (contents && last > 0) {
      const drawn = contents.get(last)
      contents.remove(last)
      contents.insert(0, drawn)
    }
    startAfresh(page)
  }
}
