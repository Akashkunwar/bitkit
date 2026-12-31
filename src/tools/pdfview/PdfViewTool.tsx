import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Link } from 'react-router-dom'
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Maximize,
  Moon,
  PanelLeft,
  Printer,
  RotateCw,
  Search,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist'
import { ToolLayout } from '../../components/ToolLayout'
import { DropZone } from '../../components/DropZone'
import { PdfPassword } from '../../components/PdfPassword'
import { ErrorText } from '../../components/ErrorText'
import { JobProgress } from '../../components/JobProgress'
import { SendTo } from '../../components/SendTo'
import { StatusText } from '../../components/StatusText'
import { announce } from '../../lib/announce'
import { downloadNamed } from '../../lib/download'
import { setHandoff } from '../../lib/handoff'
import { useToolSettings } from '../../lib/prefs'
import { findDest, type PageLink } from '../../lib/pageLinks'
import { useI18n } from '../../lib/i18n'
import { useHandoff } from '../../lib/useHandoff'
import { isPageDrawError } from '../../lib/pdfPageCheck'
import { useWarmEngine } from '../../lib/useWarmEngine'
import { isPdfPasswordError, openPdf, warmPdfJs } from '../../lib/pdfJs'
import {
  buildSearchIndex,
  findMatches,
  fitScale,
  matchRects,
  pdfToView,
  rectToView,
  stepZoom,
  viewSize,
  type Box,
  type SearchIndex,
  type TextItem,
  type ZoomMode,
} from '../../lib/pdfView'
import { ViewerPage, type PageMeta } from './ViewerPage'
import { paint } from './paint'
import { usePinchZoom, type ZoomFocus } from './usePinchZoom'
import { printPages } from './printPages'
import './pdfview.css'

type OutlineNode = Awaited<ReturnType<PDFDocumentProxy['getOutline']>>[number]
type Hit = { page: number; start: number; end: number }
type PageText = { items: TextItem[]; index: SearchIndex }

const GAP = 12
const PAD = 12
/** One and the same list for every page without matches, so that such pages are not drawn again. */
const NO_BOXES: Box[] = []

function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null
  const tag = el?.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || Boolean(el?.isContentEditable)
}

const middle = (root: HTMLElement, el: HTMLElement) => el.offsetLeft - (root.clientWidth - el.offsetWidth) / 2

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
  const { language } = useI18n()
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
        aria-label={language === 'hi' ? `पेज ${number} पर जाएँ` : `Go to page ${number}`}
        onClick={() => onPick(number - 1)}
      >
        <canvas ref={canvasRef} style={{ width, height }} aria-hidden="true" />
        <span>{number}</span>
      </button>
    </li>
  )
}

function OutlineList({ nodes, onPick }: { nodes: OutlineNode[]; onPick: (node: OutlineNode) => void }) {
  const { language } = useI18n()
  return (
    <ul className="pvw-outline">
      {nodes.map((node, i) => (
        <li key={`${node.title}-${i}`}>
          {node.url ? (
            // pdf.js gives an address only when it is a safe one.
            <a className="pvw-outline-item" href={node.url} target="_blank" rel="noopener noreferrer">
              {node.title || node.url}
            </a>
          ) : (
            <button type="button" className="pvw-outline-item" onClick={() => onPick(node)}>
              {node.title || (language === 'hi' ? 'बिना नाम' : 'Untitled')}
            </button>
          )}
          {node.items?.length ? <OutlineList nodes={node.items as OutlineNode[]} onPick={onPick} /> : null}
        </li>
      ))}
    </ul>
  )
}

