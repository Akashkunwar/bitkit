import { useRef, type KeyboardEvent, type PointerEvent } from 'react'
import { choiceSpots, fitField, LABEL_GAP, LABEL_SIZE, type MadeField } from '../../lib/formMake'

type Props = {
  field: MadeField
  size: { width: number; height: number }
  /** What it is, for a box without a label. */
  kind: string
  /** Said by screen readers after the name of the box. */
  hint: string
  selected: boolean
  onSelect: () => void
  onChange: (field: MadeField) => void
  onRemove: () => void
}

/** Points moved by one press of an arrow key. */
const STEP = 4

/** A field to drag into place. The corner changes its size, and so do the arrow keys with Shift. */
export function MadeBox({ field, size, kind, hint, selected, onSelect, onChange, onRemove }: Props) {
  const drag = useRef<{ x: number; y: number; from: MadeField; resize: boolean } | null>(null)

  const begin = (event: PointerEvent<HTMLElement>, resize: boolean) => {
    if (!event.isPrimary || event.button !== 0) return
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { x: event.clientX, y: event.clientY, from: field, resize }
    onSelect()
  }
  const move = (event: PointerEvent<HTMLElement>) => {
    const start = drag.current
    const page = event.currentTarget.closest('.frm-page')?.getBoundingClientRect()
    if (!start || !page) return
    event.stopPropagation()
    const dx = (event.clientX - start.x) / page.width
    const dy = (event.clientY - start.y) / page.height
    const { from } = start
    onChange(fitField(start.resize ? grown(from, dx, dy) : { ...from, x: from.x + dx, y: from.y + dy }, size))
  }
  const end = () => {
    drag.current = null
  }

  /** Stops at the edge of the page instead of pushing the field back. */
  const grown = (from: MadeField, dx: number, dy: number): MadeField => ({
    ...from,
    w: Math.min(from.w + dx, 1 - from.x),
    h: Math.min(from.h + (from.kind === 'tick' ? (dx * size.width) / size.height : dy), 1 - from.y),
  })

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault()
      onRemove()
      return
    }
    const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key]
    if (!way) return
    event.preventDefault()
    const dx = (way[0] * STEP) / size.width
    const dy = (way[1] * STEP) / size.height
    onChange(fitField(event.shiftKey ? grown(field, dx, dy) : { ...field, x: field.x + dx, y: field.y + dy }, size))
  }

  const cqw = (points: number) => `${(points / size.width) * 100}cqw`
  const percent = (value: number) => `${value * 100}%`
  const name = field.label.trim() || kind
  const outside = field.print && field.kind !== 'words'
  return (
    <div
      id={`made-${field.id}`}
      className="frm-made"
      data-kind={field.kind}
      data-on={selected}
      style={{ left: percent(field.x), top: percent(field.y), width: percent(field.w), height: percent(field.h) }}
    >
      {outside ? (
        <span
          className="frm-made-label"
          aria-hidden="true"
          style={
            field.kind === 'tick'
              ? { left: `calc(100% + ${cqw(6)})`, top: '50%', transform: 'translateY(-50%)', fontSize: cqw(LABEL_SIZE) }
              : { left: 0, bottom: `calc(100% + ${cqw(LABEL_GAP * 0.4)})`, fontSize: cqw(LABEL_SIZE) }
          }
        >
          {field.label}
        </span>
      ) : null}
      <button
        type="button"
        className="frm-grab"
        aria-label={`${name}, ${kind}. ${hint}`}
        aria-pressed={selected}
        style={{ fontSize: cqw(field.kind === 'words' ? (field.size ?? 12) : 9) }}
        onPointerDown={(event) => begin(event, false)}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
        onFocus={onSelect}
        onKeyDown={onKeyDown}
      >
        {field.kind === 'tick' || field.kind === 'choice' || outside ? null : <span>{field.label || kind}</span>}
      </button>
      {field.kind === 'choice'
        ? choiceSpots(field, size).map((spot) => (
            <span
              key={spot.option}
              className="frm-circle"
              aria-hidden="true"
              style={{
                left: percent((spot.x - field.x) / field.w),
                top: percent((spot.y - field.y) / field.h),
                width: percent(spot.w / field.w),
                height: percent(spot.h / field.h),
                fontSize: cqw(LABEL_SIZE),
              }}
            >
              {field.print ? <span>{spot.option}</span> : null}
            </span>
          ))
        : null}
      {selected ? (
        <span
          className="frm-corner"
          aria-hidden="true"
          onPointerDown={(event) => begin(event, true)}
          onPointerMove={move}
          onPointerUp={end}
          onPointerCancel={end}
        />
      ) : null}
    </div>
  )
}
