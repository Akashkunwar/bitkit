import { useEffect, useRef, type RefObject } from 'react'

export const MIN_ZOOM = 25
export const MAX_ZOOM = 500

type Point = { x: number; y: number }
export type ZoomFocus = {
  /** On the screen, where the fingers started. */
  from: Point
  /** Where they ended: that spot of the page goes here. */
  to: Point
}

/**
 * Two fingers on a screen or a trackpad, and Ctrl with the wheel. The pages are
 * only stretched while it goes on; they are drawn afresh once at the end.
 */
export function usePinchZoom(
  scroller: RefObject<HTMLElement | null>,
  pages: RefObject<HTMLElement | null>,
  percent: number,
  onZoom: (percent: number, focus: ZoomFocus) => void,
  ready: boolean,
): void {
  const latest = useRef({ percent, onZoom })
  latest.current = { percent, onZoom }

  useEffect(() => {
    const root = scroller.current
    if (!ready || !root) return undefined
    const run = new AbortController()
    const options = { signal: run.signal, passive: false }
    let now: { from: Point; to: Point; ratio: number; spread: number } | null = null
    let idle = 0

    const begin = (from: Point, spread = 1) => {
      now = { from, to: from, ratio: 1, spread }
    }
    const show = (ratio: number, to: Point) => {
      const sheet = pages.current
      if (!now || !sheet) return
      const start = latest.current.percent
      now.ratio = Math.min(MAX_ZOOM / start, Math.max(MIN_ZOOM / start, ratio))
      now.to = to
      const box = root.getBoundingClientRect()
      const x = now.from.x - box.left + root.scrollLeft - sheet.offsetLeft
      const y = now.from.y - box.top + root.scrollTop - sheet.offsetTop
      sheet.style.transformOrigin = `${x}px ${y}px`
      sheet.style.transform = `translate(${to.x - now.from.x}px, ${to.y - now.from.y}px) scale(${now.ratio})`
    }
    const finish = () => {
      if (!now) return
      const { from, to, ratio } = now
      now = null
      // Measured before the stretch is taken off would count it twice.
      if (pages.current) pages.current.style.transform = ''
      const next = Math.round(latest.current.percent * ratio)
      if (next !== latest.current.percent) latest.current.onZoom(next, { from, to })
    }

    const middle = ([a, b]: Touch[]) => ({ x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 })
    const spread = ([a, b]: Touch[]) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1
    root.addEventListener(
      'touchstart',
      (event) => {
        if (event.touches.length !== 2) return
        event.preventDefault()
        begin(middle([...event.touches]), spread([...event.touches]))
      },
      options,
    )
    root.addEventListener(
      'touchmove',
      (event) => {
        if (!now || event.touches.length !== 2) return
        event.preventDefault()
        show(spread([...event.touches]) / now.spread, middle([...event.touches]))
      },
      options,
    )
    for (const over of ['touchend', 'touchcancel'] as const) root.addEventListener(over, finish, options)

    root.addEventListener(
      'wheel',
      (event) => {
        if (!event.ctrlKey && !event.metaKey) return
        event.preventDefault()
        const at = { x: event.clientX, y: event.clientY }
        if (!now) begin(at)
        // A mouse wheel moves in big steps, a trackpad in tiny ones.
        const step = Math.max(-30, Math.min(30, event.deltaMode ? event.deltaY * 16 : event.deltaY))
        show((now?.ratio ?? 1) * Math.exp(-step * 0.01), now?.from ?? at)
        window.clearTimeout(idle)
        idle = window.setTimeout(finish, 160)
      },
      options,
    )

    // Safari on a Mac has events of its own for the trackpad.
    type Gesture = Event & { scale: number; clientX: number; clientY: number }
    const touching = () => navigator.maxTouchPoints > 1
    root.addEventListener(
      'gesturestart',
      (event) => {
        event.preventDefault()
        const { clientX: x, clientY: y } = event as Gesture
        if (!touching()) begin({ x, y })
      },
      options,
    )
    root.addEventListener(
      'gesturechange',
      (event) => {
        event.preventDefault()
        if (now && !touching()) show((event as Gesture).scale, now.from)
      },
      options,
    )
    root.addEventListener('gestureend', () => !touching() && finish(), options)

    return () => {
      run.abort()
      window.clearTimeout(idle)
    }
  }, [ready, scroller, pages])
}