export default function PdfViewTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  /** The file on show. */
  const [file, setFile] = useState<File | null>(null)
  /** A file whose password is asked for, while another one can still be on show. */
  const [locked, setLocked] = useState<File | null>(null)
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null)
  const [metas, setMetas] = useState<PageMeta[]>([])
  const [outline, setOutline] = useState<OutlineNode[]>([])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [password, setPassword] = useState('')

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
  /** The page being searched, while a search runs. */
  const [searching, setSearching] = useState<number | null>(null)
  const [searched, setSearched] = useState('')
  const texts = useRef(new Map<number, PageText>())
  const searchRun = useRef(0)

  const { settings, update } = useToolSettings('pdfview', { dark: false })
  const [printing, setPrinting] = useState<{ done: number; total: number } | null>(null)
  const printRun = useRef<AbortController | null>(null)
  /** Whether each page that came near has words. */
  const [worded, setWorded] = useState<ReadonlyMap<number, boolean>>(new Map())

  const [presenting, setPresenting] = useState(false)
  const [presentIndex, setPresentIndex] = useState(0)
  const [counterOn, setCounterOn] = useState(false)

  const scrollRef = useRef<HTMLDivElement>(null)
  const pagesRef = useRef<HTMLDivElement>(null)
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
      const next = await openPdf(data, pass || undefined)
      if (loadRun.current !== token) {
        void next.loadingTask.destroy()
        return
      }
      void docRef.current?.loadingTask.destroy()
      docRef.current = next
      texts.current = new Map()
      printRun.current?.abort()
      setPrinting(null)
      setWorded(new Map())
      searchRun.current += 1
      setHits([])
      setHitIndex(-1)
      setSearching(null)
      setSearched('')
      setLocked(null)
      setFile(target)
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
      announce(L(`Opened ${target.name}, ${next.numPages} pages.`, `${target.name} खुल गई, ${next.numPages} पेज।`))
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
        setLocked(target)
        setError(
          pass
            ? L('That password is not right. Try again.', 'यह पासवर्ड सही नहीं है। फिर कोशिश करें।')
            : L(`“${target.name}” needs its password to open.`, `“${target.name}” खोलने के लिए पासवर्ड चाहिए।`),
        )
      } else {
        setError(
          L(
            'Could not open that PDF. The file may be damaged or not a PDF.',
            'यह PDF नहीं खुली। फ़ाइल ख़राब हो सकती है, या PDF नहीं है।',
          ),
        )
      }
    } finally {
      if (loadRun.current === token) setBusy(false)
    }
  }

  const take = (files: File[]) => {
    const pdf = files.find((f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'))
    if (!pdf) {
      setError(L('That is not a PDF. Choose a PDF file.', 'यह PDF नहीं है। कोई PDF फ़ाइल चुनें।'))
      return
    }
    setLocked(null)
    setPassword('')
    void open(pdf)
  }

  useWarmEngine(warmPdfJs)

  useHandoff((payload) => {
    if (payload.files?.length) take(payload.files)
  })

  useEffect(
    () => () => {
      loadRun.current += 1
      printRun.current?.abort()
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

  const onText = useCallback((page: number, hasText: boolean) => {
    setWorded((old) => (old.get(page) === hasText ? old : new Map(old).set(page, hasText)))
  }, [])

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
    // A page narrower than the widest one lies in the middle, which can be out of sight.
    root.scrollTo({ top: el.offsetTop - PAD + offsetInPage, left: middle(root, el) })
    // A page of another width changes the zoom at once, before the scroll is heard of.
    anchor.current = { page: index, fraction: el.offsetHeight ? offsetInPage / el.offsetHeight : 0 }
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

  /** The spot of a page that a pinch holds on to, until the pages have their new size. */
  const held = useRef<{ page: number; fx: number; fy: number; x: number; y: number } | null>(null)
  const onPinch = (next: number, { from, to }: ZoomFocus) => {
    const root = scrollRef.current
    if (!root) return
    const frame = root.getBoundingClientRect()
    let best: { page: number; away: number; box: DOMRect } | null = null
    for (const [page, el] of pageEls.current) {
      const box = el.getBoundingClientRect()
      const away = Math.max(0, box.top - from.y, from.y - box.bottom)
      if (!best || away < best.away) best = { page, away, box }
    }
    if (best)
      held.current = {
        page: best.page,
        fx: (from.x - best.box.left) / best.box.width,
        fy: (from.y - best.box.top) / best.box.height,
        x: to.x - frame.left,
        y: to.y - frame.top,
      }
    setZoom(next)
  }

  // Keep the same spot in view across zoom and rotation changes.
  useLayoutEffect(() => {
    const root = scrollRef.current
    const spot = held.current
    held.current = null
    const el = pageEls.current.get(spot?.page ?? anchor.current.page)
    if (!root || !el) return
    if (spot) {
      root.scrollTop = el.offsetTop + spot.fy * el.offsetHeight - spot.y
      root.scrollLeft = el.offsetLeft + spot.fx * el.offsetWidth - spot.x
      return
    }
    root.scrollTop = el.offsetTop - PAD + anchor.current.fraction * el.offsetHeight
    root.scrollLeft = middle(root, el)
    // Only zoom and rotation should move the view, not every render.
  }, [scale, rotation, metas])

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
        setSearching(n)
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
    if (meta && !event.altKey && event.key.toLowerCase() === 'p' && doc) {
      event.preventDefault()
      event.stopPropagation()
      void print()
      return
    }
    // With Shift the arrows stretch a selection.
    if (meta || event.altKey || event.key === 'Escape' || (event.shiftKey && event.key.startsWith('Arrow'))) return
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

  const goToDest = async (dest: string | readonly unknown[]) => {
    if (!doc) return
    const place = await findDest(doc, dest)
    const meta = place && metas[place.page]
    if (!place || !meta) {
      announce(L('This link leads nowhere.', 'यह लिंक कहीं नहीं जाता।'))
      return
    }
    const top =
      place.top === null ? 0 : pdfToView(meta.view[0], place.top, meta.view, (meta.rotate + rotation) % 360, scale).y
    goTo(place.page, Math.max(0, top))
    announce(L(`Page ${place.page + 1}`, `पेज ${place.page + 1}`))
  }

  const pickOutline = async (node: OutlineNode) => {
    if (!node.dest) return
    await goToDest(node.dest)
    if (!window.matchMedia?.('(min-width: 900px)').matches) setSideOpen(false)
  }

  // One function for all pages, so that a page is not drawn again for every step of a scroll.
  const follow = useRef<(link: PageLink) => void>(() => undefined)
  follow.current = ({ dest, move }) => {
    if (dest) void goToDest(dest)
    else if (move === 'NextPage') goTo(Math.min(metas.length - 1, current + 1))
    else if (move === 'PrevPage') goTo(Math.max(0, current - 1))
    else if (move === 'FirstPage') goTo(0)
    else if (move === 'LastPage') goTo(metas.length - 1)
  }
  const onFollow = useCallback((link: PageLink) => follow.current(link), [])

  usePinchZoom(scrollRef, pagesRef, percent, onPinch, doc !== null)

  // ------------------------------------------------------------ print

  const print = async () => {
    if (!doc || printing) return
    const run = new AbortController()
    printRun.current = run
    setError(null)
    const pages = Array.from({ length: doc.numPages }, (_, i) => i + 1)
    setPrinting({ done: 0, total: pages.length })
    try {
      await printPages(doc, pages, {
        signal: run.signal,
        progress: (done) => {
          if (!run.signal.aborted) setPrinting({ done, total: pages.length })
        },
      })
    } catch (err) {
      if (!run.signal.aborted)
        setError(
          isPageDrawError(err)
            ? L(
                `A picture on page ${err.pages.join(', ')} could not be read, so nothing was printed.`,
                `पेज ${err.pages.join(', ')} की एक तस्वीर पढ़ी नहीं जा सकी, इसलिए कुछ नहीं छपा।`,
              )
            : L('The pages could not be prepared for printing.', 'पेज छपाई के लिए तैयार नहीं हो सके।'),
        )
    } finally {
      if (printRun.current === run) setPrinting(null)
    }
  }

  const zoomValue = typeof zoom === 'number' ? String(zoom) : zoom
  const total = metas.length
  /** Nothing to select on any of the pages seen so far. */
  const pictures = worded.size > 0 && worded.size >= Math.min(3, total) && ![...worded.values()].includes(true)

  return (
    <ToolLayout
      title={L('PDF viewer', 'PDF व्यूअर')}
      lede={L(
        'Read, search, copy from, print and present a PDF.',
        'PDF पढ़ें, खोजें, उससे कॉपी करें, छापें और पूरी स्क्रीन पर दिखाएँ।',
      )}
    >
      {!doc ? (
        <DropZone
          accept="application/pdf,.pdf"
          label={L('Drop a PDF to read.', 'पढ़ने के लिए PDF डालें।')}
          hint={L('Long files open page by page.', 'लंबी फ़ाइलें पेज-पेज करके खुलती हैं।')}
          onFiles={take}
        />
      ) : null}
      <StatusText busy={busy && !doc ? L('Opening…', 'खुल रही है…') : null} />
      {error ? <ErrorText>{error}</ErrorText> : null}
      {locked ? (
        <PdfPassword value={password} onChange={setPassword} busy={busy} onUnlock={() => void open(locked, password)} />
      ) : null}

      {doc ? (
        <div className="pvw" onKeyDown={onViewerKey}>
          <div className="pvw-bar" role="toolbar" aria-label={L('Viewer controls', 'व्यूअर के बटन')}>
            <button
              type="button"
              className="btn btn-sm"
              aria-label={sideOpen ? L('Hide sidebar', 'साइडबार छिपाएँ') : L('Show sidebar', 'साइडबार दिखाएँ')}
              aria-expanded={sideOpen}
              onClick={() => setSideOpen((v) => !v)}
            >
              <PanelLeft size={16} aria-hidden="true" />
            </button>
            <div className="pvw-group">
              <button
                type="button"
                className="btn btn-sm"
                aria-label={L('Previous page', 'पिछला पेज')}
                disabled={current <= 0}
                onClick={() => goTo(current - 1)}
              >
                <ChevronLeft size={16} aria-hidden="true" />
              </button>
              <label className="pvw-pagebox">
                <span className="visually-hidden">{L('Page number', 'पेज नंबर')}</span>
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
                aria-label={L('Next page', 'अगला पेज')}
                disabled={current >= total - 1}
                onClick={() => goTo(current + 1)}
              >
                <ChevronRight size={16} aria-hidden="true" />
              </button>
            </div>
            <div className="pvw-group">
              <button
                type="button"
                className="btn btn-sm"
                aria-label={L('Zoom out', 'छोटा करें')}
                onClick={() => zoomBy(-1)}
              >
                <ZoomOut size={16} aria-hidden="true" />
              </button>
              <label>
                <span className="visually-hidden">{L('Zoom', 'ज़ूम')}</span>
                <select
                  className="select-inline pvw-zoom"
                  value={zoomValue}
                  onChange={(e) => {
                    const v = e.target.value
                    setZoom(v === 'fit-width' || v === 'fit-page' ? v : Number(v))
                  }}
                >
                  <option value="fit-width">{L('Fit width', 'पूरी चौड़ाई')}</option>
                  <option value="fit-page">{L('Fit page', 'पूरा पेज')}</option>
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
              <button
                type="button"
                className="btn btn-sm"
                aria-label={L('Zoom in', 'बड़ा करें')}
                onClick={() => zoomBy(1)}
              >
                <ZoomIn size={16} aria-hidden="true" />
              </button>
              <span className="pvw-pct" aria-live="polite">
                {percent}%
              </span>
            </div>
            <button
              type="button"
              className="btn btn-sm pvw-rotate"
              aria-label={L('Rotate view clockwise', 'दाएँ घुमाएँ')}
              onClick={rotate}
            >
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
                <span className="visually-hidden">{L('Find in document', 'दस्तावेज़ में खोजें')}</span>
                <input
                  ref={searchRef}
                  className="text-input"
                  type="search"
                  placeholder={L('Find', 'खोजें')}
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
              <button type="submit" className="btn btn-sm" aria-label={L('Search', 'खोजें')}>
                <Search size={16} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="btn btn-sm"
                aria-label={L('Previous match', 'पिछला मिलान')}
                disabled={!hits.length}
                onClick={() => stepHit(-1)}
              >
                <ChevronLeft size={16} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="btn btn-sm"
                aria-label={L('Next match', 'अगला मिलान')}
                disabled={!hits.length}
                onClick={() => stepHit(1)}
              >
                <ChevronRight size={16} aria-hidden="true" />
              </button>
              <span className="pvw-count" aria-live="polite">
                {searching !== null
                  ? L(`Searching page ${searching} of ${total}…`, `${total} में से पेज ${searching} में खोज…`)
                  : searched && searched === query.trim()
                    ? hits.length
                      ? L(`${hitIndex + 1} of ${hits.length}`, `${hits.length} में से ${hitIndex + 1}`)
                      : L('No matches', 'कुछ नहीं मिला')
                    : ''}
              </span>
              {hits.length ? (
                <button
                  type="button"
                  className="btn btn-sm"
                  aria-label={L('Clear search', 'खोज हटाएँ')}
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
            <div className="pvw-group pvw-tools">
              <button
                type="button"
                className="btn btn-sm"
                aria-pressed={settings.dark}
                aria-label={L('Dark pages', 'गहरे पेज')}
                title={L('Dark pages', 'गहरे पेज')}
                onClick={() => update({ dark: !settings.dark })}
              >
                <Moon size={16} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="btn btn-sm"
                aria-label={L('Print', 'छापें')}
                title={L('Print', 'छापें')}
                disabled={printing !== null}
                onClick={() => void print()}
              >
                <Printer size={16} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="btn btn-sm"
                aria-label={L('Download', 'डाउनलोड करें')}
                title={L('Download', 'डाउनलोड करें')}
                onClick={() => file && void downloadNamed(file, file.name)}
              >
                <Download size={16} aria-hidden="true" />
              </button>
            </div>
            <button type="button" className="btn btn-sm btn-primary pvw-present-btn" onClick={startPresenting}>
              <Maximize size={16} aria-hidden="true" />
              <span className="pvw-present-word">{L('Present', 'प्रस्तुत करें')}</span>
            </button>
          </div>

          {printing ? (
            <JobProgress
              label={L(
                `Preparing page ${printing.done + 1} of ${printing.total} for the printer`,
                `${printing.total} में से पेज ${printing.done + 1} छपाई के लिए तैयार हो रहा है`,
              )}
              value={printing.done / printing.total}
              onStop={() => {
                printRun.current?.abort()
                setPrinting(null)
              }}
            />
          ) : null}
          {pictures && file ? (
            <div className="banner">
              <div className="stack">
                <div role="status">
                  {L(
                    'These pages are pictures, so there are no words to select or search. OCR can add them.',
                    'ये पेज तस्वीरें हैं, इसलिए चुनने या खोजने के लिए शब्द नहीं हैं। OCR उन्हें जोड़ सकता है।',
                  )}
                </div>
                <div className="row">
                  <Link
                    className="btn btn-sm"
                    to="/ocr"
                    state={{ handoff: 1 }}
                    onClick={() => setHandoff({ files: [file], from: 'pdfview' })}
                  >
                    {L('Read it with OCR', 'OCR से पढ़ें')}
                  </Link>
                </div>
              </div>
            </div>
          ) : null}

          <div className="pvw-body" data-side={sideOpen} data-dark={settings.dark}>
            {sideOpen ? (
              <>
                <button
                  type="button"
                  className="pvw-scrim"
                  aria-label={L('Close sidebar', 'साइडबार बंद करें')}
                  onClick={() => setSideOpen(false)}
                />
                <div className="pvw-side" ref={sideRef}>
                  {outline.length ? (
                    <div className="pvw-side-tabs" role="tablist" aria-label={L('Sidebar', 'साइडबार')}>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={sideTab === 'pages'}
                        className="btn btn-sm"
                        onClick={() => setSideTab('pages')}
                      >
                        {L('Pages', 'पेज')}
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={sideTab === 'outline'}
                        className="btn btn-sm"
                        onClick={() => setSideTab('outline')}
                      >
                        {L('Outline', 'विषय-सूची')}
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
              role="region"
              aria-label={L(
                `${file?.name ?? 'PDF'}, page ${current + 1} of ${total}`,
                `${file?.name ?? 'PDF'}, ${total} में से पेज ${current + 1}`,
              )}
            >
              <div ref={pagesRef} className="pvw-pages" style={{ gap: GAP, padding: PAD }}>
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
                      highlights={h?.boxes ?? NO_BOXES}
                      activeHighlight={h ? h.hitIds.indexOf(hitIndex) : -1}
                      register={register}
                      onText={onText}
                      onFollow={onFollow}
                    />
                  )
                })}
              </div>
            </div>
          </div>
          <p className="hint">
            <span className="for-keys">
              {L(
                'Keys: ← → pages, + − zoom, 0 fit width, R rotate, Ctrl or ⌘ with F to find and P to print. In a presentation: arrows, Space or a click to move, Esc to leave.',
                'कुंजियाँ: ← → पेज, + − ज़ूम, 0 पूरी चौड़ाई, R घुमाएँ, Ctrl या ⌘ के साथ F खोज और P छपाई। प्रस्तुति में: तीर, Space या क्लिक से आगे, Esc से बाहर।',
              )}
            </span>
            {canFullscreen
              ? ''
              : ` ${L(
                  'This browser has no full-screen mode, so presentation fills the window instead.',
                  'इस ब्राउज़र में फ़ुल-स्क्रीन नहीं है, इसलिए प्रस्तुति खिड़की भर में दिखती है।',
                )}`}
          </p>
          {/* A file that is only read is not a result, so nothing is offered as one. */}
          <SendTo from="pdfview" files={file ? [file] : []} share={false} />
          <DropZone
            compact
            accept="application/pdf,.pdf"
            label={L('Open another PDF.', 'दूसरी PDF खोलें।')}
            onFiles={take}
          />
        </div>
      ) : null}

      <div
        className="pvw-present"
        ref={presentRef}
        data-on={presenting}
        data-dark={settings.dark}
        role="dialog"
        aria-modal="true"
        aria-label={L('Presentation', 'प्रस्तुति')}
        hidden={!presenting}
        onClick={() => setPresentIndex((i) => Math.min(total - 1, i + 1))}
      >
        <canvas
          ref={presentCanvas}
          aria-label={L(`Slide ${presentIndex + 1} of ${total}`, `${total} में से स्लाइड ${presentIndex + 1}`)}
          role="img"
        />
        <span className="pvw-present-count" data-on={counterOn}>
          {presentIndex + 1} / {total}
        </span>
        <button
          type="button"
          className="pvw-present-exit"
          aria-label={L('Leave presentation', 'प्रस्तुति बंद करें')}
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
