import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { ErrorText } from '../../components/ErrorText'
import { useI18n } from '../../lib/i18n'
import type { Share } from '../../lib/pdfPagePlace'
import { renderPageCanvas } from '../../lib/pdfRaster'
import { shownSize, type Sheet, type Source } from './sheets'
import type { Thumbs } from './useThumbs'

type Side = 'top' | 'right' | 'bottom' | 'left'
type Handle = Side | 'tl' | 'tr' | 'bl' | 'br' | 'move'

/** The smallest frame, as a share of the page. */
const LEAST = 0.03
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value))

const MOVES: Record<Handle, Side[]> = {
  top: ['top'],
  right: ['right'],
  bottom: ['bottom'],
  left: ['left'],
  tl: ['top', 'left'],
  tr: ['top', 'right'],
  bl: ['bottom', 'left'],
  br: ['bottom', 'right'],
  move: [],
}

/** Pulls sides of the frame along, never past each other or off the page. */
function pull(frame: Share, sides: readonly Side[], dx: number, dy: number): Share {
  let [left, top, right, bottom] = [frame.x, frame.y, frame.x + frame.w, frame.y + frame.h]
  if (!sides.length) {
    const x = clamp(left + dx, 0, 1 - frame.w)
    const y = clamp(top + dy, 0, 1 - frame.h)
    return { ...frame, x, y }
  }
  if (sides.includes('left')) left = clamp(left + dx, 0, right - LEAST)
  if (sides.includes('right')) right = clamp(right + dx, left + LEAST, 1)
  if (sides.includes('top')) top = clamp(top + dy, 0, bottom - LEAST)
  if (sides.includes('bottom')) bottom = clamp(bottom + dy, top + LEAST, 1)
  return { x: left, y: top, w: right - left, h: bottom - top }
}

type Props = {
  sheets: readonly Sheet[]
  sources: ReadonlyMap<string, Source>
  thumbs: Thumbs
  /** Which of the pages is on show. */
  at: number
  onAt: (at: number) => void
  frame: Share
  onFrame: (frame: Share) => void
}

