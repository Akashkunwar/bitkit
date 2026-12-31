import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import {
  addWheel,
  appendTrail,
  EMPTY_WHEEL,
  POINTER_BUTTONS,
  type TrailPoint,
  type WheelTotals,
} from '../../lib/diagnose'
import { buttonChanges, EMPTY_LOG, pressDown, pressUp, type PressLog } from '../../lib/inputTest'
import { BUTTON_NAMES_HI, type Words } from './words'

type Point = TrailPoint & { id: number }

/** Clicks of one button before a clean result means anything. A worn switch may only fail now and then. */
const ENOUGH = 20

export function MouseCheck({ L }: { L: Words }) {
  const stageRef = useRef<HTMLDivElement>(null)
  const trailId = useRef(0)
  const frame = useRef(0)
  const pending = useRef<TrailPoint | null>(null)
  const mask = useRef(0)
  const [held, setHeld] = useState<number[]>([])
  const [logs, setLogs] = useState<Record<number, PressLog>>({})
  const [last, setLast] = useState<number | null>(null)
  const [pos, setPos] = useState<TrailPoint | null>(null)
  const [trail, setTrail] = useState<Point[]>([])
  const [wheel, setWheel] = useState<WheelTotals>(EMPTY_WHEEL)
  const [finger, setFinger] = useState(false)

  /**
   * Compares the buttons that are down now with those that were. A second
   * button pressed while one is held arrives as a move, not as a press.
   */
  const readButtons = (event: ReactPointerEvent) => {
    if (event.pointerType === 'touch') {
      if (event.type === 'pointerdown') setFinger(true)
      return
    }
    const now = event.type === 'pointercancel' ? 0 : event.buttons
    const { down, up } = buttonChanges(mask.current, now)
    mask.current = now
    if (!down.length && !up.length) return
    const at = event.timeStamp
    setHeld((current) => [...current.filter((button) => !up.includes(button)), ...down])
    setLogs((current) => {
      const next = { ...current }
      for (const button of up) next[button] = pressUp(next[button] ?? EMPTY_LOG, at)
      for (const button of down) next[button] = pressDown(next[button] ?? EMPTY_LOG, at)
      return next
    })
    if (down.length) setLast(down[down.length - 1])
  }

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    try {
      event.currentTarget.setPointerCapture(event.pointerId)
    } catch {
      // Some browsers only capture a pointer that came from a real device.
    }
    readButtons(event)
  }

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    readButtons(event)
    const rect = event.currentTarget.getBoundingClientRect()
    pending.current = { x: event.clientX - rect.left, y: event.clientY - rect.top }
    if (frame.current) return
    frame.current = requestAnimationFrame(() => {
      frame.current = 0
      const next = pending.current
      if (!next) return
      setPos(next)
      trailId.current += 1
      const id = trailId.current
      setTrail((current) => appendTrail(current, { ...next, id }))
    })
  }

  useEffect(() => () => cancelAnimationFrame(frame.current), [])

  useEffect(() => {
    const node = stageRef.current
    if (!node) return
    // React's wheel listener is passive, so it cannot keep the page from scrolling.
    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      setWheel((current) => addWheel(current, event.deltaX, event.deltaY))
    }
    // Stops the back button leaving the page, a middle click scrolling it, and text being selected.
    const stay = (event: Event) => event.preventDefault()
    const kinds = ['mousedown', 'mouseup', 'auxclick', 'contextmenu'] as const
    node.addEventListener('wheel', onWheel, { passive: false })
    for (const kind of kinds) node.addEventListener(kind, stay)
    return () => {
      node.removeEventListener('wheel', onWheel)
      for (const kind of kinds) node.removeEventListener(kind, stay)
    }
  }, [])

  const reset = () => {
    setHeld([])
    setLogs({})
    setLast(null)
    setPos(null)
    setTrail([])
    setWheel(EMPTY_WHEEL)
    setFinger(false)
    mask.current = 0
  }

  const name = (button: number, en: string) => L(en, BUTTON_NAMES_HI[button])
  const doubled = POINTER_BUTTONS.filter(({ button }) => (logs[button]?.doubles ?? 0) > 0)
  const most = Math.max(0, ...Object.values(logs).map((log) => log.presses))
  const gap = last === null ? null : logs[last]?.gap

  return (
    <section className="panel" aria-labelledby="diag-pointer-title">
      <div className="diag-head">
        <h2 id="diag-pointer-title">{L('Mouse', 'माउस')}</h2>
        <button type="button" className="btn" onClick={reset}>
          {L('Reset', 'रीसेट करें')}
        </button>
      </div>
      <p className="hint">
        {L(
          'Click each button inside the box, slowly, about 20 times. One click must count once. Then scroll and move around. Back and Forward only show when the browser lets the page see them.',
          'डिब्बे के अंदर हर बटन को धीरे-धीरे करीब 20 बार दबाएँ। एक क्लिक एक ही गिना जाना चाहिए। फिर स्क्रॉल करें और घुमाएँ। पीछे और आगे वाले बटन तभी दिखते हैं जब ब्राउज़र उन्हें पेज को दिखाए।',
        )}
      </p>
      <div className="diag-choices" role="group" aria-label={L('Buttons', 'बटन')}>
        {POINTER_BUTTONS.map(({ button, name: en }) => {
          const log = logs[button]
          return (
            <div
              key={button}
              className="diag-choice"
              data-held={held.includes(button) ? '' : undefined}
              data-seen={log ? '' : undefined}
              data-double={log?.doubles ? '' : undefined}
            >
              <strong>{name(button, en)}</strong>
              <span>
                {L(log?.presses === 1 ? '1 press' : `${log?.presses ?? 0} presses`, `${log?.presses ?? 0} बार`)}
              </span>
              {log?.doubles ? <span>{L(`${log.doubles} doubled`, `${log.doubles} दोहरे`)}</span> : null}
            </div>
          )
        })}
      </div>
      <div
        ref={stageRef}
        className="diag-stage"
        onPointerDown={onPointerDown}
        onPointerUp={readButtons}
        onPointerCancel={readButtons}
        onPointerMove={onPointerMove}
      >
        {trail.map((point, index) => (
          <span
            key={point.id}
            className="diag-dot"
            style={{ left: point.x, top: point.y, opacity: (index + 1) / trail.length }}
          />
        ))}
        {pos ? <span className="diag-cross" style={{ left: pos.x, top: pos.y }} /> : null}
        <p className="diag-stage-read">
          {pos ? `${Math.round(pos.x)}, ${Math.round(pos.y)}` : L('Click and move here', 'यहाँ क्लिक करें और घुमाएँ')}
        </p>
      </div>
      {finger ? (
        <p className="hint" role="status">
          {L(
            'That was a finger. Use the Touch tab to test the screen.',
            'यह उँगली थी। स्क्रीन जाँचने के लिए टच टैब खोलें।',
          )}
        </p>
      ) : null}
      <div role="status">
        {doubled.map(({ button, name: en }) => {
          const log = logs[button]
          return (
            <p key={button} className="diag-warn">
              <strong>
                {L(`${en} button: clicks are doubling.`, `${BUTTON_NAMES_HI[button]} बटन: क्लिक दोहरे हो रहे हैं।`)}
              </strong>{' '}
              {L(
                `${log.doubles} of ${log.presses} presses came back ${Math.round(log.worst ?? 0)} ms after letting go, faster than a finger can. The switch is probably worn.`,
                `${log.presses} में से ${log.doubles} बार बटन छूटने के ${Math.round(log.worst ?? 0)} ms बाद फिर दबा, जो उँगली से मुमकिन नहीं। शायद स्विच घिस गया है।`,
              )}
            </p>
          )
        })}
        {!doubled.length && most >= ENOUGH ? (
          <p className="status-ok">{L('No doubled clicks so far.', 'अब तक कोई दोहरा क्लिक नहीं।')}</p>
        ) : null}
      </div>
      <dl className="diag-facts">
        <div>
          <dt>{L('Since the click before', 'पिछले क्लिक से')}</dt>
          <dd>{gap == null ? L('None yet', 'अभी नहीं') : `${Math.round(gap)} ms`}</dd>
        </div>
        <div>
          <dt>{L('Scrolled up', 'ऊपर स्क्रॉल')}</dt>
          <dd>{wheel.up}</dd>
        </div>
        <div>
          <dt>{L('Scrolled down', 'नीचे स्क्रॉल')}</dt>
          <dd>{wheel.down}</dd>
        </div>
        <div>
          <dt>{L('Scrolled sideways', 'बगल में स्क्रॉल')}</dt>
          <dd>{wheel.left + wheel.right}</dd>
        </div>
      </dl>
    </section>
  )
}
