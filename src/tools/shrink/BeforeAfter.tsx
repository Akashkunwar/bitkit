import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { ErrorText } from '../../components/ErrorText'
import { Segmented } from '../../components/Segmented'
import { useI18n } from '../../lib/i18n'
import { destroyPdfJs, openPdf } from '../../lib/pdfJs'
import { renderPageCanvas } from '../../lib/pdfRaster'

type Props = { before: Uint8Array; after: Uint8Array }
type Zoom = 'page' | 'close'

const CLOSE = 2.4
const CELLS = 24

/** Where the two differ most, as shares of the page: a picture rather than the text beside it. */
function mostChanged(a: HTMLCanvasElement, b: HTMLCanvasElement): { x: number; y: number } | null {
  const small = [a, b].map((canvas) => {
    const cell = document.createElement('canvas')
    cell.width = CELLS * 4
    cell.height = CELLS * 4
    const ctx = cell.getContext('2d', { willReadFrequently: true })
    ctx?.drawImage(canvas, 0, 0, cell.width, cell.height)
    return ctx?.getImageData(0, 0, cell.width, cell.height).data
  })
  const [first, second] = small
  if (!first || !second) return null
  const sums = new Float64Array(CELLS * CELLS)
  for (let i = 0; i < first.length; i += 4) {
    const x = ((i / 4) % (CELLS * 4)) >> 2
    const y = Math.floor(i / 4 / (CELLS * 4)) >> 2
    for (let c = 0; c < 3; c += 1) sums[y * CELLS + x] += Math.abs(first[i + c] - second[i + c])
  }
  const most = Math.max(...sums)
  if (most < 100) return null
  const at = sums.indexOf(most)
  return { x: ((at % CELLS) + 0.5) / CELLS, y: (Math.floor(at / CELLS) + 0.5) / CELLS }
}

/** One page of both files on top of each other, with a line to move between them. */
export function BeforeAfter({ before, after }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const stage = useRef<HTMLDivElement>(null)
  const old = useRef<HTMLCanvasElement>(null)
  const fresh = useRef<HTMLCanvasElement>(null)
  const [docs, setDocs] = useState<[PDFDocumentProxy, PDFDocumentProxy] | null>(null)
  const [page, setPage] = useState(1)
  const [zoom, setZoom] = useState<Zoom>('close')
  const [split, setSplit] = useState(50)
  const [paper, setPaper] = useState<{ width: number; height: number } | null>(null)
  const [scrolled, setScrolled] = useState(0)
  const [room, setRoom] = useState(0)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let gone = false
    const open: PDFDocumentProxy[] = []
    setDocs(null)
    setFailed(false)
    void (async () => {
      try {
        for (const bytes of [before, after]) {
          const doc = await openPdf(bytes)
          if (gone) return void destroyPdfJs(doc)
          open.push(doc)
        }
        setDocs([open[0], open[1]])
      } catch {
        if (!gone) setFailed(true)
      }
    })()
    return () => {
      gone = true
      for (const doc of open) void destroyPdfJs(doc)
    }
  }, [before, after])

  useEffect(() => {
    const box = stage.current
    if (!box) return undefined
    const watch = new ResizeObserver(() => setRoom(box.clientWidth))
    watch.observe(box)
    return () => watch.disconnect()
  }, [])

  useEffect(() => {
    if (!docs || !room) return undefined
    let gone = false
    void (async () => {
      try {
        const { width, height } = (await docs[0].getPage(page)).getViewport({ scale: 1 })
        const high = stage.current?.clientHeight ?? 400
        const fit = Math.min(room / width, high / height)
        const scale = zoom === 'page' ? fit : Math.max(fit * CLOSE, (room * 1.5) / width)
        if (gone) return
        setPaper({ width: width * scale, height: height * scale })
        const sharp = Math.min(2, Math.max(1, window.devicePixelRatio || 1))
        for (const [doc, target] of [
          [docs[0], old],
          [docs[1], fresh],
        ] as const) {
          const { canvas } = await renderPageCanvas(doc, page, scale * sharp * 72)
          if (gone || !target.current) return
          target.current.width = canvas.width
          target.current.height = canvas.height
          target.current.getContext('2d')?.drawImage(canvas, 0, 0)
          canvas.width = 0
        }
        setFailed(false)
        const box = stage.current
        const spot = old.current && fresh.current && mostChanged(old.current, fresh.current)
        if (box) {
          box.scrollLeft = spot ? spot.x * width * scale - box.clientWidth / 2 : 0
          box.scrollTop = spot ? spot.y * height * scale - box.clientHeight / 2 : 0
        }
      } catch {
        if (!gone) setFailed(true)
      }
    })()
    return () => {
      gone = true
    }
  }, [docs, page, zoom, room])

  const pages = docs?.[0].numPages ?? 0
  const left = paper ? Math.max(0, (room - paper.width) / 2) : 0
  // Where the line crosses the paper, which may be scrolled or stand in the middle.
  const cut = Math.max(0, scrolled + (room * split) / 100 - left)
  return (
    <div className="shr-look">
      <div className="shr-look-bar">
        <Segmented
          label={L('Look at', 'क्या देखें')}
          hideLabel
          value={zoom}
          onChange={setZoom}
          options={[
            { value: 'close', label: L('Close up', 'पास से') },
            { value: 'page', label: L('Whole page', 'पूरा पेज') },
          ]}
        />
        {pages > 1 ? (
          <div className="shr-pages">
            <button
              type="button"
              className="icon-btn"
              aria-label={L('Previous page', 'पिछला पेज')}
              disabled={page <= 1}
              onClick={() => setPage(page - 1)}
            >
              <ChevronLeft size={18} aria-hidden="true" />
            </button>
            <span aria-live="polite">{L(`Page ${page} of ${pages}`, `${pages} में से पेज ${page}`)}</span>
            <button
              type="button"
              className="icon-btn"
              aria-label={L('Next page', 'अगला पेज')}
              disabled={page >= pages}
              onClick={() => setPage(page + 1)}
            >
              <ChevronRight size={18} aria-hidden="true" />
            </button>
          </div>
        ) : null}
      </div>
      <div className="shr-stage-wrap">
        <div
          ref={stage}
          className="shr-stage"
          // Scrolls with the arrow keys, so it has to be reachable by them.
          tabIndex={0}
          role="group"
          aria-label={L('The page before and after', 'पेज पहले और बाद में')}
          onScroll={(event) => setScrolled(event.currentTarget.scrollLeft)}
        >
          <div className="shr-paper" style={paper ?? undefined}>
            <canvas ref={fresh} role="img" aria-label={L(`Page ${page}, after`, `पेज ${page}, बाद में`)} />
            <canvas
              ref={old}
              role="img"
              aria-label={L(`Page ${page}, before`, `पेज ${page}, पहले`)}
              style={{ clipPath: `inset(0 calc(100% - ${cut}px) 0 0)` }}
            />
          </div>
        </div>
        <span className="shr-line" style={{ left: `${split}%` }} />
        <span className="shr-tag shr-tag-before">{L('Before', 'पहले')}</span>
        <span className="shr-tag shr-tag-after">{L('After', 'बाद में')}</span>
      </div>
      <input
        type="range"
        min={0}
        max={100}
        value={split}
        aria-label={L('Move the line between before and after', 'पहले और बाद के बीच की लकीर खिसकाएँ')}
        onChange={(event) => setSplit(Number(event.target.value))}
      />
      {failed ? (
        <ErrorText report={false}>{L('This page cannot be shown here.', 'यह पेज यहाँ दिखाया नहीं जा सकता।')}</ErrorText>
      ) : null}
    </div>
  )
}
