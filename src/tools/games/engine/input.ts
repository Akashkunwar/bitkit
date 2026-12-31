import { useEffect, useRef, type RefObject } from 'react'

let holds = 0

/**
 * Keeps key presses from the board while `on`: a dialog is open over it, or a
 * saved game is waiting for an answer. Games using useKeys or useInput need
 * to do nothing for this.
 */
export function useKeyHold(on = true) {
  useEffect(() => {
    if (!on) return
    holds += 1
    return () => {
      holds -= 1
    }
  }, [on])
}

export function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null
  const tag = el?.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || !!el?.isContentEditable
}

/**
 * Arrow keys and WASD both steer, so left-handed players and laptop players
 * without comfortable arrows are covered without each game repeating it.
 */
export const DIRECTION_KEYS: Record<string, string> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  w: 'up',
  W: 'up',
  s: 'down',
  S: 'down',
  a: 'left',
  A: 'left',
  d: 'right',
  D: 'right',
}

export const ACTION_KEYS: Record<string, string> = {
  ' ': 'action',
  Enter: 'action',
}

export const DEFAULT_KEYS: Record<string, string> = { ...DIRECTION_KEYS, ...ACTION_KEYS }

export type Input = {
  /** Names currently held, in press order. */
  held: Set<string>
  down: (name: string) => boolean
  /** True once per press: reading it consumes the press. */
  take: (name: string) => boolean
  /** The most recently pressed of `names` that is still held. */
  latest: (names: readonly string[]) => string | null
  press: (name: string) => void
  release: (name: string) => void
  clear: () => void
}

function createInput(): Input {
  const held = new Set<string>()
  const pressed = new Set<string>()
  return {
    held,
    down: (name) => held.has(name),
    take: (name) => {
      if (!pressed.has(name)) return false
      pressed.delete(name)
      return true
    },
    latest: (names) => {
      let found: string | null = null
      for (const key of held) if (names.includes(key)) found = key
      return found
    },
    press: (name) => {
      if (!held.has(name)) pressed.add(name)
      held.delete(name)
      held.add(name)
    },
    release: (name) => {
      held.delete(name)
    },
    clear: () => {
      held.clear()
      pressed.clear()
    },
  }
}

/**
 * Keyboard state for real-time games. Keys only register while `enabled`
 * (normally: the game is running), so the Space that starts a run does not
 * also fire the first shot. Mapped keys never scroll the page.
 */
export function useInput(map: Record<string, string> = DEFAULT_KEYS, enabled = true): RefObject<Input> {
  const input = useRef<Input>(createInput())
  const mapRef = useRef(map)
  mapRef.current = map
  useEffect(() => {
    const state = input.current
    state.clear()
    if (!enabled) return
    const down = (event: KeyboardEvent) => {
      if (holds || event.metaKey || event.ctrlKey || event.altKey || isTypingTarget(event.target)) return
      const name = mapRef.current[event.key]
      if (!name) return
      event.preventDefault()
      if (event.repeat && state.held.has(name)) return
      state.press(name)
    }
    const up = (event: KeyboardEvent) => {
      const name = mapRef.current[event.key]
      if (name) state.release(name)
    }
    const clear = () => state.clear()
    window.addEventListener('keydown', down, true)
    window.addEventListener('keyup', up, true)
    window.addEventListener('blur', clear)
    return () => {
      window.removeEventListener('keydown', down, true)
      window.removeEventListener('keyup', up, true)
      window.removeEventListener('blur', clear)
    }
  }, [enabled])
  return input
}

/**
 * Discrete key presses for turn-based games and menus. The handler returns
 * true when it used the key, which stops the page from scrolling.
 */
export function useKeys(handler: (key: string, event: KeyboardEvent) => boolean | void, enabled = true) {
  const saved = useRef(handler)
  saved.current = handler
  useEffect(() => {
    if (!enabled) return
    const down = (event: KeyboardEvent) => {
      if (holds || event.metaKey || event.ctrlKey || event.altKey || isTypingTarget(event.target)) return
      if (saved.current(event.key, event) === true) event.preventDefault()
    }
    window.addEventListener('keydown', down, true)
    return () => window.removeEventListener('keydown', down, true)
  }, [enabled])
}

/**
 * Swipes and taps on an element, for phones. A short touch with little travel
 * is a tap; anything longer reports its dominant direction.
 */
export function useSwipe(
  ref: RefObject<HTMLElement | null>,
  onSwipe: (dir: 'up' | 'down' | 'left' | 'right') => void,
  onTap?: (x: number, y: number) => void,
  enabled = true,
) {
  const swipe = useRef(onSwipe)
  const tap = useRef(onTap)
  swipe.current = onSwipe
  tap.current = onTap
  useEffect(() => {
    const el = ref.current
    if (!el || !enabled) return
    let start: { x: number; y: number; t: number; id: number } | null = null
    const down = (event: PointerEvent) => {
      if (event.pointerType === 'mouse') return
      start = { x: event.clientX, y: event.clientY, t: performance.now(), id: event.pointerId }
    }
    const move = (event: PointerEvent) => {
      if (!start || event.pointerId !== start.id) return
      const dx = event.clientX - start.x
      const dy = event.clientY - start.y
      if (Math.hypot(dx, dy) < 24) return
      swipe.current(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up')
      start = { x: event.clientX, y: event.clientY, t: performance.now(), id: event.pointerId }
      start.t = -1
    }
    const up = (event: PointerEvent) => {
      if (!start || event.pointerId !== start.id) return
      const quick = start.t > 0 && performance.now() - start.t < 260
      if (quick && tap.current) {
        const box = el.getBoundingClientRect()
        tap.current((event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height)
      }
      start = null
    }
    el.addEventListener('pointerdown', down)
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', up)
    return () => {
      el.removeEventListener('pointerdown', down)
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      el.removeEventListener('pointercancel', up)
    }
  }, [ref, enabled])
}
