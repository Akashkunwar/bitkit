import { useEffect, useRef, useState } from 'react'
import { useI18n } from '../../lib/i18n'
import { destroyPdfJs, openPdf } from '../../lib/pdfJs'
import { renderPageCanvas } from '../../lib/pdfRaster'

type Props = { bytes: Uint8Array; page: number; pages: number; onPage: (page: number) => void }

/** One page of the open file, with buttons to turn it. `page` is counted from 1. */
export function PagePreview({ bytes, page, pages, onPage }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [doc, setDoc] = useState<Awaited<ReturnType<typeof openPdf>> | null>(null)
  const [failed, setFailed] = useState(false)
  const holder = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let live = true
    setFailed(false)
    const opening = openPdf(bytes)
    opening.then(
      (opened) => live && setDoc(opened),
      () => live && setFailed(true),
    )
    return () => {
      live = false
      setDoc(null)
      void opening.then(destroyPdfJs, () => undefined)
    }
  }, [bytes])

  useEffect(() => {
    if (!doc) return undefined
    let live = true
    renderPageCanvas(doc, Math.min(page, doc.numPages), 80).then(
      ({ canvas }) => {
        if (!live) return
        setFailed(false)
        holder.current?.replaceChildren(canvas)
      },
      () => live && setFailed(true),
    )
    return () => {
      live = false
    }
  }, [doc, page])

  return (
    <div className="pbm-preview">
      <div
        ref={holder}
        role="img"
        aria-label={L(`Page ${page} of ${pages}`, `${pages} में से पेज ${page}`)}
        className="pbm-page"
        hidden={failed}
      />
      {failed ? <p className="hint">{L('This page cannot be shown.', 'यह पेज दिखाया नहीं जा सका।')}</p> : null}
      <div className="row pbm-turn">
        <button type="button" className="btn" disabled={page <= 1} onClick={() => onPage(page - 1)}>
          {L('Previous', 'पिछला')}
        </button>
        <span>{L(`Page ${page} of ${pages}`, `पेज ${page} / ${pages}`)}</span>
        <button type="button" className="btn" disabled={page >= pages} onClick={() => onPage(page + 1)}>
          {L('Next', 'अगला')}
        </button>
      </div>
    </div>
  )
}
