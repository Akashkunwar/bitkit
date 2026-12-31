import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useI18n } from '../../lib/i18n'
import { destroyPdfJs, openPdf } from '../../lib/pdfJs'
import { renderPageCanvas } from '../../lib/pdfRaster'
import { stampPdf, type StampOptions } from '../../lib/stamp'
import { pageSampler } from '../../lib/stampPreview'

export type PreviewFile = { id: string; name: string; bytes: Uint8Array; pages: number; options: StampOptions }

/** One page with the marks on it, made the same way as the file that is saved. */
export function StampPreview({ files }: { files: PreviewFile[] }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [fileId, setFileId] = useState(files[0].id)
  const [page, setPage] = useState(0)
  const [problem, setProblem] = useState<string | null>(null)
  const [drawn, setDrawn] = useState(false)
  const canvas = useRef<HTMLCanvasElement>(null)

  const file = files.find((one) => one.id === fileId) ?? files[0]
  const index = Math.min(page, file.pages - 1)
  const sample = useMemo(() => pageSampler(file.bytes), [file.bytes])
  const { options, pages } = file

  useEffect(() => {
    let live = true
    const timer = window.setTimeout(async () => {
      let doc: Awaited<ReturnType<typeof openPdf>> | null = null
      try {
        const one = await sample(index)
        if (!live) return
        const marked = await stampPdf(one, { ...options, part: { index, total: pages } })
        if (!live) return
        doc = await openPdf(marked)
        const { width, height } = (await doc.getPage(1)).getViewport({ scale: 1 })
        const wanted = 420 * Math.min(2, window.devicePixelRatio || 1)
        const { canvas: next } = await renderPageCanvas(doc, 1, (72 * wanted) / Math.max(width, height * 0.75))
        const target = canvas.current
        if (!live || !target) return
        target.width = next.width
        target.height = next.height
        target.getContext('2d')?.drawImage(next, 0, 0)
        next.width = 0
        setDrawn(true)
        setProblem(null)
      } catch (err) {
        if (live) setProblem(err instanceof Error ? err.message : String(err))
      } finally {
        await destroyPdfJs(doc)
      }
    }, 220)
    return () => {
      live = false
      window.clearTimeout(timer)
    }
  }, [sample, index, options, pages])

  return (
    <div className="stp-live">
      <div className="stp-live-head">
        <h3>{L('Preview', 'झलक')}</h3>
        <div className="stp-live-nav">
          <button
            type="button"
            className="icon-btn"
            aria-label={L('Previous page', 'पिछला पेज')}
            disabled={index <= 0}
            onClick={() => setPage(index - 1)}
          >
            <ChevronLeft size={18} aria-hidden="true" />
          </button>
          <span role="status">{L(`Page ${index + 1} of ${pages}`, `${pages} में से पेज ${index + 1}`)}</span>
          <button
            type="button"
            className="icon-btn"
            aria-label={L('Next page', 'अगला पेज')}
            disabled={index >= pages - 1}
            onClick={() => setPage(index + 1)}
          >
            <ChevronRight size={18} aria-hidden="true" />
          </button>
        </div>
      </div>
      {files.length > 1 ? (
        <label className="field">
          <span>{L('File', 'फ़ाइल')}</span>
          <select
            value={file.id}
            onChange={(event) => {
              setFileId(event.target.value)
              setPage(0)
            }}
          >
            {files.map((one) => (
              <option key={one.id} value={one.id}>
                {one.name}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <div className="stp-live-page" data-old={problem !== null || undefined}>
        <canvas
          ref={canvas}
          role="img"
          hidden={!drawn}
          aria-label={L(`Page ${index + 1} with the marks on it`, `निशानों के साथ पेज ${index + 1}`)}
        />
        {!drawn && !problem ? (
          <span className="spinner" role="status" aria-label={L('Drawing the page', 'पेज बन रहा है')} />
        ) : null}
      </div>
      {problem ? (
        <p className="hint" role="status">
          {problem}
        </p>
      ) : null}
    </div>
  )
}