/** One page, large, with a frame to pull into place. */
export function CropFrame({ sheets, sources, thumbs, at, onAt, frame, onFrame }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const paper = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const latest = useRef(frame)
  latest.current = frame
  const [failed, setFailed] = useState(false)
  const sheet = sheets[at]
  const source = sheet && sources.get(sheet.source)
  const file = source?.id
  const page = sheet?.page
  const turn = sheet?.turn ?? 0

  useEffect(() => {
    if (file === undefined || page === undefined) return undefined
    let gone = false
    void (async () => {
      try {
        const doc = await thumbs.open(file)
        const { width, height } = (await doc.getPage(page + 1)).getViewport({ scale: 1 })
        const sharp = Math.min(2, window.devicePixelRatio || 1)
        const { canvas: drawn } = await renderPageCanvas(doc, page + 1, ((800 * sharp) / Math.max(width, height)) * 72)
        const target = canvas.current
        if (gone || !target) return
        const lying = turn % 2 === 1
        target.width = lying ? drawn.height : drawn.width
        target.height = lying ? drawn.width : drawn.height
        const ctx = target.getContext('2d')
        ctx?.translate(target.width / 2, target.height / 2)
        ctx?.rotate((turn * Math.PI) / 2)
        ctx?.drawImage(drawn, -drawn.width / 2, -drawn.height / 2)
        drawn.width = 0
        setFailed(false)
      } catch {
        if (!gone) setFailed(true)
      }
    })()
    return () => {
      gone = true
    }
  }, [thumbs, file, page, turn])

  if (!sheet || !source) return null
  const { w, h } = shownSize(source, sheet)

  const grab = (event: ReactPointerEvent<HTMLElement>, handle: Handle) => {
    if (event.button !== 0 || !paper.current) return
    event.preventDefault()
    event.stopPropagation()
    const target = event.currentTarget
    target.setPointerCapture(event.pointerId)
    const box = paper.current.getBoundingClientRect()
    const start = latest.current
    const from = { x: event.clientX, y: event.clientY }
    const move = (next: PointerEvent) =>
      onFrame(pull(start, MOVES[handle], (next.clientX - from.x) / box.width, (next.clientY - from.y) / box.height))
    const end = () => {
      target.removeEventListener('pointermove', move)
      target.removeEventListener('pointerup', end)
      target.removeEventListener('pointercancel', end)
    }
    target.addEventListener('pointermove', move)
    target.addEventListener('pointerup', end)
    target.addEventListener('pointercancel', end)
  }

  const nudge = (event: KeyboardEvent, handle: Handle) => {
    const step = event.shiftKey ? 0.05 : 0.005
    const by = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key]
    if (!by) return
    event.preventDefault()
    onFrame(pull(latest.current, MOVES[handle], by[0], by[1]))
  }

  const sides: { side: Side; label: string; cut: number }[] = [
    { side: 'top', label: L('Top edge', 'ऊपर का किनारा'), cut: frame.y },
    { side: 'right', label: L('Right edge', 'दायाँ किनारा'), cut: 1 - frame.x - frame.w },
    { side: 'bottom', label: L('Bottom edge', 'नीचे का किनारा'), cut: 1 - frame.y - frame.h },
    { side: 'left', label: L('Left edge', 'बायाँ किनारा'), cut: frame.x },
  ]
  const isWhole = frame.w > 0.995 && frame.h > 0.995

  return (
    <div className="pgc">
      {sheets.length > 1 ? (
        <div className="pgc-nav">
          <button
            type="button"
            className="icon-btn"
            aria-label={L('Previous page', 'पिछला पेज')}
            disabled={at === 0}
            onClick={() => onAt(at - 1)}
          >
            <ChevronLeft size={18} aria-hidden="true" />
          </button>
          <span role="status">
            {L(`Page ${sheet.page + 1}`, `पेज ${sheet.page + 1}`)}
            {sources.size > 1 ? ` · ${source.file.name}` : ''}
          </span>
          <button
            type="button"
            className="icon-btn"
            aria-label={L('Next page', 'अगला पेज')}
            disabled={at >= sheets.length - 1}
            onClick={() => onAt(at + 1)}
          >
            <ChevronRight size={18} aria-hidden="true" />
          </button>
        </div>
      ) : null}
      <div className="pgc-stage">
        <div
          ref={paper}
          className="pgc-paper"
          style={{ aspectRatio: `${w} / ${h}`, width: `min(100%, calc(var(--pgc-high) * ${w / h}))` }}
        >
          <canvas
            ref={canvas}
            role="img"
            aria-label={L(`Page ${sheet.page + 1} as it is now`, `पेज ${sheet.page + 1}, जैसा अभी है`)}
          />
          <div
            className="pgc-frame"
            data-whole={isWhole || undefined}
            style={{
              left: `${frame.x * 100}%`,
              top: `${frame.y * 100}%`,
              width: `${frame.w * 100}%`,
              height: `${frame.h * 100}%`,
            }}
          >
            <button
              type="button"
              className="pgc-inside"
              aria-label={L('Frame. Arrow keys move it.', 'फ़्रेम। तीर वाली कुंजियों से खिसकता है।')}
              onPointerDown={(event) => grab(event, 'move')}
              onKeyDown={(event) => nudge(event, 'move')}
            />
            {sides.map(({ side, label, cut }) => (
              <span
                key={side}
                className={`pgc-side pgc-${side}`}
                role="slider"
                tabIndex={0}
                aria-label={label}
                aria-orientation={side === 'top' || side === 'bottom' ? 'vertical' : 'horizontal'}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(cut * 100)}
                aria-valuetext={L(`${Math.round(cut * 100)}% cut off`, `${Math.round(cut * 100)}% कटेगा`)}
                onPointerDown={(event) => grab(event, side)}
                onKeyDown={(event) => nudge(event, side)}
              />
            ))}
            {(['tl', 'tr', 'bl', 'br'] as const).map((corner) => (
              // The edges do the same for a keyboard.
              <span
                key={corner}
                className={`pgc-corner pgc-${corner}`}
                aria-hidden="true"
                onPointerDown={(event) => grab(event, corner)}
              />
            ))}
          </div>
        </div>
      </div>
      {failed ? (
        <ErrorText report={false}>
          {L(
            'This page cannot be shown, but it can still be cropped.',
            'यह पेज दिखाया नहीं जा सकता, पर काटा जा सकता है।',
          )}
        </ErrorText>
      ) : null}
    </div>
  )
}

const UNITS = { mm: 72 / 25.4, in: 72 } as const
export type Unit = keyof typeof UNITS

/** The same frame as margins to type, measured on the page on show. */
export function CropNumbers({
  size,
  frame,
  unit,
  onFrame,
}: {
  size: { w: number; h: number }
  frame: Share
  unit: Unit
  onFrame: (frame: Share) => void
}) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [typing, setTyping] = useState<{ side: Side; text: string } | null>(null)
  const per = UNITS[unit]
  const cuts: { side: Side; label: string; share: number; length: number }[] = [
    { side: 'top', label: L('Top', 'ऊपर'), share: frame.y, length: size.h },
    { side: 'right', label: L('Right', 'दाएँ'), share: 1 - frame.x - frame.w, length: size.w },
    { side: 'bottom', label: L('Bottom', 'नीचे'), share: 1 - frame.y - frame.h, length: size.h },
    { side: 'left', label: L('Left', 'बाएँ'), share: frame.x, length: size.w },
  ]
  const digits = unit === 'mm' ? 0 : 2
  return (
    <div className="pgs-crop">
      {cuts.map(({ side, label, share, length }) => {
        const now = Math.max(0, (share * length) / per)
        return (
          <label className="field" key={side}>
            <span>{label}</span>
            <input
              className="text-input"
              type="number"
              inputMode="decimal"
              min={0}
              step={unit === 'mm' ? 1 : 0.1}
              value={typing?.side === side ? typing.text : String(Number(now.toFixed(digits)))}
              onChange={(event) => {
                setTyping({ side, text: event.target.value })
                const wanted = Math.max(0, Number(event.target.value) || 0) * per
                const by = wanted / length - share
                onFrame(
                  pull(
                    frame,
                    [side],
                    side === 'left' ? by : side === 'right' ? -by : 0,
                    side === 'top' ? by : side === 'bottom' ? -by : 0,
                  ),
                )
              }}
              onBlur={() => setTyping(null)}
            />
          </label>
        )
      })}
    </div>
  )
}
