import { useCallback, useEffect, useRef } from 'react'
import { addRun, addTime, readStats, type GameResult, type GameStats } from '../../../lib/games/stats'
import { read, write } from './store'

export function loadStats(id: string): GameStats {
  return readStats(read<unknown>(`${id}.stats`, null))
}

/** No key or tap for this long means the player walked away, so the time stops counting. */
const IDLE_MS = 60_000

/**
 * Counts games and playing time for the statistics page. `playing` runs the
 * clock; `finish` files one result with the time of that run. Time is kept
 * even when a run is left early.
 */
export function useGameStats(id: string, playing: boolean) {
  const run = useRef(0)
  /** The run a change of level cut short: its result may be filed just after. */
  const cut = useRef({ id: '', seconds: 0 })
  const unsaved = useRef(0)
  const latest = useRef(id)

  const flush = useCallback((target: string) => {
    if (unsaved.current <= 0) return
    write(`${target}.stats`, addTime(loadStats(target), unsaved.current, Date.now()))
    unsaved.current = 0
  }, [])

  // The time so far belongs to the level it was played on.
  useEffect(() => {
    latest.current = id
    return () => {
      flush(id)
      cut.current = { id, seconds: run.current }
      run.current = 0
    }
  }, [id, flush])

  useEffect(() => {
    if (!playing) return
    let seen = performance.now()
    const touch = () => {
      seen = performance.now()
    }
    const events = ['pointerdown', 'pointermove', 'keydown'] as const
    events.forEach((name) => window.addEventListener(name, touch, { passive: true, capture: true }))
    const timer = window.setInterval(() => {
      if (document.hidden || performance.now() - seen > IDLE_MS) return
      run.current += 1
      unsaved.current += 1
    }, 1000)
    const leave = () => flush(latest.current)
    const hidden = () => {
      if (document.hidden) leave()
    }
    document.addEventListener('visibilitychange', hidden)
    window.addEventListener('pagehide', leave)
    return () => {
      window.clearInterval(timer)
      events.forEach((name) => window.removeEventListener(name, touch, { capture: true }))
      document.removeEventListener('visibilitychange', hidden)
      window.removeEventListener('pagehide', leave)
      leave()
    }
  }, [playing, flush])

  const finish = useCallback(
    (result: GameResult, score: number | null) => {
      const before = id !== latest.current
      if (!before) flush(id)
      const seconds = !before ? run.current : cut.current.id === id ? cut.current.seconds : 0
      write(`${id}.stats`, addRun(loadStats(id), { at: Date.now(), result, score, seconds }))
      if (!before) run.current = 0
    },
    [id, flush],
  )
  /** Starts the next run's clock at zero without filing anything. */
  const begin = useCallback(() => {
    run.current = 0
  }, [])
  return { finish, begin }
}
