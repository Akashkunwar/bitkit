import { useEffect, useRef, useState } from 'react'

/**
 * A requestAnimationFrame loop with a fixed 60 Hz update step.
 *
 * The game rules in src/lib/games step one frame at a time, so a fixed step
 * keeps speed identical on 60, 120, and 144 Hz screens, and a tab that drops
 * frames catches up (capped, so it never spirals). `render` runs once per
 * displayed frame. While `running` is false nothing updates, and the scene is
 * drawn once so overlays sit on the current picture.
 */
export function useLoop(update: (frame: number) => void, render: () => void, running: boolean, hz = 60) {
  const saved = useRef({ update, render })
  saved.current = { update, render }
  useEffect(() => {
    if (!running) {
      saved.current.render()
      return
    }
    const step = 1000 / hz
    let raf = 0
    let last = performance.now()
    let acc = 0
    let frame = 0
    const tick = (now: number) => {
      acc += Math.min(250, now - last)
      last = now
      let steps = 0
      while (acc >= step && steps < 8) {
        saved.current.update(frame)
        frame += 1
        acc -= step
        steps += 1
      }
      if (steps === 8) acc = 0
      saved.current.render()
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [running, hz])
}

/**
 * True for a moment after a run ends, so explosions and sparks can finish
 * animating under the result screen instead of freezing mid-burst.
 */
export function useAfterglow(phase: string, ms = 1200): boolean {
  const [glow, setGlow] = useState(false)
  const [seen, setSeen] = useState(phase)
  if (seen !== phase) {
    setSeen(phase)
    setGlow(phase === 'over' || phase === 'won')
  }
  useEffect(() => {
    if (!glow) return
    const id = window.setTimeout(() => setGlow(false), ms)
    return () => window.clearTimeout(id)
  }, [glow, ms])
  return glow
}

/** Calls `run` every `ms` while `running`, skipping hidden tabs. */
export function useInterval(run: () => void, ms: number, running = true) {
  const saved = useRef(run)
  saved.current = run
  useEffect(() => {
    if (!running) return
    const id = window.setInterval(() => {
      if (!document.hidden) saved.current()
    }, ms)
    return () => window.clearInterval(id)
  }, [ms, running])
}

/**
 * Whole seconds elapsed while `running`, for timed puzzles. Changing
 * `resetKey` (a new game) puts it back to zero, or to `from` when a saved
 * game carries on.
 */
export function useStopwatch(running: boolean, resetKey: unknown, from = 0): number {
  const [state, setState] = useState({ key: resetKey, seconds: from })
  const seconds = Object.is(state.key, resetKey) ? state.seconds : from
  if (!Object.is(state.key, resetKey)) setState({ key: resetKey, seconds: from })
  useEffect(() => {
    if (!running) return
    const id = window.setInterval(() => {
      if (!document.hidden) setState((current) => ({ key: current.key, seconds: current.seconds + 1 }))
    }, 1000)
    return () => window.clearInterval(id)
  }, [running, resetKey])
  return seconds
}

export function formatTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  const m = Math.floor(s / 60)
  return `${m}:${String(s % 60).padStart(2, '0')}`
}
