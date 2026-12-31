import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { ZoomIn, ZoomOut } from 'lucide-react'
import { niceTicks, waveformPeaks } from '../../lib/audioDsp'
import type { Range } from '../../lib/audioSteps'
import { showClock } from '../../lib/captions'
import type { Sound } from '../../lib/editorEngine'
import { clampView, columnsFrom, panView, zoomView, type View } from '../../lib/waveView'
import type { Translate } from './messages'
import { useThemeColors } from './useThemeColors'

type Props = {
  sound: Sound
  view: View
  onView: (view: View) => void
  selection: Range | null
  onSelect: (selection: Range | null) => void
  onSeek: (seconds: number) => void
  /** The playhead, in seconds. */
  now: () => number
  playing: boolean
  /** Changes when the playhead was moved while nothing plays. */
  moved: number
  onToggle: () => void
  markers: number[]
  onMark: () => void
  /** Samples of the sound shown, for a very close look. */
  read: (from: number, count: number) => Promise<Float32Array[]>
  L: Translate
}

const HEIGHT = 150
const AXIS = 18
const OVERVIEW = 34

type Finger = { x: number; y: number }
type Drag =
  | { kind: 'press'; x: number }
  | { kind: 'select'; anchor: number }
  | { kind: 'pinch'; view: View; middle: number; apart: number }

