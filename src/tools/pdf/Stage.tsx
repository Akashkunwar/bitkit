import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type Ref,
} from 'react'
import { ZoomIn, ZoomOut } from 'lucide-react'
import { annotationId, type Annotation, type PageState, type Point } from '../../lib/pdfEdit'
import { ruleFor, viewBox, wordsUnder } from '../../lib/pdfFind'
import { pageText, type PageText, type TextUnit } from '../../lib/pdfGlyphs'
import { fitExactly, fitNow, widthNow } from '../../lib/pdfFit'
import { boxOf, limitMove, moveMark, NOTE_SIZE, straighten, type Box } from '../../lib/pdfMarks'
import { textAfter, type NewSpan } from '../../lib/pdfTextEdit'
import { useI18n } from '../../lib/i18n'
import { useTouch } from '../../lib/useMedia'
import { Mark } from './Mark'
import { PageCanvas } from './PageCanvas'
import { Selection } from './Selection'
import { TEXT_ROOM, TextBox } from './TextBox'
import { markName, stampSize, type Look, type PageSource, type Stamp, type ToolMode } from './types'
import { usePageView, type PageView } from './usePageView'
import { WordLayer } from './WordLayer'

export const SMALLEST_ZOOM = 0.5
export const LARGEST_ZOOM = 6
const STEPS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4, 6]

export type StageHandle = {
  /** The middle of the part of the page in view, and the size of the page. */
  middle: () => { at: Point; page: { w: number; h: number } } | null
}

type Props = {
  ref?: Ref<StageHandle>
  page: PageState
  /** All pages, to tell which links still lead somewhere. */
  pages: PageState[]
  /** The page as it came, for the words on it. */
  original: PageSource
  /** The page as it is now. */
  source: PageSource
  spans: Map<number, NewSpan> | undefined
  tool: ToolMode
  look: Look
  stamp: Stamp | null
  selected: string | null
  bar: ReactNode
  /** Shown over the top of the page. */
  note: string | null
  onSelect: (id: string | null) => void
  /** With 'select' the last new mark is chosen right away, or the one named. */
  onAdd: (marks: Annotation[], then?: 'select', choose?: string, tag?: string) => void
  onChange: (ann: Annotation, tag?: string) => void
  onRemove: (id: string) => void
  /** New line breaks for a text, if it still reads as it did. */
  onFit: (id: string, before: string, after: string, tag: string) => void
  onWords: (unit: TextUnit, text: string) => void
  onFixedWords: () => void
}

type Typing = { at: Point; ann?: Extract<Annotation, { kind: 'text' }> }

const DRAG_BOXES = ['whiteout', 'highlight', 'redact', 'box', 'oval', 'link']
const DRAG_LINES = ['line', 'arrow', 'underline', 'strike']

