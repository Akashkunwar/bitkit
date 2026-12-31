import { useRef, type KeyboardEvent, type PointerEvent } from 'react'
import { fitPlace, type PageSize, type Place } from '../../lib/signPlaces'
import { boxStyle } from './boxes'

type Props = {
  place: Place
  size: PageSize
  label: string
  /** Said by screen readers after the name of the box. */
  hint: string
  selected: boolean
  onSelect: () => void
  onChange: (place: Place) => void
  onRemove: () => void
}

/** Points moved by one press of an arrow key. */
const STEP = 4

/** A box to drag into place. The corner changes its size, and so do the arrow keys with Shift. */
export function PlaceBox({ place, size, label, hint, selected, onSelect, onChange, onRemove }: Props) {
  const drag = useRef<{ x: number; y: number; from: Place; resize: boolean } | null>(null)

  const begin = (event: PointerEvent<HTMLElement>, resize: boolean) => {
    if (!event.isPrimary || event.button !== 0) return
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { x: event.clientX, y: event.clientY, from: place, resize }
    onSelect()
  }
  const move = (event: PointerEvent<HTMLElement>) => {
    const start = drag.current
    const page = event.currentTarget.closest('.sr-page')?.getBoundingClientRect()
    if (!start || !page) return
    event.stopPropagation()
    const dx = (event.clientX - start.x) / page.width
    const dy = (event.clientY - start.y) / page.height
    const { from } = start
    onChange(
      fitPlace(
        start.resize
          ? { ...from, w: Math.min(from.w + dx, 1 - from.x), h: Math.min(from.h + dy, 1 - from.y) }
          : { ...from, x: from.x + dx, y: from.y + dy },
        size,
      ),
    )
  }
  const end = () => {
    drag.current = null
  }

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
    const next = event.shiftKey
      ? { ...place, w: Math.min(place.w + dx, 1 - place.x), h: Math.min(place.h + dy, 1 - place.y) }
      : { ...place, x: place.x + dx, y: place.y + dy }
    onChange(fitPlace(next, size))
  }

  return (
    <div id={`box-${place.id}`} className="sr-box" data-on={selected} style={boxStyle(place)}>
      <button
        type="button"
        className="sr-grab"
        aria-label={`${label}. ${hint}`}
        aria-pressed={selected}
        onPointerDown={(event) => begin(event, false)}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
        onFocus={onSelect}
        onKeyDown={onKeyDown}
      >
        <span>{label}</span>
      </button>
      {selected ? (
        <span
          className="sr-corner"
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
