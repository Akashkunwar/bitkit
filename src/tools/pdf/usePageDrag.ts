import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react'

/** A finger that moves sooner than this scrolls the strip instead. */
const HOLD_MS = 280
const STILL = 8
const MOUSE_STARTS = 5
/** How far beside the strip still counts as on it, in pixels. */
const REACH = 90
const EDGE = 48
/** Room left for the bars at the top and the foot of the screen. */
const BARS = 80

export type PageDrag = {
  id: string
  /** Where the pointer is. */
  x: number
  y: number
  /** The page would go before the one now at this place. Null when it is dropped nowhere. */
  index: number | null
  onBin: boolean
  picture: HTMLCanvasElement | null
}

type Options = {
  list: RefObject<HTMLElement | null>
  bin: RefObject<HTMLElement | null>
  /** False while the only page is left. */
  canRemove: boolean
  onStart: (id: string) => void
  onPlace: (id: string, index: number) => void
  onRemove: (id: string) => void
}

export const stripAxis = (list: HTMLElement): 'x' | 'y' =>
  getComputedStyle(list).flexDirection.startsWith('row') ? 'x' : 'y'

/**
 * Picks a page out of the strip and puts it down somewhere else, with a mouse,
 * a pen or a finger. A finger has to rest on the page for a moment, so that
 * the strip can still be scrolled. The browser's own drag and drop does not
 * work by touch.
 */
export function usePageDrag(options: Options) {
  const latest = useRef(options)
  latest.current = options
  const [drag, setDrag] = useState<PageDrag | null>(null)
  const stop = useRef<(() => void) | null>(null)
  useEffect(() => () => stop.current?.(), [])

  const onPointerDown = useCallback((event: ReactPointerEvent<HTMLElement>, id: string) => {
    if (!event.isPrimary || event.button !== 0) return
    stop.current?.()
    const thumb = event.currentTarget
    const pointer = event.pointerId
    const finger = event.pointerType === 'touch'
    const from = { x: event.clientX, y: event.clientY }
    let at = from
    let going: PageDrag | null = null
    let frame = 0
    let hold = 0

    const look = () => {
      const { list, bin, canRemove } = latest.current
      if (!going || !list.current) return
      const box = list.current.getBoundingClientRect()
      const axis = stripAxis(list.current)
      const under = bin.current?.getBoundingClientRect()
      const onBin =
        canRemove &&
        !!under &&
        at.x >= under.left - 6 &&
        at.x <= under.right + 6 &&
        at.y >= under.top - 6 &&
        at.y <= under.bottom + 6
      const beside =
        axis === 'x'
          ? at.y < box.top - REACH || at.y > box.bottom + REACH
          : at.x < box.left - REACH || at.x > box.right + REACH
      let index: number | null = null
      if (!onBin && !beside) {
        const thumbs = [...list.current.querySelectorAll('.pdf-thumb')]
        index = thumbs.filter((node) => {
          const r = node.getBoundingClientRect()
          return axis === 'x' ? at.x > r.left + r.width / 2 : at.y > r.top + r.height / 2
        }).length
      }
      going = { ...going, ...at, index, onBin }
      setDrag(going)
    }
    /** Near an edge the strip runs on, and so does the whole screen, as long as there is more of the strip or the bin to see. */
    const run = () => {
      const list = latest.current.list.current
      if (!going || !list) return
      const box = list.getBoundingClientRect()
      const speed = (value: number, low: number, high: number) =>
        value < low + EDGE
          ? -Math.min(14, (low + EDGE - value) / 4)
          : value > high - EDGE
            ? Math.min(14, (value - high + EDGE) / 4)
            : 0
      const moved = [list.scrollLeft, list.scrollTop, window.scrollY]
      if (stripAxis(list) === 'x') list.scrollLeft += speed(at.x, box.left, box.right)
      else if (at.y < box.bottom + EDGE) list.scrollTop += speed(at.y, box.top, box.bottom)
      const foot = latest.current.bin.current?.getBoundingClientRect().bottom ?? box.bottom
      const [above, below] = [Math.min(0, box.top - BARS), Math.max(0, foot + BARS - window.innerHeight)]
      window.scrollBy(0, Math.min(below, Math.max(above, speed(at.y, 0, window.innerHeight) / 2)))
      if (moved[0] !== list.scrollLeft || moved[1] !== list.scrollTop || moved[2] !== window.scrollY) look()
      frame = requestAnimationFrame(run)
    }
    const begin = () => {
      going = { id, ...at, index: null, onBin: false, picture: thumb.querySelector('canvas') }
      if (finger) navigator.vibrate?.(12)
      latest.current.onStart(id)
      look()
      frame = requestAnimationFrame(run)
    }
    const end = () => {
      window.clearTimeout(hold)
      cancelAnimationFrame(frame)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', end)
      window.removeEventListener('touchmove', still)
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
      if (done?.onBin) latest.current.onRemove(id)
      else if (done && done.index !== null) latest.current.onPlace(id, done.index)
    }
    // The strip must not scroll under a page that is being carried.
    const still = (next: TouchEvent) => {
      if (going && next.cancelable) next.preventDefault()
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
    window.addEventListener('touchmove', still, { passive: false })
    window.addEventListener('contextmenu', noMenu)
    window.addEventListener('keydown', key, true)
    stop.current = end
  }, [])

  return { drag, onPointerDown }
}
