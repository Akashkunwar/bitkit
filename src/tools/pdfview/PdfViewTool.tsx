import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { ChevronLeft, ChevronRight, Maximize, PanelLeft, RotateCw, Search, X, ZoomIn, ZoomOut } from 'lucide-react'
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist'
import { ToolLayout } from '../../components/ToolLayout'
import { DropZone } from '../../components/DropZone'
import { PdfPassword } from '../../components/PdfPassword'
import { useHandoff } from '../../lib/useHandoff'
import { pdfjs } from '../../lib/pdfjsRuntime'
import { isPdfPasswordError, openPdfJs } from '../../lib/pdfJs'
import {
  buildSearchIndex,
  findMatches,
  fitScale,
  matchRects,
  rectToView,
  renderRatio,
  stepZoom,
  viewSize,
  type Box,
  type SearchIndex,
  type TextItem,
  type ZoomMode,
} from '../../lib/pdfView'

type PageMeta = { width: number; height: number; rotate: number; view: [number, number, number, number] }
type OutlineNode = Awaited<ReturnType<PDFDocumentProxy['getOutline']>>[number]
type Hit = { page: number; start: number; end: number }
type PageText = { items: TextItem[]; index: SearchIndex }

const GAP = 12
const PAD = 12

function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null
  const tag = el?.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || Boolean(el?.isContentEditable)
}

/** Renders a page into an off-screen canvas and copies it over, so a zoom never flashes blank. */
async function paint(
  doc: PDFDocumentProxy,
  pageNumber: number,
  target: HTMLCanvasElement,
  scale: number,
  rotation: number,
  cssW: number,
  cssH: number,
  onTask: (task: RenderTask) => void,
): Promise<void> {
  const page = await doc.getPage(pageNumber)
  const ratio = renderRatio(cssW, cssH, window.devicePixelRatio || 1)
  const viewport = page.getViewport({ scale: scale * ratio, rotation })
  const off = document.createElement('canvas')
  off.width = Math.max(1, Math.floor(viewport.width))
  off.height = Math.max(1, Math.floor(viewport.height))
  const ctx = off.getContext('2d')
  if (!ctx) return
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, off.width, off.height)
  const task = page.render({ canvas: off, canvasContext: ctx, viewport })
  onTask(task)
  await task.promise
  target.width = off.width
  target.height = off.height
  target.getContext('2d')?.drawImage(off, 0, 0)
  off.width = 0
  off.height = 0
}

function ViewerPage({
  doc,
  number,
  meta,
  rotation,
  scale,
  active,
  highlights,
  activeHighlight,
  register,
}: {
  doc: PDFDocumentProxy
  number: number
  meta: PageMeta
  rotation: number
  scale: number
  active: boolean
  highlights: Box[]
  activeHighlight: number
  register: (index: number, el: HTMLDivElement | null) => void
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const rot = (meta.rotate + rotation) % 360
  const size = viewSize(meta.width, meta.height, rot)
  const cssW = Math.max(1, Math.round(size.width * scale))
  const cssH = Math.max(1, Math.round(size.height * scale))

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return undefined
    if (!active) {
      // Far from view: give the memory back.
      canvas.width = 0
      canvas.height = 0
      return undefined
    }
    let task: RenderTask | null = null
    let cancelled = false
    void paint(doc, number, canvas, scale, rot, cssW, cssH, (t) => {
      task = t
      if (cancelled) t.cancel()
    }).catch(() => {
      /* cancelled or a damaged page; the placeholder stays */
    })
    return () => {
      cancelled = true
      task?.cancel()
    }
  }, [doc, number, active, scale, rot, cssW, cssH])

  return (
    <div
      className="pvw-page"
      data-index={number - 1}
      ref={(el) => register(number - 1, el)}
      style={{ width: cssW, height: cssH }}
      aria-label={`Page ${number}`}
      role="img"
    >
      <canvas ref={canvasRef} style={{ width: cssW, height: cssH }} aria-hidden="true" />
      {highlights.map((box, i) => (
        <span
          key={i}
          className="pvw-hit"
          data-active={i === activeHighlight}
          style={{ left: box.left, top: box.top, width: box.width, height: box.height }}
        />
      ))}
    </div>
  )
}