/** The waveform: drag to select, pinch or use the buttons to look closer, and move along with the strip below. */
export function WaveEditor({
  sound,
  view,
  onView,
  selection,
  onSelect,
  onSeek,
  now,
  playing,
  moved,
  onToggle,
  markers,
  onMark,
  read,
  L,
}: Props) {
  const wrap = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const head = useRef<HTMLDivElement>(null)
  const fingers = useRef(new Map<number, Finger>())
  const drag = useRef<Drag | null>(null)
  const [width, setWidth] = useState(600)
  const colors = useThemeColors()
  const duration = sound.frames / sound.sampleRate
  const span = view.end - view.start
  const zoomed = span < duration - 1e-6

  useEffect(() => {
    const el = wrap.current
    if (!el) return
    const measure = () => setWidth(Math.max(120, Math.floor(el.clientWidth)))
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  // Closer than the peak index goes, the samples themselves are fetched.
  const from = Math.floor(view.start * sound.sampleRate)
  const to = Math.ceil(view.end * sound.sampleRate)
  const close = (to - from) / width < sound.index.size
  const [near, setNear] = useState<{ sound: Sound; from: number; planes: Float32Array[] } | null>(null)
  useEffect(() => {
    if (!close) return
    let gone = false
    // A little on both sides, so small moves need no new samples.
    const extra = to - from
    const first = Math.max(0, from - extra)
    const timer = window.setTimeout(() => {
      read(first, extra * 3)
        .then((planes) => {
          if (!gone) setNear({ sound, from: first, planes })
        })
        .catch(() => undefined)
    }, 60)
    return () => {
      gone = true
      window.clearTimeout(timer)
    }
  }, [close, from, to, read, sound])

  const peaks = useMemo(() => {
    const length = near?.planes[0]?.length ?? 0
    if (close && near?.sound === sound && near.from <= from && near.from + length >= Math.min(to, sound.frames)) {
      return waveformPeaks(near.planes, width, from - near.from, to - near.from)
    }
    return columnsFrom(sound.index, from, to, width)
  }, [close, near, sound, from, to, width])

  useEffect(() => {
    const el = canvas.current
    const ctx = el?.getContext('2d')
    if (!el || !ctx) return
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    el.width = Math.round(width * dpr)
    el.height = Math.round(HEIGHT * dpr)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, width, HEIGHT)
    const plot = HEIGHT - AXIS
    const middle = plot / 2
    const place = (seconds: number) => ((seconds - view.start) / span) * width
    if (selection) {
      const a = Math.max(-2, place(selection.start))
      const b = Math.min(width + 2, place(selection.end))
      if (b > a) {
        ctx.fillStyle = colors.accentSoft
        ctx.fillRect(a, 0, Math.max(1, b - a), plot)
      }
    }
    ctx.fillStyle = colors.line
    ctx.fillRect(0, Math.round(middle), width, 1)
    ctx.fillStyle = colors.accent
    for (let x = 0; x < width; x += 1) {
      const top = middle - Math.min(1, peaks.max[x]) * middle * 0.95
      const bottom = middle - Math.max(-1, peaks.min[x]) * middle * 0.95
      ctx.fillRect(x, top, 1, Math.max(1, bottom - top))
    }
    if (selection) {
      ctx.fillStyle = colors.ink
      for (const edge of [place(selection.start), place(selection.end)]) {
        if (edge < -8 || edge > width + 8) continue
        ctx.fillRect(Math.round(edge) - 1, 0, 2, plot)
        ctx.beginPath()
        ctx.roundRect?.(edge - 5, middle - 13, 10, 26, 4)
        ctx.fill()
      }
    }
    ctx.font = '600 11px system-ui, sans-serif'
    ctx.textBaseline = 'middle'
    markers.forEach((time, i) => {
      const x = Math.round(place(time))
      if (x < -20 || x > width + 20) return
      ctx.fillStyle = colors.muted
      ctx.fillRect(x, 0, 1, plot)
      const text = String(i + 1)
      const wide = ctx.measureText(text).width + 8
      ctx.fillStyle = colors.ink
      ctx.fillRect(x, 0, wide, 15)
      ctx.fillStyle = colors.bg
      ctx.fillText(text, x + 4, 8)
    })
    ctx.fillStyle = colors.muted
    ctx.font = '11px system-ui, sans-serif'
    ctx.textBaseline = 'bottom'
    const digits = span < 0.5 ? 3 : span < 10 ? 1 : 0
    for (const tick of niceTicks(view.start, view.end, Math.max(2, Math.floor(width / 90)))) {
      const x = place(tick)
      ctx.fillRect(Math.round(x), plot, 1, 4)
      const text = showClock(tick, digits)
      const wide = ctx.measureText(text).width
      ctx.fillText(text, Math.min(width - wide, Math.max(0, x - wide / 2)), HEIGHT - 1)
    }
  }, [peaks, width, colors, selection, markers, view, span])

  // The playhead moves without drawing the page again, and turns the page when it runs off the side.
  const viewRef = useRef(view)
  viewRef.current = view
  useEffect(() => {
    let frame = 0
    const place = () => {
      const time = now()
      const el = head.current
      const { start, end } = viewRef.current
      if (el) {
        const x = ((time - start) / (end - start)) * width
        el.style.transform = `translateX(${x}px)`
        el.style.visibility = x < -1 || x > width + 1 ? 'hidden' : 'visible'
      }
      if (playing && !fingers.current.size && end - start < duration - 1e-6 && (time > end || time < start)) {
        onView(clampView({ start: time, end: time + end - start }, duration))
      }
      if (playing) frame = requestAnimationFrame(place)
    }
    place()
    return () => cancelAnimationFrame(frame)
  }, [playing, moved, now, duration, width, view, onView])

  const timeAt = useCallback(
    (clientX: number) => {
      const box = canvas.current?.getBoundingClientRect()
      if (!box?.width) return 0
      const { start, end } = viewRef.current
      return Math.max(0, Math.min(duration, start + ((clientX - box.left) / box.width) * (end - start)))
    },
    [duration],
  )

  // React listens to the wheel passively, which would let the page scroll or zoom as well.
  useEffect(() => {
    const el = wrap.current
    if (!el) return
    const onWheel = (event: WheelEvent) => {
      const current = viewRef.current
      if (event.ctrlKey || event.metaKey) {
        event.preventDefault()
        onView(zoomView(current, Math.exp(-event.deltaY / 200), timeAt(event.clientX), duration))
        return
      }
      const along = event.shiftKey ? event.deltaY || event.deltaX : event.deltaX
      if (Math.abs(along) <= Math.abs(event.shiftKey ? 0 : event.deltaY)) return
      event.preventDefault()
      onView(panView(current, (along / width) * (current.end - current.start), duration))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [duration, onView, timeAt, width])

  const twoFingers = () => {
    const [a, b] = [...fingers.current.values()]
    return { apart: Math.max(20, Math.abs(a.x - b.x)), middle: (a.x + b.x) / 2 }
  }

  const onPointerDown = (event: PointerEvent<HTMLCanvasElement>) => {
    if (event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    if (fingers.current.size === 2) {
      const { apart, middle } = twoFingers()
      drag.current = { kind: 'pinch', view, apart, middle: timeAt(middle) }
      return
    }
    if (fingers.current.size > 2) return
    // Near the edge of the selection, move that edge instead of starting again.
    const reach = (event.pointerType === 'mouse' ? 7 : 24) * (span / width)
    const time = timeAt(event.clientX)
    if (selection) {
      const toStart = Math.abs(time - selection.start)
      const toEnd = Math.abs(time - selection.end)
      if (Math.min(toStart, toEnd) <= reach) {
        drag.current = { kind: 'select', anchor: toStart < toEnd ? selection.end : selection.start }
        return
      }
    }
    drag.current = { kind: 'press', x: event.clientX }
  }

  const onPointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
    if (!fingers.current.has(event.pointerId)) return
    fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    const current = drag.current
    if (!current) return
    if (current.kind === 'pinch') {
      if (fingers.current.size < 2) return
      const { apart, middle } = twoFingers()
      const box = canvas.current!.getBoundingClientRect()
      const wide = ((current.view.end - current.view.start) * current.apart) / apart
      const start = current.middle - ((middle - box.left) / box.width) * wide
      onView(clampView({ start, end: start + wide }, duration))
      return
    }
    if (current.kind === 'press') {
      if (Math.abs(event.clientX - current.x) < (event.pointerType === 'mouse' ? 4 : 8)) return
      drag.current = { kind: 'select', anchor: timeAt(current.x) }
    }
    const active = drag.current
    if (active?.kind !== 'select') return
    const box = canvas.current!.getBoundingClientRect()
    const over = event.clientX > box.right ? event.clientX - box.right : Math.min(0, event.clientX - box.left)
    if (over && zoomed) onView(panView(view, (over / box.width) * span * 0.3, duration))
    const time = timeAt(event.clientX)
    onSelect({ start: Math.min(active.anchor, time), end: Math.max(active.anchor, time) })
  }

  const onPointerUp = (event: PointerEvent<HTMLCanvasElement>) => {
    fingers.current.delete(event.pointerId)
    const current = drag.current
    if (current?.kind === 'pinch') {
      if (!fingers.current.size) drag.current = null
      return
    }
    drag.current = null
    if (current?.kind === 'press' && event.type === 'pointerup') {
      onSelect(null)
      onSeek(timeAt(event.clientX))
    }
  }

  const zoomBy = (factor: number) => {
    const time = now()
    const middle = selection
      ? (selection.start + selection.end) / 2
      : time >= view.start && time <= view.end
        ? time
        : (view.start + view.end) / 2
    onView(zoomView(view, factor, middle, duration))
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget || event.metaKey || event.ctrlKey || event.altKey) return
    const nudge = (event.shiftKey ? 0.2 : 0.02) * span
    const go = (seconds: number) => {
      const time = Math.max(0, Math.min(duration, seconds))
      onSeek(time)
      if (time < view.start || time > view.end)
        onView(clampView({ start: time - span / 2, end: time + span / 2 }, duration))
    }
    const actions: Record<string, () => void> = {
      ArrowLeft: () => go(now() - nudge),
      ArrowRight: () => go(now() + nudge),
      Home: () => go(0),
      End: () => go(duration),
      PageUp: () => onView(panView(view, -span * 0.8, duration)),
      PageDown: () => onView(panView(view, span * 0.8, duration)),
      '+': () => zoomBy(2),
      '=': () => zoomBy(2),
      '-': () => zoomBy(0.5),
      ' ': onToggle,
      m: onMark,
      M: onMark,
      '[': () => onSelect({ start: Math.min(now(), selection?.end ?? duration), end: selection?.end ?? duration }),
      ']': () => onSelect({ start: selection?.start ?? 0, end: Math.max(now(), selection?.start ?? 0) }),
      Escape: () => onSelect(null),
    }
    const action = actions[event.key]
    if (!action) return
    event.preventDefault()
    action()
  }

  return (
    <div className="aud-look">
      <div
        ref={wrap}
        className="aud-wave aud-wave-live"
        tabIndex={0}
        role="group"
        aria-label={L(
          'Waveform. Arrow keys move the playhead, Space plays, M adds a marker, [ and ] select from or up to the playhead, plus and minus zoom.',
          'आवाज़ की लहर। तीर वाली कुंजियाँ प्लेहेड हिलाती हैं, Space चलाता है, M निशान लगाता है, [ और ] प्लेहेड से चुनते हैं, प्लस और माइनस ज़ूम करते हैं।',
        )}
        onKeyDown={onKeyDown}
      >
        <canvas
          ref={canvas}
          style={{ width: `${width}px`, height: `${HEIGHT}px` }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        />
        <div ref={head} className="aud-playhead" aria-hidden="true" style={{ height: `${HEIGHT - AXIS}px` }} />
      </div>
      {zoomed ? <Overview sound={sound} view={view} onView={onView} width={width} duration={duration} L={L} /> : null}
      <div className="row aud-zoom">
        <button
          type="button"
          className="icon-btn"
          disabled={!zoomed}
          aria-label={L('Zoom out', 'दूर से देखें')}
          title={L('Zoom out', 'दूर से देखें')}
          onClick={() => zoomBy(0.5)}
        >
          <ZoomOut size={17} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="icon-btn"
          aria-label={L('Zoom in', 'पास से देखें')}
          title={L('Zoom in', 'पास से देखें')}
          onClick={() => zoomBy(2)}
        >
          <ZoomIn size={17} aria-hidden="true" />
        </button>
        {selection && selection.end - selection.start > 0.01 ? (
          <button
            type="button"
            className="btn"
            onClick={() => {
              const room = (selection.end - selection.start) * 0.1
              onView(clampView({ start: selection.start - room, end: selection.end + room }, duration))
            }}
          >
            {L('Fill with selection', 'चुना हिस्सा पूरा दिखाएँ')}
          </button>
        ) : null}
        {zoomed ? (
          <button type="button" className="btn" onClick={() => onView({ start: 0, end: duration })}>
            {L('Show all', 'पूरा दिखाएँ')}
          </button>
        ) : null}
      </div>
    </div>
  )
}

/** The whole sound in a thin strip, with the part on screen marked. Drag it to move along. */
function Overview({
  sound,
  view,
  onView,
  width,
  duration,
  L,
}: Pick<Props, 'sound' | 'view' | 'onView' | 'L'> & { width: number; duration: number }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const grab = useRef(0)
  const colors = useThemeColors()
  const span = view.end - view.start

  useEffect(() => {
    const el = canvas.current
    const ctx = el?.getContext('2d')
    if (!el || !ctx) return
    el.width = width
    el.height = OVERVIEW
    ctx.clearRect(0, 0, width, OVERVIEW)
    const { min, max } = columnsFrom(sound.index, 0, sound.frames, width)
    const middle = OVERVIEW / 2
    ctx.fillStyle = colors.muted
    for (let x = 0; x < width; x += 1) {
      const top = middle - max[x] * middle
      ctx.fillRect(x, top, 1, Math.max(1, middle - min[x] * middle - top))
    }
  }, [sound, width, colors])

  const timeAt = (clientX: number) => {
    const box = canvas.current!.getBoundingClientRect()
    return ((clientX - box.left) / box.width) * duration
  }

  return (
    <div
      className="aud-strip"
      role="slider"
      tabIndex={0}
      aria-label={L('Move along the sound', 'आवाज़ में आगे-पीछे जाएँ')}
      aria-valuemin={0}
      aria-valuemax={Math.round(duration - span)}
      aria-valuenow={Math.round(view.start)}
      aria-valuetext={`${showClock(view.start, span < 10 ? 1 : 0)} – ${showClock(view.end, span < 10 ? 1 : 0)}`}
      onKeyDown={(event) => {
        const steps: Record<string, number> = { ArrowLeft: -0.2, ArrowRight: 0.2, PageUp: -0.9, PageDown: 0.9 }
        if (steps[event.key] === undefined) return
        event.preventDefault()
        onView(panView(view, steps[event.key] * span, duration))
      }}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId)
        const time = timeAt(event.clientX)
        // Taking hold inside the box moves it from there; anywhere else jumps to it first.
        const inside = time >= view.start && time <= view.end
        grab.current = inside ? time - view.start : span / 2
        if (!inside) onView(clampView({ start: time - span / 2, end: time + span / 2 }, duration))
      }}
      onPointerMove={(event) => {
        if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
        const start = timeAt(event.clientX) - grab.current
        onView(clampView({ start, end: start + span }, duration))
      }}
    >
      <canvas ref={canvas} />
      <span
        className="aud-strip-box"
        style={{ left: `${(view.start / duration) * 100}%`, width: `${Math.max(1, (span / duration) * 100)}%` }}
      />
    </div>
  )
}
