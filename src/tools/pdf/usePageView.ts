import { useEffect, useState } from 'react'
import type { PageViewport, PDFPageProxy } from 'pdfjs-dist'
import type { PageSource } from './types'

export type PageView = { page: PDFPageProxy; viewport: PageViewport; rotation: number }

/**
 * A page of the file, turned as asked, at one point per unit. Null until it is
 * there, and also while another page is on its way: the old size would put
 * marks in the wrong place.
 */
export function usePageView({ doc, index }: PageSource, rotation: number): PageView | null {
  const [view, setView] = useState<(PageView & PageSource) | null>(null)
  useEffect(() => {
    let left = false
    doc
      .getPage(index + 1)
      .then((page) => {
        if (left) return
        const viewport = page.getViewport({ scale: 1, rotation: (page.rotate + rotation) % 360 })
        setView({ page, viewport, rotation, doc, index })
      })
      // The document was closed meanwhile.
      .catch(() => undefined)
    return () => {
      left = true
    }
  }, [doc, index, rotation])
  return view && view.doc === doc && view.index === index && view.rotation === rotation ? view : null
}
