import { memo, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { detectOs } from '../../lib/diagnose'
import { cellAt, missedCells, missedRegions, touchGrid, type Grid, type Region } from '../../lib/inputTest'
import { canFillDisplay, fillDisplay } from './display'
import { Overlay } from './Overlay'
import type { Words } from './words'

type Result = { grid: Grid; hit: Set<number>; fingers: number }

const REGION_NAMES: Record<Region, [string, string]> = {
  'top-left': ['top left', 'ऊपर बाएँ'],
  top: ['top', 'ऊपर'],
  'top-right': ['top right', 'ऊपर दाएँ'],
  left: ['left side', 'बाईं तरफ़'],
  middle: ['middle', 'बीच में'],
  right: ['right side', 'दाईं तरफ़'],
  'bottom-left': ['bottom left', 'नीचे बाएँ'],
  bottom: ['bottom', 'नीचे'],
  'bottom-right': ['bottom right', 'नीचे दाएँ'],
}

/** An iPad leaves full screen on a downward swipe, which is half of this test. */
const isIpad = () => detectOs(navigator.platform) === 'mac' && navigator.maxTouchPoints > 1

/** Drawn once. Squares are lit straight on the page, because a finger can cross many in one frame. */
const Cells = memo(function Cells({ grid, start }: { grid: Grid; start: ReadonlySet<number> }) {
  return (
    <div
      className="diag-touch-grid"
      style={{ gridTemplateColumns: `repeat(${grid.cols}, 1fr)`, gridTemplateRows: `repeat(${grid.rows}, 1fr)` }}
      aria-hidden="true"
    >
      {Array.from({ length: grid.cols * grid.rows }, (_, cell) => (
        <span key={cell} data-hit={start.has(cell) ? '' : undefined} />
      ))}
    </div>
  )
})

function TouchField({ from, onDone, L }: { from: Result | null; onDone: (result: Result) => void; L: Words }) {
  const ref = useRef<HTMLDivElement>(null)
  const [field, setField] = useState<{ grid: Grid; start: ReadonlySet<number> } | null>(null)
  const hit = useRef(new Set<number>())
  const fingers = useRef(new Set<number>())
  const most = useRef(from?.fingers ?? 0)
  const [count, setCount] = useState(0)
  const [touching, setTouching] = useState(false)
  const total = field ? field.grid.cols * field.grid.rows : 0

  useEffect(() => {
    const node = ref.current
    if (!node) return
    let current: Grid | null = null
    const measure = () => {
      const next = touchGrid(node.clientWidth, node.clientHeight)
      if (current && current.cols === next.cols && current.rows === next.rows) return
      const kept = !current && from && from.grid.cols === next.cols && from.grid.rows === next.rows ? from.hit : []
      current = next
      hit.current = new Set(kept)
      setCount(hit.current.size)
      setField({ grid: next, start: new Set(kept) })
    }
    measure()
    const watcher = new ResizeObserver(measure)
    watcher.observe(node)
    return () => watcher.disconnect()
  }, [from])

  const finish = () => {
    if (field) onDone({ grid: field.grid, hit: hit.current, fingers: most.current })
  }

  const finishRef = useRef(finish)
  useEffect(() => {
    finishRef.current = finish
  })
  useEffect(() => {
    // Leaving full screen changes the grid, so the result is taken before the squares move.
    const onChange = () => {
      if (!document.fullscreenElement) finishRef.current()
    }
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [])

  const paint = (event: ReactPointerEvent<HTMLDivElement>) => {
    const node = ref.current
    if (!node || !field || (event.pointerType === 'mouse' && event.buttons === 0)) return
    const box = node.getBoundingClientRect()
    const cells = node.querySelector('.diag-touch-grid')?.children
    const all = event.nativeEvent.getCoalescedEvents?.() ?? []
    const before = hit.current.size
    // Only squares the screen reported are lit. Joining the points with a line would hide a dead strip.
    for (const point of all.length ? all : [event.nativeEvent]) {
      const cell = cellAt(field.grid, box.width, box.height, point.clientX - box.left, point.clientY - box.top)
      if (cell === null || hit.current.has(cell)) continue
      hit.current.add(cell)
      cells?.[cell]?.setAttribute('data-hit', '')
    }
    if (hit.current.size === before) return
    setCount(hit.current.size)
  }

  const lift = (event: ReactPointerEvent<HTMLDivElement>) => {
    fingers.current.delete(event.pointerId)
    if (fingers.current.size) return
    setTouching(false)
    // Closing while a finger is down, or before the browser is done with it, would press whatever is underneath.
    if (total && hit.current.size === total) window.setTimeout(() => finishRef.current(), 0)
  }

  return (
    <Overlay label={L('Touch test', 'टच जाँच')} className="diag-touch" onClose={finish} nodeRef={ref}>
      <div
        className="diag-touch-field"
        onPointerDown={(event) => {
          fingers.current.add(event.pointerId)
          if (event.pointerType === 'touch') most.current = Math.max(most.current, fingers.current.size)
          setTouching(true)
          paint(event)
        }}
        onPointerMove={paint}
        onPointerUp={lift}
        onPointerCancel={lift}
        onTouchEnd={(event) => {
          // No click follows a drawn stroke. The Done button still needs its own.
          if (event.cancelable && !(event.target as Element).closest('button')) event.preventDefault()
        }}
        onContextMenu={(event) => event.preventDefault()}
      >
        {field ? <Cells key={`${field.grid.cols}x${field.grid.rows}`} grid={field.grid} start={field.start} /> : null}
        <div className="diag-touch-card" data-touching={touching ? '' : undefined}>
          <p>
            <strong>
              {count} / {total}
            </strong>
          </p>
          <p>
            {L(
              'Draw over the whole screen until every square is filled, under this box too.',
              'पूरी स्क्रीन पर उँगली फेरें, जब तक हर खाना न भर जाए, इस डिब्बे के नीचे भी।',
            )}
          </p>
          <button type="button" className="btn btn-primary" onClick={finish}>
            {L('Done', 'हो गया')}
          </button>
        </div>
      </div>
    </Overlay>
  )
}

export function TouchCheck({ L }: { L: Words }) {
  const [open, setOpen] = useState(false)
  const [from, setFrom] = useState<Result | null>(null)
  const [result, setResult] = useState<Result | null>(null)
  const points = navigator.maxTouchPoints || 0
  const fills = canFillDisplay() && !isIpad()

  const start = (again: Result | null) => {
    setFrom(again)
    setOpen(true)
    if (fills) void fillDisplay()
  }

  const missed = useMemo(() => (result ? missedCells(result.grid, result.hit) : []), [result])
  const lost = useMemo(() => new Set(missed), [missed])
  const total = result ? result.grid.cols * result.grid.rows : 0
  const places = result ? missedRegions(result.grid, missed).slice(0, 3) : []
  const where = (index: 0 | 1) => places.map((place) => REGION_NAMES[place][index]).join(', ')

  return (
    <section className="panel" aria-labelledby="diag-touch-title">
      <h2 id="diag-touch-title">{L('Touchscreen', 'टचस्क्रीन')}</h2>
      <p className="hint">
        {L(
          'The screen fills with small squares. Draw over all of them with a finger. A square that will not fill is a spot the screen cannot feel.',
          'स्क्रीन छोटे खानों से भर जाएगी। सब पर उँगली फेरें। जो खाना न भरे, वहाँ स्क्रीन को स्पर्श महसूस नहीं होता।',
        )}
      </p>
      {points === 0 && !result?.fingers ? (
        <p className="hint">
          {L(
            'This device does not report a touchscreen. A pen, or a mouse with the button held, works here too.',
            'यह डिवाइस टचस्क्रीन नहीं बता रहा। यहाँ पेन, या बटन दबाकर माउस भी चलेगा।',
          )}
        </p>
      ) : !fills ? (
        <p className="hint">
          {L(
            'This browser keeps its own bars on screen, so the strip under them is not tested. Open BitKit from your home screen to test more.',
            'यह ब्राउज़र अपनी पट्टियाँ स्क्रीन पर रखता है, इसलिए उनके नीचे की जगह की जाँच नहीं होती। ज़्यादा जगह जाँचने के लिए BitKit को होम स्क्रीन से खोलें।',
          )}
        </p>
      ) : null}
      <div className="row">
        <button type="button" className="btn btn-primary" onClick={() => start(null)}>
          {result ? L('Start again', 'फिर से शुरू करें') : L('Start the touch test', 'टच जाँच शुरू करें')}
        </button>
        {result && missed.length ? (
          <button type="button" className="btn" onClick={() => start(result)}>
            {L('Go over the missed squares', 'छूटे खाने फिर जाँचें')}
          </button>
        ) : null}
      </div>
      {result ? (
        <div className="diag-touch-result">
          <div
            className="diag-touch-map"
            style={{ gridTemplateColumns: `repeat(${result.grid.cols}, 1fr)` }}
            role="img"
            aria-label={L(
              `Map of the screen, ${missed.length} of ${total} squares missed`,
              `स्क्रीन का नक्शा, ${total} में से ${missed.length} खाने छूटे`,
            )}
          >
            {Array.from({ length: total }, (_, cell) => (
              <span key={cell} data-missed={lost.has(cell) ? '' : undefined} />
            ))}
          </div>
          <div role="status">
            <p className={missed.length ? 'status-bad' : 'status-ok'}>
              {missed.length === 0
                ? L(`All ${total} squares felt your finger.`, `सभी ${total} खानों ने स्पर्श पहचाना।`)
                : result.hit.size === 0
                  ? L('No touch was felt.', 'कोई स्पर्श महसूस नहीं हुआ।')
                  : L(
                      `${missed.length === 1 ? '1 square' : `${missed.length} squares`} of ${total} did not respond. Mostly here: ${where(0)}.`,
                      `${total} में से ${missed.length} खानों ने जवाब नहीं दिया। ज़्यादातर यहाँ: ${where(1)}।`,
                    )}
            </p>
            {missed.length && result.hit.size ? (
              <p className="hint">
                {L(
                  'Go over them again before you decide. A quick swipe can skip a square, and a thick case can block the edges. The same squares missing every time is a fault.',
                  'फ़ैसला करने से पहले उन्हें फिर जाँचें। तेज़ उँगली से खाना छूट सकता है, और मोटा कवर किनारे रोक सकता है। हर बार वही खाने छूटें तो ख़राबी है।',
                )}
              </p>
            ) : null}
            {result.fingers ? (
              <p>
                {L('Most fingers felt at once', 'एक साथ सबसे ज़्यादा उँगलियाँ')}: <strong>{result.fingers}</strong>
                {points >= result.fingers
                  ? L(` of the ${points} this screen reports`, ` (स्क्रीन ${points} बताती है)`)
                  : ''}
              </p>
            ) : null}
          </div>
        </div>
      ) : null}
      {open ? (
        <TouchField
          from={from}
          L={L}
          onDone={(next) => {
            setOpen(false)
            setResult(next)
          }}
        />
      ) : null}
    </section>
  )
}
