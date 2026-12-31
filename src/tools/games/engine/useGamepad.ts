import { useEffect, useRef, useState, type RefObject } from 'react'
import { layoutFor, padKeys, readPad, REPEATS, type PadName } from '../../../lib/games/gamepad'
import { isTypingTarget } from './input'

/** How long a direction is held before it repeats, and how often it does then. */
const REPEAT_AFTER = 340
const REPEAT_EVERY = 110

const FOCUSABLE =
  'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex="-1"])'
const DIRS: PadName[] = ['up', 'down', 'left', 'right']

function connectedPads(): Gamepad[] {
  try {
    return [...(navigator.getGamepads?.() ?? [])].filter((pad): pad is Gamepad => !!pad && pad.connected)
  } catch {
    // A page inside a frame may not be allowed to look.
    return []
  }
}

const visible = (el: HTMLElement) => el.getClientRects().length > 0

/** The nearest button in one direction, for boards without arrow keys of their own. */
function neighbour(from: HTMLElement, all: HTMLElement[], dir: string): HTMLElement | null {
  const a = from.getBoundingClientRect()
  const x = a.left + a.width / 2
  const y = a.top + a.height / 2
  let found: HTMLElement | null = null
  let least = Infinity
  for (const el of all) {
    if (el === from) continue
    const b = el.getBoundingClientRect()
    const dx = b.left + b.width / 2 - x
    const dy = b.top + b.height / 2 - y
    const [ahead, aside] = dir === 'left' ? [-dx, dy] : dir === 'right' ? [dx, dy] : dir === 'up' ? [-dy, dx] : [dy, dx]
    if (ahead < 4) continue
    const far = ahead + Math.abs(aside) * 2.5
    if (far < least) {
      least = far
      found = el
    }
  }
  return found
}

type Live = {
  id: string
  playing: boolean
  /** Starts, resumes or plays again, whichever the screen offers. */
  go: () => void
  pause: () => void
}

/**
 * Plays any game with a controller: the buttons press the keys the game
 * already answers to (src/lib/games/gamepad.ts says which). Start and the
 * lower button also start, resume and play again, the d-pad moves through a
 * dialog, and a controller that goes away pauses the game. Returns whether
 * one is connected; browsers only tell after a button on it was pressed.
 */