function Thumb({
  doc,
  number,
  meta,
  rotation,
  current,
  onPick,
  observe,
  visible,
}: {
  doc: PDFDocumentProxy
  number: number
  meta: PageMeta
  rotation: number
  current: boolean
  onPick: (index: number) => void
  observe: (el: HTMLElement | null) => void
  visible: boolean
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const rot = (meta.rotate + rotation) % 360
  const size = viewSize(meta.width, meta.height, rot)
  const width = 96
  const scale = width / size.width
  const height = Math.round(size.height * scale)
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !visible) return undefined
    let task: RenderTask | null = null
    let cancelled = false
    void paint(doc, number, canvas, scale, rot, width, height, (t) => {
      task = t
      if (cancelled) t.cancel()
    }).catch(() => {})
    return () => {
      cancelled = true
      task?.cancel()
    }
  }, [doc, number, visible, scale, rot, height])
  return (
    <li>
      <button
        type="button"
        className="pvw-thumb"
        data-index={number - 1}
        ref={observe}
        aria-current={current ? 'page' : undefined}
        aria-label={`Go to page ${number}`}
        onClick={() => onPick(number - 1)}
      >
        <canvas ref={canvasRef} style={{ width, height }} aria-hidden="true" />
        <span>{number}</span>
      </button>
    </li>
  )
}

function OutlineList({ nodes, onPick }: { nodes: OutlineNode[]; onPick: (node: OutlineNode) => void }) {
  return (
    <ul className="pvw-outline">
      {nodes.map((node, i) => (
        <li key={`${node.title}-${i}`}>
          <button type="button" className="pvw-outline-item" onClick={() => onPick(node)}>
            {node.title || 'Untitled'}
          </button>
          {node.items?.length ? <OutlineList nodes={node.items as OutlineNode[]} onPick={onPick} /> : null}
        </li>
      ))}
    </ul>
  )
}

