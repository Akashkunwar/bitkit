import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { ErrorText } from '../../components/ErrorText'
import { useI18n } from '../../lib/i18n'
import { renderPageCanvas } from '../../lib/pdfRaster'
import type { PageSize } from '../../lib/signPlaces'

type Props = {
  doc: PDFDocumentProxy
  /** Counted from 0. */
  page: number
  onPage: (page: number) => void
  onSize?: (size: PageSize) => void
  /** Boxes over the page, placed in percent. */
  children?: ReactNode
}

/** One page of the PDF with room for boxes on it, and buttons to turn the page. */
export function PageStage({ doc, page, onPage, onSize, children }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [shown, setShown] = useState<{ url: string; page: number; doc: PDFDocumentProxy } | null>(null)
  const [failed, setFailed] = useState(false)
  const report = useRef(onSize)
  report.current = onSize
  const count = doc.numPages

  useEffect(() => {
    let live = true
    let url = ''
    setFailed(false)
    void (async () => {
      try {
        const view = (await doc.getPage(page + 1)).getViewport({ scale: 1 })
        if (live) report.current?.({ width: view.width, height: view.height })
        const { canvas } = await renderPageCanvas(doc, page + 1, 130)
        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
        canvas.width = 0
        if (!live || !blob) return
        url = URL.createObjectURL(blob)
        setShown({ url, page, doc })
      } catch {
        if (live) setFailed(true)
      }
    })()
    return () => {
      live = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [doc, page])

  const ready = shown?.page === page && shown.doc === doc
  return (
    <div className="sr-stage">
      <div className="sr-turn">
        <button type="button" className="btn" disabled={page === 0} onClick={() => onPage(page - 1)}>
          <ChevronLeft size={16} aria-hidden="true" />
          {L('Back', 'पिछला')}
        </button>
        <span role="status">{L(`Page ${page + 1} of ${count}`, `${count} में से पेज ${page + 1}`)}</span>
        <button type="button" className="btn" disabled={page >= count - 1} onClick={() => onPage(page + 1)}>
          {L('Next', 'अगला')}
          <ChevronRight size={16} aria-hidden="true" />
        </button>
      </div>
      <ErrorText>{failed ? L('This page could not be drawn.', 'यह पेज नहीं दिखाया जा सका।') : null}</ErrorText>
      <div className="sr-page" data-ready={ready}>
        {ready ? <img src={shown.url} alt={L(`Page ${page + 1}`, `पेज ${page + 1}`)} draggable={false} /> : null}
        {ready ? children : null}
      </div>
    </div>
  )
}