export function useGamepad(stage: RefObject<HTMLElement | null>, now: Live): boolean {
  const [connected, setConnected] = useState(false)
  const live = useRef(now)
  live.current = now

  useEffect(() => {
    let raf = 0
    /** How many were there a moment ago. */
    let count = 0
    /** What each controller holds, by its number. */
    let held = new Map<number, Set<PadName>>()
    /** Pressed for a menu: the same press must not reach the game too. */
    const spent = new Set<string>()
    /** Keys sent and not yet let go, with when they repeat next. */
    const keys = new Map<string, number>()

    const target = () => {
      const active = document.activeElement
      return active instanceof HTMLElement && stage.current?.contains(active) && !isTypingTarget(active)
        ? active
        : document.body
    }
    const send = (type: 'keydown' | 'keyup', key: string, repeat = false) =>
      target().dispatchEvent(new KeyboardEvent(type, { key, repeat, bubbles: true, cancelable: true }))

    const release = () => {
      for (const key of keys.keys()) send('keyup', key)
      keys.clear()
    }

    /** A key no game rule used: walk the board's own buttons instead. */
    const walk = (key: string) => {
      const box = stage.current
      if (!box) return
      const all = [...box.querySelectorAll<HTMLElement>('button:not(:disabled)')].filter(visible)
      const at = target()
      const from = all.includes(at) ? at : null
      if (key === ' ') {
        from?.click()
        return
      }
      const dir = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' }[key]
      if (!dir) return
      const next = from ? neighbour(from, all, dir) : (all.find((el) => el.tabIndex === 0) ?? all[0])
      next?.focus()
    }

    const press = (key: string, repeat: boolean) => {
      // Not prevented means nothing on the page used it.
      if (send('keydown', key, repeat)) walk(key)
    }

    const dialog = (box: HTMLElement, fresh: PadName[]) => {
      if (fresh.includes('b')) {
        document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
        return
      }
      const items = [...box.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(visible)
      const at = items.indexOf(document.activeElement as HTMLElement)
      if (fresh.includes('a')) {
        // Nothing chosen yet: the main button, such as Keep playing.
        const choice = at >= 0 ? items[at] : items.find((item) => item.matches('.btn-primary'))
        choice?.click()
      }
      const step = fresh.some((name) => name === 'down' || name === 'right')
        ? 1
        : fresh.some((name) => name === 'up' || name === 'left')
          ? -1
          : 0
      if (step && items.length) items[at < 0 ? 0 : (at + step + items.length) % items.length].focus()
    }

    const tick = (time: number) => {
      const pads = connectedPads()
      if (!pads.length) {
        stop()
        return
      }
      raf = requestAnimationFrame(tick)
      // One of two went away: its player cannot go on, and the other would be steering for both.
      const fewer = pads.length < count
      count = pads.length
      if (fewer) {
        release()
        if (live.current.playing) live.current.pause()
        return
      }
      if (document.hidden || !document.hasFocus()) {
        release()
        held = new Map()
        return
      }
      const { id, playing, go, pause } = live.current
      const layout = layoutFor(id)
      const next = new Map<number, Set<PadName>>()
      const fresh: PadName[] = []
      const wanted = new Set<string>()
      const box = [...document.querySelectorAll<HTMLElement>('[role="dialog"]')].at(-1)
      pads.forEach((pad, slot) => {
        const before = held.get(pad.index)
        const names = readPad(pad, before ?? new Set(), !!layout.oneWay)
        next.set(pad.index, names)
        for (const name of names) {
          // The press that woke the controller up counts as well.
          if (!before?.has(name)) {
            fresh.push(name)
            if (box || (!playing && !DIRS.includes(name))) spent.add(`${pad.index}:${name}`)
          }
        }
        for (const mark of spent) {
          const [index, name] = mark.split(':')
          if (Number(index) === pad.index && !names.has(name as PadName)) spent.delete(mark)
        }
        const usable = new Set([...names].filter((name) => !spent.has(`${pad.index}:${name}`)))
        for (const key of padKeys(layout, usable, slot, pads.length)) wanted.add(key)
      })
      held = next

      if (box) {
        release()
        if (fresh.length) dialog(box, fresh)
        return
      }
      if (!playing) {
        release()
        if (fresh.includes('start') || fresh.includes('a')) go()
        return
      }
      if (fresh.includes('start')) {
        release()
        pause()
        return
      }
      for (const key of [...keys.keys()]) {
        if (wanted.has(key)) continue
        send('keyup', key)
        keys.delete(key)
      }
      for (const key of wanted) {
        const due = keys.get(key)
        if (due === undefined) {
          keys.set(key, REPEATS.has(key) ? time + REPEAT_AFTER : Infinity)
          press(key, false)
        } else if (time >= due) {
          keys.set(key, time + REPEAT_EVERY)
          press(key, true)
        }
      }
    }

    const start = () => {
      if (raf || !connectedPads().length) return
      setConnected(true)
      raf = requestAnimationFrame(tick)
    }
    const stop = () => {
      cancelAnimationFrame(raf)
      raf = 0
      count = 0
      release()
      held = new Map()
      spent.clear()
      setConnected(false)
      if (live.current.playing) live.current.pause()
    }

    start()
    window.addEventListener('gamepadconnected', start)
    return () => {
      cancelAnimationFrame(raf)
      for (const key of keys.keys()) send('keyup', key)
      window.removeEventListener('gamepadconnected', start)
    }
  }, [stage])

  return connected
}