export default function PdfViewTool() {
  const [file, setFile] = useState<File | null>(null)
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null)
  const [metas, setMetas] = useState<PageMeta[]>([])
  const [outline, setOutline] = useState<OutlineNode[]>([])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [password, setPassword] = useState('')
  const [needsPassword, setNeedsPassword] = useState(false)

  const [zoom, setZoom] = useState<ZoomMode>('fit-width')
  const [rotation, setRotation] = useState(0)
  const [box, setBox] = useState({ width: 800, height: 600 })
  const [current, setCurrent] = useState(0)
  const [pageInput, setPageInput] = useState('1')
  const [active, setActive] = useState<Set<number>>(() => new Set())
  const [thumbsSeen, setThumbsSeen] = useState<Set<number>>(() => new Set())
  const [sideOpen, setSideOpen] = useState(
    () => typeof window !== 'undefined' && window.matchMedia?.('(min-width: 900px)').matches,
  )
  const [sideTab, setSideTab] = useState<'pages' | 'outline'>('pages')

  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<Hit[]>([])
  const [hitIndex, setHitIndex] = useState(-1)
  const [searching, setSearching] = useState<string | null>(null)
  const [searched, setSearched] = useState('')
  const texts = useRef(new Map<number, PageText>())
  const searchRun = useRef(0)

  const [presenting, setPresenting] = useState(false)
  const [presentIndex, setPresentIndex] = useState(0)
  const [counterOn, setCounterOn] = useState(false)

  const scrollRef = useRef<HTMLDivElement>(null)
  const pageEls = useRef(new Map<number, HTMLDivElement>())
  const io = useRef<IntersectionObserver | null>(null)
  const thumbIo = useRef<IntersectionObserver | null>(null)
  const sideRef = useRef<HTMLDivElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const presentRef = useRef<HTMLDivElement>(null)
  const presentCanvas = useRef<HTMLCanvasElement>(null)
  const anchor = useRef({ page: 0, fraction: 0 })
  const loadRun = useRef(0)
  const docRef = useRef<PDFDocumentProxy | null>(null)

  // ------------------------------------------------------------ open

  const open = async (target: File, pass?: string) => {
    const token = ++loadRun.current
    setBusy(true)
    setError(null)
    try {
      const data = new Uint8Array(await target.arrayBuffer())
      const next = await openPdfJs(pdfjs, data, pass || undefined)
      if (loadRun.current !== token) {
        void next.loadingTask.destroy()
        return
      }
      void docRef.current?.loadingTask.destroy()
      docRef.current = next
      texts.current = new Map()
      searchRun.current += 1
      setHits([])
      setHitIndex(-1)
      setSearching(null)
      setSearched('')
      setNeedsPassword(false)
      setCurrent(0)
      setPageInput('1')
      setActive(new Set())
      setThumbsSeen(new Set())
      anchor.current = { page: 0, fraction: 0 }
      scrollRef.current?.scrollTo({ top: 0 })

      const first = await next.getPage(1)
      const base: PageMeta = {
        width: first.view[2] - first.view[0],
        height: first.view[3] - first.view[1],
        rotate: first.rotate,
        view: first.view as [number, number, number, number],
      }
      const all: PageMeta[] = Array.from({ length: next.numPages }, () => base)
      setMetas(all)
      setDoc(next)
      setOutline([])
      void next
        .getOutline()
        .then((nodes) => {
          if (loadRun.current === token) setOutline(nodes ?? [])
        })
        .catch(() => {})
      // Real sizes for every page, in batches so a long file shows at once.
      const sizes = [...all]
      for (let n = 2; n <= next.numPages; n += 1) {
        const page = await next.getPage(n)
        if (loadRun.current !== token) return
        sizes[n - 1] = {
          width: page.view[2] - page.view[0],
          height: page.view[3] - page.view[1],
          rotate: page.rotate,
          view: page.view as [number, number, number, number],
        }
        if (n % 40 === 0 || n === next.numPages) setMetas([...sizes])
      }
    } catch (err) {
      if (loadRun.current !== token) return
      if (isPdfPasswordError(err)) {
        setNeedsPassword(true)
        setError(err.message)
      } else {
        setError(err instanceof Error ? `Could not open that PDF: ${err.message}` : 'Could not open that PDF.')
      }
    } finally {
      if (loadRun.current === token) setBusy(false)
    }
  }

  const take = (files: File[]) => {
    const pdf = files.find((f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'))
    if (!pdf) {
      setError('Drop a PDF file.')
      return
    }
    setFile(pdf)
    setPassword('')
    void open(pdf)
  }

  useHandoff((payload) => {
    if (payload.files?.length) take(payload.files)
  })

  useEffect(
    () => () => {
      loadRun.current += 1
      void docRef.current?.loadingTask.destroy()
    },
    [],
  )

  // ------------------------------------------------------------ layout

  useEffect(() => {
    const el = scrollRef.current
    if (!el || typeof ResizeObserver === 'undefined') return undefined
    const ro = new ResizeObserver(([entry]) => {
      setBox({ width: entry.contentRect.width, height: entry.contentRect.height })
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [doc])

  const reference = metas[current] ?? metas[0]
  const scale = useMemo(() => {
    if (!reference) return 1
    const shown = viewSize(reference.width, reference.height, (reference.rotate + rotation) % 360)
    return fitScale(zoom, box.width - PAD * 2, box.height - PAD * 2, shown.width, shown.height)
  }, [reference, rotation, zoom, box])
  const percent = Math.round(scale * 100)

  // Render only pages near the viewport; free the rest.
  useEffect(() => {
    const root = scrollRef.current
    if (!root || !doc || typeof IntersectionObserver === 'undefined') return undefined
    const observer = new IntersectionObserver(
      (entries) => {
        setActive((prev) => {
          const next = new Set(prev)
          for (const entry of entries) {
            const index = Number((entry.target as HTMLElement).dataset.index)
            if (entry.isIntersecting) next.add(index)
            else next.delete(index)
          }
          return next
        })
      },
      { root, rootMargin: '120% 0px 120% 0px' },
    )
    io.current = observer
    for (const el of pageEls.current.values()) observer.observe(el)
    return () => {
      observer.disconnect()
      io.current = null
    }
  }, [doc])

  const register = useCallback((index: number, el: HTMLDivElement | null) => {
    const old = pageEls.current.get(index)
    if (old && old !== el) io.current?.unobserve(old)
    if (el) {
      pageEls.current.set(index, el)
      io.current?.observe(el)
    } else pageEls.current.delete(index)
  }, [])

  // Thumbnails render once when they first scroll into the sidebar.
  useEffect(() => {
    const root = sideRef.current
    if (!root || !doc || !sideOpen || typeof IntersectionObserver === 'undefined') return undefined
    const observer = new IntersectionObserver(
      (entries) => {
        const seen = entries.filter((e) => e.isIntersecting).map((e) => Number((e.target as HTMLElement).dataset.index))
        if (seen.length) setThumbsSeen((prev) => new Set([...prev, ...seen]))
      },
      { root, rootMargin: '200px 0px' },
    )
    thumbIo.current = observer
    for (const el of root.querySelectorAll('.pvw-thumb')) observer.observe(el)
    return () => {
      observer.disconnect()
      thumbIo.current = null
    }
  }, [doc, sideOpen, sideTab, metas.length])

  const observeThumb = useCallback((el: HTMLElement | null) => {
    if (el) thumbIo.current?.observe(el)
  }, [])

  const pageTop = (index: number) => (pageEls.current.get(index)?.offsetTop ?? 0) - PAD

  const goTo = useCallback((index: number, offsetInPage = 0) => {
    const el = pageEls.current.get(index)
    const root = scrollRef.current
    if (!el || !root) return
    root.scrollTo({ top: el.offsetTop - PAD + offsetInPage })
    setCurrent(index)
    setPageInput(String(index + 1))
  }, [])

  const onScroll = () => {
    const root = scrollRef.current
    if (!root || !metas.length) return
    const probe = root.scrollTop + Math.min(root.clientHeight * 0.3, 200)
    // Pages are stacked in order, so the current one is found by binary search.
    let lo = 0
    let hi = metas.length - 1
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2)
      if (pageTop(mid) <= probe) lo = mid
      else hi = mid - 1
    }
    const el = pageEls.current.get(lo)
    anchor.current = {
      page: lo,
      fraction: el && el.offsetHeight ? (root.scrollTop - (el.offsetTop - PAD)) / el.offsetHeight : 0,
    }
    if (lo !== current) {
      setCurrent(lo)
      setPageInput(String(lo + 1))
    }
  }

  // Keep the same spot in view across zoom and rotation changes.
  useLayoutEffect(() => {
    const root = scrollRef.current
    const el = pageEls.current.get(anchor.current.page)
    if (!root || !el) return
    root.scrollTop = el.offsetTop - PAD + anchor.current.fraction * el.offsetHeight
    // Only zoom and rotation should move the view, not every render.
  }, [scale, rotation])

  // ------------------------------------------------------------ search

  const runSearch = async () => {
    if (!doc) return
    const q = query.trim()
    const token = ++searchRun.current
    setHits([])
    setHitIndex(-1)
    if (!q) {
      setSearching(null)
      return
    }
    setSearched(q)
    const found: Hit[] = []
    for (let n = 1; n <= doc.numPages; n += 1) {
      let text = texts.current.get(n)
      if (!text) {
        const page = await doc.getPage(n)
        const content = await page.getTextContent()
        const items = (content.items as unknown as TextItem[]).filter((item) => typeof item.str === 'string')
        text = { items, index: buildSearchIndex(items) }
        texts.current.set(n, text)
      }
      if (searchRun.current !== token) return
      for (const m of findMatches(text.index, q)) found.push({ page: n, ...m })
      if (n % 10 === 0 || n === doc.numPages) {
        setSearching(`Searching page ${n} of ${doc.numPages}…`)
        setHits([...found])
      }
    }
    if (searchRun.current !== token) return
    setSearching(null)
    setHits(found)
    if (found.length) {
      // Start from the first match at or after the current page.
      const start = Math.max(
        0,
        found.findIndex((h) => h.page - 1 >= current),
      )
      showHit(found, start)
    }
  }

  const highlights = useMemo(() => {
    const out = new Map<number, { boxes: Box[]; hitIds: number[] }>()
    hits.forEach((hit, id) => {
      const text = texts.current.get(hit.page)
      const meta = metas[hit.page - 1]
      if (!text || !meta) return
      const rot = (meta.rotate + rotation) % 360
      const entry = out.get(hit.page - 1) ?? { boxes: [], hitIds: [] }
      for (const rect of matchRects(text.items, text.index, hit)) {
        entry.boxes.push(rectToView(rect, meta.view, rot, scale))
        entry.hitIds.push(id)
      }
      out.set(hit.page - 1, entry)
    })
    return out
  }, [hits, metas, rotation, scale])

  function showHit(list: Hit[], index: number) {
    const hit = list[index]
    if (!hit) return
    setHitIndex(index)
    const text = texts.current.get(hit.page)
    const meta = metas[hit.page - 1]
    let offset = 0
    if (text && meta) {
      const [first] = matchRects(text.items, text.index, hit)
      if (first) {
        const boxInPage = rectToView(first, meta.view, (meta.rotate + rotation) % 360, scale)
        offset = Math.max(0, boxInPage.top - box.height / 3)
      }
    }
    goTo(hit.page - 1, offset)
  }

  const stepHit = (dir: 1 | -1) => {
    if (!hits.length) return
    showHit(hits, (hitIndex + dir + hits.length) % hits.length)
  }

  // ------------------------------------------------------------ presentation

  const canFullscreen =
    typeof document !== 'undefined' && Boolean(document.fullscreenEnabled && document.documentElement.requestFullscreen)

  const startPresenting = () => {
    if (!doc) return
    setPresentIndex(current)
    setPresenting(true)
    const el = presentRef.current
    if (el && canFullscreen) {
      // Shown before the request so the element has a box to go full screen with.
      el.hidden = false
      el.dataset.on = 'true'
      el.requestFullscreen().catch(() => {
        /* refused: the full-window fallback stays */
      })
    }
  }

  const stopPresenting = useCallback(() => {
    setPresenting(false)
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
  }, [])

  useEffect(() => {
    const onChange = () => {
      if (!document.fullscreenElement) setPresenting(false)
    }
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [])

  // Leaving presentation returns the reader to the page they ended on.
  const wasPresenting = useRef(false)
  useEffect(() => {
    if (wasPresenting.current && !presenting) goTo(presentIndex)
    wasPresenting.current = presenting
  }, [presenting, presentIndex, goTo])

  const [screen, setScreen] = useState({ width: 0, height: 0 })
  useEffect(() => {
    if (!presenting) return undefined
    const measure = () => setScreen({ width: window.innerWidth, height: window.innerHeight })
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [presenting])

  useEffect(() => {
    const canvas = presentCanvas.current
    const meta = metas[presentIndex]
    if (!presenting || !doc || !canvas || !meta || !screen.width) return undefined
    const rot = (meta.rotate + rotation) % 360
    const shown = viewSize(meta.width, meta.height, rot)
    const s = fitScale('fit-page', screen.width, screen.height, shown.width, shown.height)
    const cssW = Math.round(shown.width * s)
    const cssH = Math.round(shown.height * s)
    canvas.style.width = `${cssW}px`
    canvas.style.height = `${cssH}px`
    let task: RenderTask | null = null
    let cancelled = false
    void paint(doc, presentIndex + 1, canvas, s, rot, cssW, cssH, (t) => {
      task = t
      if (cancelled) t.cancel()
    }).catch(() => {})
    setCounterOn(true)
    const timer = window.setTimeout(() => setCounterOn(false), 1500)
    return () => {
      cancelled = true
      task?.cancel()
      window.clearTimeout(timer)
    }
  }, [presenting, presentIndex, doc, metas, rotation, screen])

  useEffect(() => {
    if (!presenting) return undefined
    const total = metas.length
    const onKey = (event: globalThis.KeyboardEvent) => {
      const k = event.key
      let handled = true
      if (k === 'ArrowRight' || k === 'ArrowDown' || k === ' ' || k === 'PageDown' || k === 'Enter') {
        setPresentIndex((i) => Math.min(total - 1, i + 1))
      } else if (k === 'ArrowLeft' || k === 'ArrowUp' || k === 'PageUp' || k === 'Backspace') {
        setPresentIndex((i) => Math.max(0, i - 1))
      } else if (k === 'Home') setPresentIndex(0)
      else if (k === 'End') setPresentIndex(total - 1)
      else if (k === 'Escape') stopPresenting()
      else handled = !event.metaKey && !event.ctrlKey
      if (handled) {
        event.preventDefault()
        // The shell's chord shortcuts must not fire behind the slides.
        event.stopPropagation()
      }
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [presenting, metas.length, stopPresenting])

  // ------------------------------------------------------------ keys

  const zoomBy = (dir: 1 | -1) => setZoom(stepZoom(percent, dir))
  const rotate = () => setRotation((r) => (r + 90) % 360)

  const onViewerKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const meta = event.metaKey || event.ctrlKey
    if (meta && !event.altKey && event.key.toLowerCase() === 'f' && doc) {
      event.preventDefault()
      event.stopPropagation()
      searchRef.current?.focus()
      searchRef.current?.select()
      return
    }
    if (meta || event.altKey || event.key === 'Escape') return
    // Inside the viewer, letters belong to the viewer, not the app's chords.
    event.stopPropagation()
    if (isTypingTarget(event.target) || !doc) return
    const k = event.key
    if (k === 'ArrowRight' || k === 'n') goTo(Math.min(metas.length - 1, current + 1))
    else if (k === 'ArrowLeft' || k === 'p') goTo(Math.max(0, current - 1))
    else if (k === 'Home') goTo(0)
    else if (k === 'End') goTo(metas.length - 1)
    else if (k === '+' || k === '=') zoomBy(1)
    else if (k === '-') zoomBy(-1)
    else if (k === '0') setZoom('fit-width')
    else if (k === 'r') rotate()
    else return
    event.preventDefault()
  }

  const pickOutline = async (node: OutlineNode) => {
    if (!doc || !node.dest) return
    try {
      const dest = typeof node.dest === 'string' ? await doc.getDestination(node.dest) : node.dest
      const ref = dest?.[0]
      const index = typeof ref === 'number' ? ref : ref && typeof ref === 'object' ? await doc.getPageIndex(ref) : null
      if (index != null) {
        goTo(index)
        if (!window.matchMedia?.('(min-width: 900px)').matches) setSideOpen(false)
      }
    } catch {
      /* an outline entry pointing nowhere */
    }
  }

  const zoomValue = typeof zoom === 'number' ? String(zoom) : zoom
  const total = metas.length

  return (
    <ToolLayout title="PDF viewer" lede="Read, search, and present a PDF full screen.">
      {!doc ? (
        <DropZone
          accept="application/pdf,.pdf"
          label="Drop a PDF to read."
          hint="Pages are drawn in this tab. Nothing is uploaded."
          onFiles={take}
        />
      ) : null}
      {busy && !doc ? <p className="hint">Opening…</p> : null}
      {error ? (
        <p className="status-bad" role="alert">
          {error}
        </p>
      ) : null}
      {needsPassword && file ? (
        <PdfPassword value={password} onChange={setPassword} busy={busy} onUnlock={() => void open(file, password)} />
      ) : null}

      {doc ? (
        <div className="pvw" onKeyDown={onViewerKey}>
          <div className="pvw-bar" role="toolbar" aria-label="Viewer controls">
            <button
              type="button"
              className="btn btn-sm"
              aria-label={sideOpen ? 'Hide sidebar' : 'Show sidebar'}
              aria-expanded={sideOpen}
              onClick={() => setSideOpen((v) => !v)}
            >
              <PanelLeft size={16} aria-hidden="true" />
            </button>
            <div className="pvw-group">
              <button
                type="button"
                className="btn btn-sm"
                aria-label="Previous page"
                disabled={current <= 0}
                onClick={() => goTo(current - 1)}
              >
                <ChevronLeft size={16} aria-hidden="true" />
              </button>
              <label className="pvw-pagebox">
                <span className="visually-hidden">Page number</span>
                <input
                  className="text-input"
                  inputMode="numeric"
                  value={pageInput}
                  onChange={(e) => setPageInput(e.target.value.replace(/\D/g, ''))}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter') return
                    const n = Math.min(total, Math.max(1, Number(pageInput) || 1))
                    goTo(n - 1)
                  }}
                  onBlur={() => setPageInput(String(current + 1))}
                />
                <span aria-hidden="true">/ {total}</span>
              </label>
              <button
                type="button"
                className="btn btn-sm"
                aria-label="Next page"
                disabled={current >= total - 1}
                onClick={() => goTo(current + 1)}
              >
                <ChevronRight size={16} aria-hidden="true" />
              </button>
            </div>
            <div className="pvw-group">
              <button type="button" className="btn btn-sm" aria-label="Zoom out" onClick={() => zoomBy(-1)}>
                <ZoomOut size={16} aria-hidden="true" />
              </button>
              <label>
                <span className="visually-hidden">Zoom</span>
                <select
                  className="select-inline pvw-zoom"
                  value={zoomValue}
                  onChange={(e) => {
                    const v = e.target.value
                    setZoom(v === 'fit-width' || v === 'fit-page' ? v : Number(v))
                  }}
                >
                  <option value="fit-width">Fit width</option>
                  <option value="fit-page">Fit page</option>
                  {typeof zoom === 'number' && ![50, 75, 100, 125, 150, 200, 300, 400].includes(zoom) ? (
                    <option value={String(zoom)}>{zoom}%</option>
                  ) : null}
                  {[50, 75, 100, 125, 150, 200, 300, 400].map((z) => (
                    <option key={z} value={String(z)}>
                      {z}%
                    </option>
                  ))}
                </select>
              </label>
              <button type="button" className="btn btn-sm" aria-label="Zoom in" onClick={() => zoomBy(1)}>
                <ZoomIn size={16} aria-hidden="true" />
              </button>
              <span className="pvw-pct" aria-live="polite">
                {percent}%
              </span>
            </div>
            <button type="button" className="btn btn-sm" aria-label="Rotate view clockwise" onClick={rotate}>
              <RotateCw size={16} aria-hidden="true" />
            </button>
            <form
              className="pvw-search"
              role="search"
              onSubmit={(e) => {
                e.preventDefault()
                void runSearch()
              }}
            >
              <label>
                <span className="visually-hidden">Find in document</span>
                <input
                  ref={searchRef}
                  className="text-input"
                  type="search"
                  placeholder="Find"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && hits.length && query.trim()) {
                      e.preventDefault()
                      stepHit(e.shiftKey ? -1 : 1)
                    }
                  }}
                />
              </label>
              <button type="submit" className="btn btn-sm" aria-label="Search">
                <Search size={16} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="btn btn-sm"
                aria-label="Previous match"
                disabled={!hits.length}
                onClick={() => stepHit(-1)}
              >
                <ChevronLeft size={16} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="btn btn-sm"
                aria-label="Next match"
                disabled={!hits.length}
                onClick={() => stepHit(1)}
              >
                <ChevronRight size={16} aria-hidden="true" />
              </button>
              <span className="pvw-count" aria-live="polite">
                {searching ??
                  (searched && searched === query.trim()
                    ? hits.length
                      ? `${hitIndex + 1} of ${hits.length}`
                      : 'No matches'
                    : '')}
              </span>
              {hits.length ? (
                <button
                  type="button"
                  className="btn btn-sm"
                  aria-label="Clear search"
                  onClick={() => {
                    searchRun.current += 1
                    setHits([])
                    setHitIndex(-1)
                    setQuery('')
                    setSearched('')
                  }}
                >
                  <X size={16} aria-hidden="true" />
                </button>
              ) : null}
            </form>
            <button type="button" className="btn btn-sm btn-primary" onClick={startPresenting}>
              <Maximize size={16} aria-hidden="true" />
              Present
            </button>
          </div>

          <div className="pvw-body" data-side={sideOpen}>
            {sideOpen ? (
              <>
                <button
                  type="button"
                  className="pvw-scrim"
                  aria-label="Close sidebar"
                  onClick={() => setSideOpen(false)}
                />
                <div className="pvw-side" ref={sideRef}>
                  {outline.length ? (
                    <div className="pvw-side-tabs" role="tablist" aria-label="Sidebar">
                      <button
                        type="button"
                        role="tab"
                        aria-selected={sideTab === 'pages'}
                        className="btn btn-sm"
                        onClick={() => setSideTab('pages')}
                      >
                        Pages
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={sideTab === 'outline'}
                        className="btn btn-sm"
                        onClick={() => setSideTab('outline')}
                      >
                        Outline
                      </button>
                    </div>
                  ) : null}
                  {sideTab === 'outline' && outline.length ? (
                    <OutlineList nodes={outline} onPick={(node) => void pickOutline(node)} />
                  ) : (
                    <ol className="pvw-thumbs">
                      {metas.map((meta, i) => (
                        <Thumb
                          key={i}
                          doc={doc}
                          number={i + 1}
                          meta={meta}
                          rotation={rotation}
                          current={i === current}
                          visible={thumbsSeen.has(i)}
                          observe={observeThumb}
                          onPick={(index) => {
                            goTo(index)
                            if (!window.matchMedia?.('(min-width: 900px)').matches) setSideOpen(false)
                          }}
                        />
                      ))}
                    </ol>
                  )}
                </div>
              </>
            ) : null}
            <div
              className="pvw-scroll"
              ref={scrollRef}
              tabIndex={0}
              onScroll={onScroll}
              aria-label={`${file?.name ?? 'PDF'}, page ${current + 1} of ${total}`}
            >
              <div className="pvw-pages" style={{ gap: GAP, padding: PAD }}>
                {metas.map((meta, i) => {
                  const h = highlights.get(i)
                  return (
                    <ViewerPage
                      key={i}
                      doc={doc}
                      number={i + 1}
                      meta={meta}
                      rotation={rotation}
                      scale={scale}
                      active={active.has(i)}
                      highlights={h?.boxes ?? []}
                      activeHighlight={h ? h.hitIds.indexOf(hitIndex) : -1}
                      register={register}
                    />
                  )
                })}
              </div>
            </div>
          </div>
          <p className="hint">
            Keys while the viewer has focus: ← → pages, + − zoom, 0 fit width, R rotate, Ctrl+F or ⌘F find. In
            presentation: arrows, Space, or click to move; Esc to leave.
            {canFullscreen ? '' : ' This browser has no full-screen mode, so presentation fills the window instead.'}
          </p>
          <DropZone compact accept="application/pdf,.pdf" label="Open another PDF." onFiles={take} />
        </div>
      ) : null}

      <div
        className="pvw-present"
        ref={presentRef}
        data-on={presenting}
        role="dialog"
        aria-modal="true"
        aria-label="Presentation"
        hidden={!presenting}
        onClick={() => setPresentIndex((i) => Math.min(total - 1, i + 1))}
      >
        <canvas ref={presentCanvas} aria-label={`Slide ${presentIndex + 1} of ${total}`} role="img" />
        <span className="pvw-present-count" data-on={counterOn}>
          {presentIndex + 1} / {total}
        </span>
        <button
          type="button"
          className="pvw-present-exit"
          aria-label="Leave presentation"
          onClick={(e) => {
            e.stopPropagation()
            stopPresenting()
          }}
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>
    </ToolLayout>
  )
}
