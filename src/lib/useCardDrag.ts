import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointer } from 'react'

export type Drop = {
  /** The list it is over, from `data-drop-list`. */
  list: string
  /** The item it would stand before, or null for the end of the list. */
  before: string | null
}

export type Drag = { id: string; x: number; y: number; width: number; over: Drop | null }

type Held = {
  id: string
  pointer: number
  x: number
  y: number
  dx: number
  dy: number
  width: number
  board: HTMLElement | null
}

/** Closer than this and it is a tap with an unsteady hand. */
const THRESHOLD = 6
/** Close to an edge of the screen or of a board, the page moves along. */
const EDGE = 64
const SPEED = 14
/** Slower sideways: a column on a phone is as wide as the screen, and the next one is easy to miss. */
const SIDE_SPEED = 8

/** Pressing one of these is not the start of a drag, unless it says that it may be. */
const INSIDE = 'button:not([data-drag-ok]), a, input, textarea, select'

/** Where a held item would land. The item itself does not count as a neighbour. */
function dropAt(id: string, x: number, y: number): Drop | null {
  const under = document.elementFromPoint(x, y)
  // The empty room below a short column belongs to that column.
  const list =
    under?.closest<HTMLElement>('[data-drop-list]') ??
    [...(under?.closest('[data-drop-scroll]')?.querySelectorAll<HTMLElement>('[data-drop-list]') ?? [])].find(
      (item) => {
        const box = item.getBoundingClientRect()
        return x >= box.left && x <= box.right && y > box.top
      },
    )
  if (!list) return null
  const next = [...list.querySelectorAll<HTMLElement>('[data-drop-item]')].find((item) => {
    if (item.dataset.dropItem === id) return false
    const box = item.getBoundingClientRect()
    return y < box.top + box.height / 2
  })
  return { list: list.dataset.dropList!, before: next?.dataset.dropItem ?? null }
}

/**
 * Dragging an item to another place, in the same list or in another one, with a
 * mouse, a pen or a finger.
 *
 * Mark each list with `data-drop-list` and each item with `data-drop-item`, and
 * a box that scrolls sideways with `data-drop-scroll`. Put `grip(id)` on a
 * handle with `touch-action: none`; `card(id)` lets a mouse take the whole item.
 * Dragging is never the only way: give each item a menu or buttons that move it.
 */
export function useCardDrag(onDrop: (id: string, drop: Drop) => void) {
  const [drag, setDrag] = useState<Drag | null>(null)
  const held = useRef<Held | null>(null)
  const dragging = useRef(false)
  const drop = useRef(onDrop)
  drop.current = onDrop
  const [listening, setListening] = useState(false)

  useEffect(() => {
    if (!listening) return undefined
    let frame = 0
    let at = { x: held.current?.x ?? 0, y: held.current?.y ?? 0 }

    const show = () => {
      const item = held.current
      if (!item) return
      setDrag({
        id: item.id,
        x: at.x - item.dx,
        y: at.y - item.dy,
        width: item.width,
        over: dropAt(item.id, at.x, at.y),
      })
    }
    const scroll = () => {
      frame = requestAnimationFrame(scroll)
      if (!dragging.current) return
      const down = at.y < EDGE ? -SPEED : at.y > window.innerHeight - EDGE ? SPEED : 0
      if (down) window.scrollBy({ top: down, behavior: 'instant' })
      // Its own board, also when the finger has gone over the edge of it.
      const board = held.current?.board
      const box = board?.getBoundingClientRect()
      const side = !box
        ? 0
        : at.x < Math.max(0, box.left) + EDGE
          ? -SIDE_SPEED
          : at.x > Math.min(window.innerWidth, box.right) - EDGE
            ? SIDE_SPEED
            : 0
      if (side) board!.scrollLeft += side
      if (down || side) show()
    }
    const end = () => {
      held.current = null
      dragging.current = false
      setDrag(null)
      setListening(false)
    }
    const move = (event: PointerEvent) => {
      const item = held.current
      if (!item || event.pointerId !== item.pointer) return
      at = { x: event.clientX, y: event.clientY }
      if (!dragging.current && Math.hypot(at.x - item.x, at.y - item.y) < THRESHOLD) return
      dragging.current = true
      show()
    }
    const up = (event: PointerEvent) => {
      const item = held.current
      if (!item || event.pointerId !== item.pointer) return
      if (dragging.current) {
        // The click that follows would open the card that was just put down.
        const swallow = (click: MouseEvent) => {
          click.preventDefault()
          click.stopPropagation()
        }
        window.addEventListener('click', swallow, { capture: true, once: true })
        window.setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0)
        const target = dropAt(item.id, event.clientX, event.clientY)
        if (target) drop.current(item.id, target)
      }
      end()
    }
    const key = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !dragging.current) return
      event.stopPropagation()
      end()
    }
    frame = requestAnimationFrame(scroll)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', end)
    window.addEventListener('blur', end)
    window.addEventListener('keydown', key, true)
    document.documentElement.classList.add('is-dragging-card')
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', end)
      window.removeEventListener('blur', end)
      window.removeEventListener('keydown', key, true)
      document.documentElement.classList.remove('is-dragging-card')
    }
  }, [listening])

  const take = useCallback((id: string, event: ReactPointer<HTMLElement>) => {
    if (event.button !== 0 || held.current) return
    const box = event.currentTarget.closest('[data-drop-item]')?.getBoundingClientRect()
    if (!box) return
    const { clientX: x, clientY: y, pointerId: pointer } = event
    const board = event.currentTarget.closest<HTMLElement>('[data-drop-scroll]')
    held.current = { id, pointer, x, y, dx: x - box.left, dy: y - box.top, width: box.width, board }
    setListening(true)
  }, [])

  const grip = useCallback(
    (id: string) => ({ onPointerDown: (event: ReactPointer<HTMLElement>) => take(id, event) }),
    [take],
  )
  const card = useCallback(
    (id: string) => ({
      onPointerDown: (event: ReactPointer<HTMLElement>) => {
        const pressed = (event.target as Element).closest(INSIDE)
        if (event.pointerType === 'mouse' && !pressed) take(id, event)
      },
    }),
    [take],
  )
  return { drag, grip, card }
}