/** The page being worked on: zoom, drawing, choosing, moving and typing. */
export function Stage({
  ref,
  page,
  pages,
  original,
  source,
  spans,
  tool,
  look,
  stamp,
  selected,
  bar,
  note,
  onSelect,
  onAdd,
  onChange,
  onRemove,
  onFit,
  onWords,
  onFixedWords,
}: Props) {
  const { language } = useI18n()
  const L = useCallback((en: string, hi: string) => (language === 'hi' ? hi : en), [language])
  const fresh = usePageView(source, page.rotation)
  // A page whose words were changed keeps its size, so the old picture stays until the new one is there.
  const lastView = useRef<{ key: string; view: PageView } | null>(null)
  const viewKey = `${page.id} ${page.rotation}`
  if (fresh) lastView.current = { key: viewKey, view: fresh }
  const view = fresh ?? (lastView.current?.key === viewKey ? lastView.current.view : null)
  const size = useMemo(() => (view ? { w: view.viewport.width, h: view.viewport.height } : null), [view])

  // --- how large the page is shown ---
  const [room, setRoom] = useState(0)
  const [zoom, setZoom] = useState(1)
  const viewRef = useRef<HTMLDivElement>(null)
  const sheetRef = useRef<HTMLDivElement>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  useEffect(() => {
    const node = viewRef.current
    if (!node) return
    const measure = () => {
      // The scroll bar comes and goes with the zoom, so it is left out.
      if (node.offsetWidth > 0) setRoom(Math.max(200, Math.min(900, Math.floor((node.offsetWidth - 18) / 4) * 4)))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => observer.disconnect()
  }, [])
  const width = room * zoom
  const scale = size ? width / size.w : 1

  const pinching = useRef(false)
  /** The spot on the page that has to stay under the fingers, as fractions of the page, and where the fingers are. */
  const anchor = useRef<{ fx: number; fy: number; x: number; y: number } | null>(null)
  const holdAnchor = useCallback(() => {
    const [held, box, sheet] = [anchor.current, viewRef.current, sheetRef.current]
    if (!held || !box || !sheet) return
    const inner = sheet.getBoundingClientRect()
    box.scrollLeft += inner.left + held.fx * inner.width - held.x
    const down = inner.top + held.fy * inner.height - held.y
    const before = box.scrollTop
    box.scrollTop += down
    // With a drawing tool one finger draws, so two fingers also have to move the whole screen.
    const rest = down - (box.scrollTop - before)
    if (pinching.current && Math.abs(rest) > 1) window.scrollBy(0, rest)
  }, [])
  useLayoutEffect(() => {
    holdAnchor()
  }, [width, holdAnchor])

  const zoomTo = useCallback((next: number, at?: { x: number; y: number }) => {
    const [box, sheet] = [viewRef.current, sheetRef.current]
    if (box && sheet) {
      const [outer, inner] = [box.getBoundingClientRect(), sheet.getBoundingClientRect()]
      const x = at?.x ?? outer.left + box.clientWidth / 2
      const y = at?.y ?? outer.top + box.clientHeight / 2
      anchor.current = { fx: (x - inner.left) / inner.width, fy: (y - inner.top) / inner.height, x, y }
    }
    setZoom(Math.min(LARGEST_ZOOM, Math.max(SMALLEST_ZOOM, next)))
  }, [])

  // --- what is being done right now ---
  const [draft, setDraft] = useState<Annotation[] | null>(null)
  const [live, setLive] = useState<Annotation | null>(null)
  const [typing, setTyping] = useState<Typing | null>(null)
  const [wording, setWording] = useState<TextUnit | null>(null)
  const touch = useTouch()
  const finishedAt = useRef(-Infinity)
  /** The browser sends a click after a drag as well. */
  const drew = useRef(false)
  const start = useRef<Point | null>(null)
  /** A mark picked up by the mouse straight away, without choosing it first. */
  const grabbed = useRef<{ ann: Annotation; from: Point; box: Box; next: Annotation | null } | null>(null)

  const zoomNow = useRef(zoom)
  zoomNow.current = zoom
  useEffect(() => {
    const node = viewRef.current
    if (!node) return
    let from: { gap: number; zoom: number } | null = null
    const middle = ({ touches: [a, b] }: TouchEvent) => ({
      x: (a.clientX + b.clientX) / 2,
      y: (a.clientY + b.clientY) / 2,
    })
    const gapOf = ({ touches: [a, b] }: TouchEvent) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1
    const onStart = (event: TouchEvent) => {
      if (event.touches.length !== 2) return
      event.preventDefault()
      pinching.current = true
      start.current = null
      grabbed.current = null
      setDraft(null)
      setLive(null)
      from = { gap: gapOf(event), zoom: zoomNow.current }
      zoomTo(zoomNow.current, middle(event))
    }
    const onMove = (event: TouchEvent) => {
      if (!from || event.touches.length !== 2) return
      event.preventDefault()
      const at = middle(event)
      if (anchor.current) anchor.current = { ...anchor.current, ...at }
      setZoom(Math.min(LARGEST_ZOOM, Math.max(SMALLEST_ZOOM, (from.zoom * gapOf(event)) / from.gap)))
      holdAnchor()
    }
    const onEnd = (event: TouchEvent) => {
      if (event.touches.length < 2) from = null
      // The finger that is lifted last must not leave a mark.
      if (!event.touches.length) window.setTimeout(() => (pinching.current = false), 50)
    }
    // A pinch on a trackpad arrives as the wheel with Ctrl held.
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey) return
      event.preventDefault()
      zoomTo(zoomNow.current * Math.exp(-event.deltaY * 0.01), { x: event.clientX, y: event.clientY })
    }
    node.addEventListener('touchstart', onStart, { passive: false })
    node.addEventListener('touchmove', onMove, { passive: false })
    node.addEventListener('touchend', onEnd)
    node.addEventListener('touchcancel', onEnd)
    node.addEventListener('wheel', onWheel, { passive: false })
    return () => {
      node.removeEventListener('touchstart', onStart)
      node.removeEventListener('touchmove', onMove)
      node.removeEventListener('touchend', onEnd)
      node.removeEventListener('touchcancel', onEnd)
      node.removeEventListener('wheel', onWheel)
    }
  }, [zoomTo, holdAnchor])

  useEffect(() => {
    setDraft(null)
    setTyping(null)
    setWording(null)
    start.current = null
  }, [page.id, tool, page.rotation])
  useEffect(() => {
    if (viewRef.current) viewRef.current.scrollTop = 0
    anchor.current = null
  }, [page.id])

  // --- words already on the page ---
  const [words, setWords] = useState<{ of: PageSource; text: PageText } | null>(null)
  const wantsOriginal = tool === 'edit'
  const wantsWords = wantsOriginal || tool === 'underline' || tool === 'strike'
  const { doc: textDoc, index: textIndex } = wantsOriginal ? original : source
  useEffect(() => {
    if (!wantsWords) return
    let left = false
    pageText(textDoc, textIndex)
      .then((text) => {
        if (!left) setWords({ of: { doc: textDoc, index: textIndex }, text })
      })
      .catch(() => {
        if (!left)
          setWords({
            of: { doc: textDoc, index: textIndex },
            text: { units: [], ops: 0, letters: new Map(), unread: [] },
          })
      })
    return () => {
      left = true
    }
  }, [wantsWords, textDoc, textIndex])
  const text = words && words.of.doc === textDoc && words.of.index === textIndex ? words.text : null

  // --- pointer ---
  const toPoint = useCallback(
    (event: { clientX: number; clientY: number }): Point => {
      const rect = svgRef.current?.getBoundingClientRect()
      if (!rect || !size) return { x: 0, y: 0 }
      return {
        x: ((event.clientX - rect.left) / rect.width) * size.w,
        y: ((event.clientY - rect.top) / rect.height) * size.h,
      }
    },
    [size],
  )
  const markAt = (event: { clientX: number; clientY: number }): Annotation | null => {
    for (const node of document.elementsFromPoint(event.clientX, event.clientY)) {
      const id = node.closest('.pdf-overlay [data-ann]')?.getAttribute('data-ann')
      const found = id && page.annotations.find((ann) => ann.id === id)
      if (found) return found
    }
    return null
  }
  const measure = useCallback(
    (id: string): Box | null => {
      const [svg, node] = [svgRef.current, svgRef.current?.querySelector(`[data-ann="${id}"]`)]
      if (!svg || !node || !size) return null
      const [outer, inner] = [svg.getBoundingClientRect(), node.getBoundingClientRect()]
      const k = size.w / outer.width
      return {
        x: (inner.left - outer.left) * k,
        y: (inner.top - outer.top) * k,
        w: inner.width * k,
        h: inner.height * k,
      }
    },
    [size],
  )

  const drawn = (from: Point, to: Point, straight: boolean): Annotation[] => {
    const id = draft?.[0]?.id ?? annotationId()
    const box = {
      x: Math.min(from.x, to.x),
      y: Math.min(from.y, to.y),
      w: Math.abs(to.x - from.x),
      h: Math.abs(to.y - from.y),
    }
    if (tool === 'whiteout' || tool === 'highlight' || tool === 'redact') {
      const color = tool === 'whiteout' ? '#ffffff' : tool === 'redact' ? '#111111' : look.highlight
      return [{ id, kind: tool, ...box, color, opacity: tool === 'highlight' ? 0.45 : 1 }]
    }
    if (tool === 'link') return [{ id, kind: 'link', ...box, url: '' }]
    if (tool === 'box' || tool === 'oval') {
      if (straight) {
        const side = Math.max(box.w, box.h)
        Object.assign(box, {
          x: to.x < from.x ? from.x - side : from.x,
          y: to.y < from.y ? from.y - side : from.y,
          w: side,
          h: side,
        })
      }
      const fill = look.fill ?? undefined
      return [{ id, kind: 'shape', shape: tool, ...box, color: look.colour, width: look.width, fill }]
    }
    if (tool === 'line' || tool === 'arrow') {
      const end = straight ? straighten(from, to) : to
      return [{ id, kind: 'line', style: tool, lines: [[from, end]], color: look.colour, width: look.width }]
    }
    if (tool !== 'underline' && tool !== 'strike') return []
    const found = text && view ? wordsUnder(text, view.viewport, box) : []
    if (found.length && view) {
      const lines = found.map((span) => ruleFor(span, view.viewport, tool))
      const width = Math.max(0.6, Math.round(found[0].unit.em * 0.07 * 10) / 10)
      return [{ id, kind: 'line', style: tool, lines, color: look.colour, width }]
    }
    // A scan has no words to follow, so the line goes where it was drawn.
    if (box.w < 4) return []
    const y = tool === 'underline' ? box.y + box.h : box.y + box.h / 2
    return [
      {
        id,
        kind: 'line',
        style: tool,
        lines: [
          [
            { x: box.x, y },
            { x: box.x + box.w, y },
          ],
        ],
        color: look.colour,
        width: Math.min(look.width, 1.5),
      },
    ]
  }

  const onDown = (event: ReactPointerEvent<SVGSVGElement>) => {
    drew.current = false
    if (!event.isPrimary || event.button !== 0 || pinching.current || !size) return
    const at = toPoint(event)
    if (tool === 'select') {
      if (event.pointerType === 'touch') return
      const ann = markAt(event)
      const box = ann && (boxOf(ann) ?? measure(ann.id))
      if (!ann || !box) return
      // The frame of the chosen mark is about to appear under the pointer.
      event.currentTarget.setPointerCapture(event.pointerId)
      onSelect(ann.id)
      grabbed.current = { ann, from: at, box, next: null }
      return
    }
    if (tool === 'pen') {
      event.currentTarget.setPointerCapture(event.pointerId)
      setDraft([{ id: annotationId(), kind: 'pen', points: [at], color: look.colour, width: look.width }])
    } else if (DRAG_BOXES.includes(tool) || DRAG_LINES.includes(tool)) {
      event.currentTarget.setPointerCapture(event.pointerId)
      start.current = at
      setDraft([])
    }
  }

  const onMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (!event.isPrimary || pinching.current) return
    const held = grabbed.current
    if (held && size) {
      const at = toPoint(event)
      if (!held.next && Math.hypot(at.x - held.from.x, at.y - held.from.y) * scale < 4) return
      const by = limitMove(held.box, at.x - held.from.x, at.y - held.from.y, size)
      held.next = moveMark(held.ann, by.x, by.y)
      setLive(held.next)
      return
    }
    if (!draft) return
    if (draft[0]?.kind === 'pen') {
      // The browser may bundle several positions into one event; all of them make a smoother line.
      const events = event.nativeEvent.getCoalescedEvents?.() ?? []
      const points = (events.length ? events : [event]).map(toPoint)
      setDraft([{ ...draft[0], points: [...draft[0].points, ...points] }])
    } else if (start.current) setDraft(drawn(start.current, toPoint(event), event.shiftKey))
  }

  const onUp = () => {
    const held = grabbed.current
    grabbed.current = null
    if (held) {
      setLive(null)
      if (held.next) onChange(held.next)
      return
    }
    const done = (draft ?? []).filter((ann) => {
      if (ann.kind === 'pen') return ann.points.length > 1
      if (ann.kind === 'line') return ann.lines.some(([a, b]) => Math.hypot(b.x - a.x, b.y - a.y) > 3)
      return 'w' in ann && ann.w > 2 && ann.h > 2
    })
    setDraft(null)
    start.current = null
    drew.current = done.length > 0
    if (done.length) onAdd(done, tool === 'link' ? 'select' : undefined)
  }

  const onClick = (event: React.MouseEvent<SVGSVGElement>) => {
    if (pinching.current || !size || drew.current) return
    if (tool === 'select') {
      onSelect(markAt(event)?.id ?? null)
      return
    }
    const at = toPoint(event)
    if (tool === 'text') {
      // On a phone a press beside the box is how people finish. It must not open the next one.
      if (performance.now() - finishedAt.current < 500) return
      // Placed on click and not on press, so the browser's own focus handling cannot close the box at once.
      const under = markAt(event)
      if (under?.kind === 'text') setTyping({ at: { x: under.x, y: under.y }, ann: under })
      else setTyping({ at })
    } else if (tool === 'note') {
      const under = markAt(event)
      if (under?.kind === 'note') return onAdd([], 'select', under.id)
      const spot = {
        x: Math.min(Math.max(0, at.x - NOTE_SIZE / 2), size.w - NOTE_SIZE),
        y: Math.min(Math.max(0, at.y - NOTE_SIZE / 2), size.h - NOTE_SIZE),
      }
      onAdd([{ id: annotationId(), kind: 'note', ...spot, text: '', color: look.highlight }], 'select')
    } else if (tool === 'sign' && stamp) {
      if (stamp.kind === 'date') {
        const y = at.y - look.textSize / 2
        const mark = { kind: 'text' as const, text: stamp.text, size: look.textSize, color: look.textColour }
        onAdd([{ id: annotationId(), x: at.x, y, ...mark }], 'select')
      } else {
        const { w, h } = stampSize(stamp.kind, stamp.picture, size)
        const spot = { x: at.x - w / 2, y: at.y - h / 2 }
        onAdd([{ id: annotationId(), kind: 'image', ...spot, w, h, dataUrl: stamp.picture.dataUrl }], 'select')
      }
    }
  }

  // --- the chosen mark ---
  const chosen = tool === 'select' ? (page.annotations.find((ann) => ann.id === selected) ?? null) : null
  const shown = chosen && live?.id === chosen.id ? live : chosen
  const [textBox, setTextBox] = useState<Box | null>(null)
  const [shapesReady, setShapesReady] = useState(0)
  const onShapes = useCallback(() => setShapesReady((n) => n + 1), [])
  useLayoutEffect(() => {
    setTextBox(shown?.kind === 'text' ? measure(shown.id) : null)
  }, [shown, measure, width, shapesReady])
  const box = shown ? (boxOf(shown) ?? textBox) : null

  useImperativeHandle(ref, () => ({
    middle: () => {
      const node = viewRef.current
      if (!node || !size) return null
      const outer = node.getBoundingClientRect()
      const top = Math.max(outer.top, 0)
      const bottom = Math.min(outer.top + node.clientHeight, window.innerHeight)
      const at = toPoint({
        clientX: outer.left + node.clientWidth / 2,
        clientY: (top + Math.max(bottom, top + 40)) / 2,
      })
      const inside = (value: number, whole: number) => Math.min(whole * 0.9, Math.max(whole * 0.1, value))
      return { at: { x: inside(at.x, size.w), y: inside(at.y, size.h) }, page: size }
    },
  }))

  const leadsNowhere = (ann: Annotation) =>
    ann.kind === 'link' && ann.page !== undefined && !pages.some((other) => other.id === ann.page)

  const closeTyping = (value: string | null) => {
    const open = typing
    setTyping(null)
    if (touch && value?.trim()) finishedAt.current = performance.now()
    if (!open || value === null) return
    const letters = open.ann?.size ?? look.textSize
    const typed = value.replace(/\s+$/, '')
    if (!typed.trim()) {
      if (open.ann) onRemove(open.ann.id)
      return
    }
    if (typed === open.ann?.text) return
    let { x } = open.at
    // Near the edge the box was moved in. The text goes there too, as far as it needs to.
    if (size && !open.ann?.turn && x > size.w - TEXT_ROOM / scale) {
      x = Math.min(x, Math.max(0, size.w - TEXT_ROOM / scale, size.w - 6 - widthNow(typed, letters) * 1.1))
    }
    const room = (size?.w ?? 0) - x - 6
    // Turned text runs another way, and for very large letters there is no room for whole words.
    const asTyped = open.ann?.turn || room < letters * 5
    const words = asTyped ? typed : fitNow(typed, letters, room)
    const id = open.ann?.id ?? annotationId()
    const tag = `fit-${id}-${performance.now()}`
    if (open.ann) onChange({ ...open.ann, x, text: words }, tag)
    else {
      const mark = { id, kind: 'text' as const, x, y: open.at.y, text: words, size: letters, color: look.textColour }
      onAdd([mark], undefined, undefined, tag)
    }
    if (asTyped) return
    // The letters in the file are not quite as wide as the ones on this device, and in other scripts far from it.
    fitExactly(typed, letters, room).then(
      (exact) => exact !== words && onFit(id, words, exact, tag),
      // The first guess stays, and saving says what is wrong with the letters.
      () => undefined,
    )
  }

  const wordBox =
    wording && view ? viewBox(wording, view.viewport, spans?.get(wording.id)?.from, spans?.get(wording.id)?.to) : null
  const next = STEPS.find((step) => step > zoom + 0.01)
  const previous = STEPS.findLast((step) => step < zoom - 0.01)

  return (
    <section className="panel pdf-stage-wrap" aria-label={L('Page', 'पेज')}>
      <div className="pdf-bar">
        {bar}
        <div className="pdf-bar-group" role="group" aria-label={L('Zoom', 'ज़ूम')}>
          <button
            type="button"
            className="icon-btn pdf-zoom-out"
            disabled={!previous}
            title={L('Smaller', 'छोटा करें')}
            aria-label={L('Zoom out', 'ज़ूम घटाएँ')}
            onClick={() => previous && zoomTo(previous)}
          >
            <ZoomOut size={18} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="btn-ghost pdf-zoom"
            title={L('Fit the page to the width', 'पेज को चौड़ाई में लाएँ')}
            aria-label={L(
              `Zoom ${Math.round(zoom * 100)}%. Press to fit the page.`,
              `ज़ूम ${Math.round(zoom * 100)}%। पूरा पेज दिखाने के लिए दबाएँ।`,
            )}
            onClick={() => zoomTo(1)}
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            type="button"
            className="icon-btn"
            disabled={!next}
            title={L('Larger', 'बड़ा करें')}
            aria-label={L('Zoom in', 'ज़ूम बढ़ाएँ')}
            onClick={() => next && zoomTo(next)}
          >
            <ZoomIn size={18} aria-hidden="true" />
          </button>
        </div>
      </div>
      <div className="pdf-note" role="status">
        {note ? <p>{note}</p> : null}
      </div>
      <div className="pdf-view" ref={viewRef}>
        {view && size && room ? (
          <div className="pdf-stage" ref={sheetRef} style={{ width, height: size.h * scale }}>
            <PageCanvas view={view} width={width} />
            <svg
              ref={svgRef}
              className="pdf-overlay"
              viewBox={`0 0 ${size.w} ${size.h}`}
              data-tool={tool}
              onPointerDown={onDown}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={() => {
                grabbed.current = null
                start.current = null
                setDraft(null)
                setLive(null)
              }}
              onClick={onClick}
            >
              {page.annotations.map((ann) => {
                const now = live?.id === ann.id ? live : ann
                if (typing?.ann?.id === ann.id) return null
                const choose = tool === 'select'
                return (
                  <g
                    key={ann.id}
                    className="ann"
                    data-ann={ann.id}
                    role={choose ? 'button' : undefined}
                    tabIndex={choose && ann.id !== selected ? 0 : undefined}
                    aria-label={choose ? markName(ann, L) : undefined}
                    onKeyDown={(event) => {
                      if (!choose || (event.key !== 'Enter' && event.key !== ' ')) return
                      event.preventDefault()
                      onSelect(ann.id)
                    }}
                  >
                    <Mark ann={now} onShapes={onShapes} broken={leadsNowhere(ann)} />
                  </g>
                )
              })}
              {draft?.map((ann) => (
                <Mark key={ann.id} ann={ann} />
              ))}
              {tool === 'edit' && text ? (
                <WordLayer
                  text={text}
                  viewport={view.viewport}
                  edits={page.edits}
                  spans={spans}
                  L={L}
                  onPick={(unit) => (unit.editable ? setWording(unit) : onFixedWords())}
                />
              ) : null}
            </svg>
            {shown && box && !typing ? (
              <Selection
                ann={shown}
                box={box}
                page={size}
                L={L}
                toPoint={toPoint}
                onLive={setLive}
                onChange={onChange}
                onTap={(event) => {
                  const under = markAt(event)
                  if (under && under.id !== chosen!.id) onSelect(under.id)
                  else if (chosen!.kind === 'text') setTyping({ at: { x: chosen!.x, y: chosen!.y }, ann: chosen! })
                }}
              />
            ) : null}
            {typing ? (
              <TextBox
                key={typing.ann?.id ?? `${typing.at.x},${typing.at.y}`}
                at={{ x: typing.at.x * scale, y: typing.at.y * scale }}
                size={(typing.ann?.size ?? look.textSize) * scale}
                colour={typing.ann?.color ?? look.textColour}
                start={typing.ann?.text ?? ''}
                label={typing.ann ? L('Change the text', 'टेक्स्ट बदलें') : L('Text to add', 'जोड़ने का टेक्स्ट')}
                onDone={closeTyping}
                onCancel={() => closeTyping(null)}
              />
            ) : null}
            {wording && wordBox ? (
              <TextBox
                key={`word-${wording.id}`}
                single
                at={{ x: wordBox.x * scale, y: wordBox.y * scale - 2 }}
                size={Math.min(wording.em, wordBox.h) * scale}
                colour="#10201f"
                start={textAfter(wording, page.edits)}
                label={L('Change this text', 'यह टेक्स्ट बदलें')}
                width={wordBox.w * scale + 12}
                onDone={(value) => {
                  setWording(null)
                  onWords(wording, value)
                }}
                onCancel={() => setWording(null)}
              />
            ) : null}
          </div>
        ) : (
          <div className="pdf-stage-empty" style={{ height: width * 1.41 }} />
        )}
      </div>
      {tool === 'edit' && text && !text.units.some((unit) => unit.run.visible) ? (
        <p className="hint" role="status">
          {L(
            'There is no text on this page that can be changed. It is probably a scan or a picture.',
            'इस पेज पर ऐसा कोई टेक्स्ट नहीं है जिसे बदला जा सके। शायद यह स्कैन या तस्वीर है।',
          )}
        </p>
      ) : null}
    </section>
  )
}
