import { useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react'
import type { Annotation, Point } from '../../lib/pdfEdit'
import { endsOf, limitMove, moveEnd, moveMark, resizeMark, straighten, type Box, type Corner } from '../../lib/pdfMarks'
import type { Say } from './types'

type Props = {
  ann: Annotation
  /** The mark's area in points, as measured on screen. */
  box: Box
  page: { w: number; h: number }
  L: Say
  toPoint: (event: { clientX: number; clientY: number }) => Point
  /** While it is dragged. */
  onLive: (ann: Annotation | null) => void
  onChange: (ann: Annotation, tag?: string) => void
  /** A press that did not move: the mark under the pointer may be another one. */
  onTap: (event: { clientX: number; clientY: number }) => void
}

type Grip = 'move' | Corner | 0 | 1
const CORNERS: Corner[] = ['nw', 'ne', 'sw', 'se']
const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
}

/** The frame around the chosen mark: drag it to move the mark, or a handle to change its size. */
export function Selection({ ann, box, page, L, toPoint, onLive, onChange, onTap }: Props) {
  /** `ann` and `box` are how the mark was when it was picked up. */
  const drag = useRef<{
    grip: Grip
    ann: Annotation
    box: Box
    from: Point
    client: Point
    next: Annotation | null
  } | null>(null)
  const [active, setActive] = useState(false)
  const ends = endsOf(ann)

  const changed = (held: { grip: Grip; ann: Annotation; box: Box; from: Point }, to: Point, straight: boolean) => {
    const { grip, ann, box, from } = held
    const ends = endsOf(ann)
    if (grip === 'move') {
      const { x, y } = limitMove(box, to.x - from.x, to.y - from.y, page)
      return moveMark(ann, x, y)
    }
    if (typeof grip === 'number') return moveEnd(ann, grip, straight && ends ? straighten(ends[grip ? 0 : 1], to) : to)
    // The handle is held somewhere near the corner, not exactly on it.
    const corner = { x: grip.endsWith('w') ? box.x : box.x + box.w, y: grip.startsWith('n') ? box.y : box.y + box.h }
    return resizeMark(ann, box, grip, { x: corner.x + to.x - from.x, y: corner.y + to.y - from.y })
  }

  const down = (grip: Grip) => (event: ReactPointerEvent<HTMLElement>) => {
    if (!event.isPrimary || event.button !== 0) return
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { grip, ann, box, from: toPoint(event), client: { x: event.clientX, y: event.clientY }, next: null }
  }
  const move = (event: ReactPointerEvent<HTMLElement>) => {
    const held = drag.current
    if (!held) return
    if (!held.next && Math.hypot(event.clientX - held.client.x, event.clientY - held.client.y) < 4) return
    held.next = changed(held, toPoint(event), event.shiftKey)
    setActive(true)
    onLive(held.next)
  }
  const up = (event: ReactPointerEvent<HTMLElement>) => {
    const held = drag.current
    drag.current = null
    setActive(false)
    onLive(null)
    if (held?.next) onChange(held.next)
    else if (held?.grip === 'move') onTap(event)
  }
  const cancel = () => {
    drag.current = null
    setActive(false)
    onLive(null)
  }
  const keys = (grip: Grip) => (event: KeyboardEvent) => {
    const way = ARROWS[event.key]
    if (!way || event.ctrlKey || event.metaKey || event.altKey) return
    event.preventDefault()
    event.stopPropagation()
    const step = event.shiftKey ? 10 : 1
    onChange(
      changed({ grip, ann, box, from: { x: 0, y: 0 } }, { x: way[0] * step, y: way[1] * step }, false),
      `${grip}-${ann.id}`,
    )
  }
  const endKeys = (end: 0 | 1) => (event: KeyboardEvent) => {
    const way = ARROWS[event.key]
    if (!way || !ends) return
    event.preventDefault()
    event.stopPropagation()
    const step = event.shiftKey ? 10 : 1
    onChange(
      moveEnd(ann, end, { x: ends[end].x + way[0] * step, y: ends[end].y + way[1] * step }),
      `end${end}-${ann.id}`,
    )
  }

  const percent = (value: number, whole: number) => `${(value / whole) * 100}%`
  const events = { onPointerMove: move, onPointerUp: up, onPointerCancel: cancel }
  return (
    <>
      <div
        className="pdf-frame"
        data-active={active || undefined}
        data-bare={ends ? true : undefined}
        role="group"
        tabIndex={0}
        aria-label={L(
          'Chosen mark. Arrow keys move it, Delete removes it.',
          'चुना हुआ निशान। तीर वाली कुंजियों से खिसकाएँ, Delete से हटाएँ।',
        )}
        style={{
          left: percent(box.x, page.w),
          top: percent(box.y, page.h),
          width: percent(box.w, page.w),
          height: percent(box.h, page.h),
        }}
        onPointerDown={down('move')}
        onKeyDown={keys('move')}
        {...events}
      />
      {ends
        ? ([0, 1] as const).map((end) => (
            <button
              key={end}
              type="button"
              className="pdf-handle"
              data-round="true"
              aria-label={end ? L('Move the end', 'आख़िरी सिरा खिसकाएँ') : L('Move the start', 'शुरू का सिरा खिसकाएँ')}
              style={{ left: percent(ends[end].x, page.w), top: percent(ends[end].y, page.h) }}
              onPointerDown={down(end)}
              onKeyDown={endKeys(end)}
              {...events}
            />
          ))
        : (ann.kind === 'note' ? [] : CORNERS).map((corner) => (
            <button
              key={corner}
              type="button"
              className="pdf-handle"
              data-corner={corner}
              // One corner is enough for the keyboard.
              tabIndex={corner === 'se' ? 0 : -1}
              aria-label={L('Change the size', 'आकार बदलें')}
              style={{
                left: percent(corner.endsWith('w') ? box.x : box.x + box.w, page.w),
                top: percent(corner.startsWith('n') ? box.y : box.y + box.h, page.h),
              }}
              onPointerDown={down(corner)}
              onKeyDown={keys(corner)}
              {...events}
            />
          ))}
    </>
  )
}
