import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react'

/** A finger that moves sooner than this scrolls the screen instead. */
const HOLD_MS = 280
const STILL = 8
const MOUSE_STARTS = 5
const EDGE = 90

export type TileDrag = {
  id: string
  x: number
  y: number
  /** The card it would stand before. Null for the end, undefined when it would land nowhere. */
  before: string | null | undefined
}

/** Where a carried card would go among the cards of its own grid. */
function placeAt(grid: HTMLElement, id: string, x: number, y: number): string | null | undefined {
  const box = grid.getBoundingClientRect()
  if (y < box.top - EDGE || y > box.bottom + EDGE || x < box.left - EDGE || x > box.right + EDGE) return undefined
  const cards = [...grid.querySelectorAll<HTMLElement>('[data-sheet]')].filter((card) => card.dataset.sheet !== id)
  const next = cards.find((card) => {
    const at = card.getBoundingClientRect()
    // Rows above are done with; in its own row, the first card whose middle is further along.
    return y < at.top || (y <= at.bottom && x < at.left + at.width / 2)
  })
  return next?.dataset.sheet ?? null
}

/**
 * Carries a page to another place in a grid, with a mouse, a pen or a finger. A
 * finger rests on the page for a moment first, so that the screen still scrolls.
 */
export function useTileDrag(list: RefObject<HTMLElement | null>, onPlace: (id: string, before: string | null) => void) {
  const latest = useRef(onPlace)
  latest.current = onPlace
  const [drag, setDrag] = useState<TileDrag | null>(null)
  const stop = useRef<(() => void) | null>(null)
  useEffect(() => () => stop.current?.(), [])
  const carrying = useRef(false)
  // Has to be there before the finger comes down, or the browser starts to scroll without asking.
  useEffect(() => {
    const element = list.current
    const still = (event: TouchEvent) => {
      if (carrying.current && event.cancelable) event.preventDefault()
    }
    element?.addEventListener('touchmove', still, { passive: false })
    return () => element?.removeEventListener('touchmove', still)
  }, [list])

  const onPointerDown = useCallback((event: ReactPointerEvent<HTMLElement>, id: string) => {
    if (!event.isPrimary || event.button !== 0) return
    stop.current?.()
    const grid = event.currentTarget.closest<HTMLElement>('[data-sheet-grid]')
    if (!grid) return
    const pointer = event.pointerId
    const finger = event.pointerType === 'touch'
    const from = { x: event.clientX, y: event.clientY }
    let at = from
    let going: TileDrag | null = null
    let frame = 0
    let hold = 0

    const look = () => {
      going = { id, ...at, before: placeAt(grid, id, at.x, at.y) }
      setDrag(going)
    }
    const run = () => {
      const speed =
        at.y < EDGE ? (at.y - EDGE) / 5 : at.y > window.innerHeight - EDGE ? (at.y - window.innerHeight + EDGE) / 5 : 0
      if (speed) {
        const before = window.scrollY
        window.scrollBy({ top: speed, behavior: 'instant' })
        if (window.scrollY !== before) look()
      }
      frame = requestAnimationFrame(run)
    }
    const begin = () => {
      carrying.current = true
      if (finger) navigator.vibrate?.(12)
      document.documentElement.classList.add('is-dragging-card')
      look()
      frame = requestAnimationFrame(run)
    }
    const end = () => {
      carrying.current = false
      window.clearTimeout(hold)
      cancelAnimationFrame(frame)
      document.documentElement.classList.remove('is-dragging-card')
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', end)
      window.removeEventListener('contextmenu', noMenu)
      window.removeEventListener('keydown', key, true)
      stop.current = null
      going = null
      setDrag(null)
    }
    const move = (next: PointerEvent) => {
      if (next.pointerId !== pointer) return
      at = { x: next.clientX, y: next.clientY }
      if (going) return look()
      const far = Math.hypot(at.x - from.x, at.y - from.y)
      if (finger) {
        if (far > STILL) end()
      } else if (far > MOUSE_STARTS) begin()
    }
    const up = (next: PointerEvent) => {
      if (next.pointerId !== pointer) return
      const done = going
      end()
      if (!done) return
      // The click that follows would tick the page that was just put down.
      const swallow = (click: MouseEvent) => {
        click.preventDefault()
        click.stopPropagation()
      }
      window.addEventListener('click', swallow, { capture: true, once: true })
      window.setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0)
      if (done.before !== undefined) latest.current(id, done.before)
    }
    // Resting on something opens a menu on some phones.
    const noMenu = (next: Event) => {
      if (finger) next.preventDefault()
    }
    const key = (next: KeyboardEvent) => {
      if (next.key !== 'Escape' || !going) return
      next.preventDefault()
      next.stopPropagation()
      end()
    }
    if (finger) hold = window.setTimeout(begin, HOLD_MS)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', end)
    window.addEventListener('contextmenu', noMenu)
    window.addEventListener('keydown', key, true)
    stop.current = end
  }, [])

  return { drag, onPointerDown }
}
