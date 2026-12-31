import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { Maximize, Minus, Plus, RotateCcw } from 'lucide-react'
import { useI18n } from '../../lib/i18n'
import { frameOf, placeText, usable, viewOf, zoomed, type Frame, type GraphPoint, type View } from '../../lib/graph'
import { drawScene, nearest, toX, toY, type Line, type Look, type Scene, type Size, traceLine } from './draw'

export type Spot = { x: number; y: number; number?: number; color: string }

type Props = {
  lines: Line[]
  frame: Frame
  onFrame: (change: (frame: Frame) => Frame) => void
  size: Size
  onSize: (size: Size) => void
  points: readonly GraphPoint[]
  spot: Spot | null
  onSpot: (spot: Spot | null) => void
  look: Look
  degrees: boolean
  label: string
  onHome: () => void
  onFit: () => void
  /** Filled in here, so that Download can draw the same picture. */
  scene: { current: Scene | null }
}

/** Dragging closer than this to a line follows it; anywhere else moves the graph. */
const REACH = { mouse: 12, touch: 24 }

export function GraphCanvas(props: Props) {
  const { lines, frame, onFrame, size, onSize, points, spot, onSpot, look, degrees, label, onHome, onFit, scene } =
    props
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const box = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [focused, setFocused] = useState(false)

  const view = useMemo(() => viewOf(frame, size.width, size.height), [frame, size])
  const traces = useMemo(() => lines.map((line) => traceLine(line, view, size)), [lines, view, size])
  const now: Scene = { view, size, traces, points, look, degrees, spot }
  scene.current = now

  const measured = useRef(onSize)
  measured.current = onSize
  useEffect(() => {
    const element = box.current
    if (!element) return undefined
    const measure = () => {
      const { width, height } = element.getBoundingClientRect()
      if (width > 20 && height > 20) measured.current({ width: Math.round(width), height: Math.round(height) })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const element = canvas.current
    const ctx = element?.getContext('2d')
    if (!element || !ctx) return undefined
    const paint = window.requestAnimationFrame(() => {
      const ratio = Math.min(3, window.devicePixelRatio || 1)
      const [width, height] = [Math.round(size.width * ratio), Math.round(size.height * ratio)]
      if (element.width !== width) element.width = width
      if (element.height !== height) element.height = height
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
      drawScene(ctx, now)
    })
    return () => window.cancelAnimationFrame(paint)
  })

  const change = (next: (view: View) => View) =>
    onFrame((old) => {
      const from = viewOf(old, size.width, size.height)
      const to = next(from)
      return to === from || !usable(to) ? old : frameOf(to, size.width, size.height)
    })
  const zoom = (by: number, px = size.width / 2, py = size.height / 2) =>
    change((from) =>
      zoomed(
        from,
        by,
        from.x0 + (px / size.width) * (from.x1 - from.x0),
        from.y1 - (py / size.height) * (from.y1 - from.y0),
      ),
    )
  const move = (dx: number, dy: number) =>
    change((from) => {
      const x = (dx / size.width) * (from.x1 - from.x0)
      const y = (dy / size.height) * (from.y1 - from.y0)
      return { x0: from.x0 - x, x1: from.x1 - x, y0: from.y0 + y, y1: from.y1 + y }
    })

  const latest = useRef({ zoom, focused })
  latest.current = { zoom, focused }
  useEffect(() => {
    const element = canvas.current
    if (!element) return undefined
    const onWheel = (event: WheelEvent) => {
      // The page keeps scrolling past the graph until somebody is working in it.
      if (!event.ctrlKey && !event.metaKey && !latest.current.focused) return
      event.preventDefault()
      const rect = element.getBoundingClientRect()
      const turn = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY
      const by = Math.exp(Math.max(-60, Math.min(60, turn)) * (event.ctrlKey ? 0.012 : 0.004))
      latest.current.zoom(by, event.clientX - rect.left, event.clientY - rect.top)
    }
    element.addEventListener('wheel', onWheel, { passive: false })
    return () => element.removeEventListener('wheel', onWheel)
  }, [])

  /** The point worth knowing nearby, or else the nearest place on a line. */
  const spotAt = (px: number, py: number, reach: number, far = reach): Spot | null => {
    let best: GraphPoint | null = null
    let distance = reach
    for (const point of points) {
      const away = Math.hypot(toX(point.x, view, size) - px, toY(point.y, view, size) - py)
      if (away < distance) [best, distance] = [point, away]
    }
    if (best) {
      const [first] = best.lines
      const line = lines.find((item) => item.number === first + 1)
      return {
        x: best.x,
        y: best.y,
        number: best.lines.length > 1 ? undefined : line?.number,
        color: line?.color ?? look.ink,
      }
    }
    const found = nearest(traces, px, py, far)
    if (!found) return null
    const { line } = found.trace
    const x = view.x0 + (found.x / size.width) * (view.x1 - view.x0)
    const y = view.y1 - (found.y / size.height) * (view.y1 - view.y0)
    const exact = line.plot.kind === 'curve' ? line.plot.f(x) : y
    return { x, y: Number.isFinite(exact) ? exact : y, number: line.number, color: line.color }
  }

  const fingers = useRef(new Map<number, { x: number; y: number }>())
  const following = useRef(false)
  const place = (event: PointerEvent) => {
    const rect = canvas.current!.getBoundingClientRect()
    return { x: event.clientX - rect.left, y: event.clientY - rect.top }
  }

  const onPointerDown = (event: PointerEvent<HTMLCanvasElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    const at = place(event)
    fingers.current.set(event.pointerId, at)
    if (fingers.current.size > 1) {
      following.current = false
      return
    }
    const found = spotAt(at.x, at.y, event.pointerType === 'mouse' ? REACH.mouse : REACH.touch)
    following.current = !!found
    onSpot(found)
  }

  const onPointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
    const at = place(event)
    const before = fingers.current.get(event.pointerId)
    if (!before) {
      if (event.pointerType === 'mouse') onSpot(spotAt(at.x, at.y, REACH.mouse))
      return
    }
    if (fingers.current.size === 1) {
      if (following.current) {
        // A finger that slips off the line goes on reading it.
        const found = spotAt(at.x, at.y, 10, 80)
        if (found) onSpot(found)
      } else move(at.x - before.x, at.y - before.y)
    } else {
      const other = [...fingers.current].find(([id]) => id !== event.pointerId)![1]
      const was = Math.hypot(before.x - other.x, before.y - other.y)
      const is = Math.hypot(at.x - other.x, at.y - other.y)
      if (was > 4 && is > 4) zoom(was / is, (at.x + other.x) / 2, (at.y + other.y) / 2)
      move((at.x - before.x) / 2, (at.y - before.y) / 2)
    }
    fingers.current.set(event.pointerId, at)
  }

  const onPointerEnd = (event: PointerEvent<HTMLCanvasElement>) => {
    fingers.current.delete(event.pointerId)
    // A finger left over from a pinch goes on moving the graph.
    following.current = false
  }

  const onKeyDown = (event: KeyboardEvent<HTMLCanvasElement>) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return
    const far = 40
    const actions: Record<string, () => void> = {
      ArrowLeft: () => move(far, 0),
      ArrowRight: () => move(-far, 0),
      ArrowUp: () => move(0, far),
      ArrowDown: () => move(0, -far),
      '+': () => zoom(0.8),
      '=': () => zoom(0.8),
      '-': () => zoom(1.25),
      '0': onHome,
      Escape: () => event.currentTarget.blur(),
    }
    if (!Object.hasOwn(actions, event.key)) return
    event.preventDefault()
    event.stopPropagation()
    actions[event.key]()
  }

  const reading = spot ? `${spot.number ? `${spot.number}: ` : ''}${placeText(spot, view)}` : ''

  const button = (name: string, icon: ReactNode, onClick: () => void) => (
    <button type="button" className="icon-btn" aria-label={name} title={name} onClick={onClick}>
      {icon}
    </button>
  )

  return (
    <div className="graph-box" ref={box}>
      <canvas
        ref={canvas}
        className="graph-canvas"
        role="img"
        aria-label={label}
        aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown + - 0"
        tabIndex={0}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onPointerLeave={(event) => {
          if (event.pointerType === 'mouse' && !fingers.current.size) onSpot(null)
        }}
        onKeyDown={onKeyDown}
      />
      {reading ? <output className="graph-reading">{reading}</output> : null}
      <div className="graph-buttons" role="group" aria-label={L('View', 'दृश्य')}>
        {button(L('Zoom in', 'पास लाएँ'), <Plus size={18} aria-hidden="true" />, () => zoom(0.6))}
        {button(L('Zoom out', 'दूर करें'), <Minus size={18} aria-hidden="true" />, () => zoom(1 / 0.6))}
        {button(L('Fit the lines', 'पूरी रेखा दिखाएँ'), <Maximize size={17} aria-hidden="true" />, onFit)}
        {button(L('Back to the start', 'शुरू वाली जगह पर'), <RotateCcw size={17} aria-hidden="true" />, onHome)}
      </div>
    </div>
  )
}
