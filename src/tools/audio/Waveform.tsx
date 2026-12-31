import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { niceTicks, waveformPeaks, type AudioData, type Peaks } from '../../lib/audioDsp'
import { formatClock } from '../../lib/media'
import { useI18n } from '../../lib/i18n'
import { useThemeColors } from './useThemeColors'

export type Selection = { start: number; end: number }

type Props = {
  duration: number
  /**
   * Peaks for a given column count. A function rather than the audio itself:
   * React's dev profiler diffs changed props deeply, and walking millions of
   * samples in a Float32Array runs it out of memory.
   */
  peaksFor: (columns: number) => Peaks
  selection: Selection | null
  onSelect: (selection: Selection | null) => void
  onSeek: (seconds: number) => void
  /** Current playhead in seconds. */
  position: () => number
  playing: boolean
  label: string
}

const HEIGHT = 140
const AXIS = 18

export function Waveform({ duration, peaksFor, selection, onSelect, onSeek, position, playing, label }: Props) {
  const { language } = useI18n()
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const headRef = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; moved: boolean; pointer: number } | null>(null)
  const [width, setWidth] = useState(600)
  const colors = useThemeColors()

  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const measure = () => setWidth(Math.max(120, Math.floor(el.clientWidth)))
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const peaks = useMemo(() => peaksFor(width), [peaksFor, width])

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    canvas.width = Math.round(width * dpr)
    canvas.height = Math.round(HEIGHT * dpr)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, width, HEIGHT)
    const plot = HEIGHT - AXIS
    const mid = plot / 2
    if (selection && duration > 0) {
      const a = (selection.start / duration) * width
      const b = (selection.end / duration) * width
      ctx.fillStyle = colors.accentSoft
      ctx.fillRect(a, 0, Math.max(1, b - a), plot)
    }
    ctx.strokeStyle = colors.line
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(0, mid + 0.5)
    ctx.lineTo(width, mid + 0.5)
    ctx.stroke()
    ctx.fillStyle = colors.accent
    for (let x = 0; x < width; x += 1) {
      const top = mid - peaks.max[x] * mid * 0.95
      const bottom = mid - peaks.min[x] * mid * 0.95
      ctx.fillRect(x, top, 1, Math.max(1, bottom - top))
    }
    ctx.fillStyle = colors.muted
    ctx.font = '11px system-ui, sans-serif'
    ctx.textBaseline = 'bottom'
    const ticks = niceTicks(0, duration, Math.max(2, Math.floor(width / 90)))
    for (const t of ticks) {
      const x = (t / Math.max(1e-9, duration)) * width
      ctx.fillRect(Math.round(x), plot, 1, 4)
      const text = duration < 10 ? `${t.toFixed(t % 1 ? 1 : 0)}s` : formatClock(t)
      const w = ctx.measureText(text).width
      ctx.fillText(text, Math.min(width - w, Math.max(0, x - w / 2)), HEIGHT - 1)
    }
  }, [peaks, width, colors, selection, duration])

  // The playhead moves without re-rendering React.
  useEffect(() => {
    let frame = 0
    const place = () => {
      const head = headRef.current
      if (head && duration > 0) head.style.transform = `translateX(${(position() / duration) * width}px)`
      if (playing) frame = requestAnimationFrame(place)
    }
    place()
    return () => cancelAnimationFrame(frame)
  }, [playing, position, duration, width])

  const timeAt = (clientX: number) => {
    const rect = canvasRef.current?.getBoundingClientRect()
    if (!rect || !rect.width) return 0
    return Math.max(0, Math.min(duration, ((clientX - rect.left) / rect.width) * duration))
  }

  const onPointerDown = (event: PointerEvent<HTMLCanvasElement>) => {
    if (event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { x: event.clientX, moved: false, pointer: event.pointerId }
  }

  const onPointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
    const start = drag.current
    if (!start || start.pointer !== event.pointerId) return
    if (!start.moved && Math.abs(event.clientX - start.x) < 4) return
    start.moved = true
    const a = timeAt(start.x)
    const b = timeAt(event.clientX)
    onSelect({ start: Math.min(a, b), end: Math.max(a, b) })
  }

  const onPointerUp = (event: PointerEvent<HTMLCanvasElement>) => {
    const start = drag.current
    drag.current = null
    if (!start || start.moved) return
    onSelect(null)
    onSeek(timeAt(event.clientX))
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 5 : 1
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault()
      const next = position() + (event.key === 'ArrowLeft' ? -step : step)
      onSeek(Math.max(0, Math.min(duration, next)))
    } else if (event.key === 'Home') {
      event.preventDefault()
      onSeek(0)
    }
  }

  return (
    <div
      ref={wrapRef}
      className="aud-wave"
      tabIndex={0}
      role="group"
      aria-label={
        language === 'hi'
          ? `${label}। हिस्सा चुनने के लिए खींचें। बाएँ और दाएँ तीर से चलने की जगह बदलती है।`
          : `${label}. Drag to select a range. Left and right arrows move the playhead.`
      }
      onKeyDown={onKeyDown}
    >
      <canvas
        ref={canvasRef}
        style={{ width: `${width}px`, height: `${HEIGHT}px` }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => {
          drag.current = null
        }}
      />
      <div ref={headRef} className="aud-playhead" aria-hidden="true" style={{ height: `${HEIGHT - AXIS}px` }} />
    </div>
  )
}

/** A small static waveform for list cards. */
export function MiniWave({ audio, width = 160, height = 56 }: { audio: AudioData; width?: number; height?: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const colors = useThemeColors()
  const peaks = useMemo(() => waveformPeaks(audio.channels, width), [audio, width])
  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    canvas.width = width
    canvas.height = height
    ctx.clearRect(0, 0, width, height)
    ctx.fillStyle = colors.accent
    // Scaled to the clip's own peak so quiet clips still show their shape.
    let loudest = 0
    for (let x = 0; x < width; x += 1) loudest = Math.max(loudest, peaks.max[x], -peaks.min[x])
    const mid = height / 2
    const gain = loudest > 0 ? (mid * 0.95) / loudest : 0
    for (let x = 0; x < width; x += 1) {
      const top = mid - peaks.max[x] * gain
      const bottom = mid - peaks.min[x] * gain
      ctx.fillRect(x, top, 1, Math.max(1, bottom - top))
    }
  }, [peaks, colors, width, height])
  return <canvas ref={ref} className="aud-mini" aria-hidden="true" />
}
