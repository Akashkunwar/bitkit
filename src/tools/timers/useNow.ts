import { useEffect, useState } from 'react'
import { steadyInterval } from '../../lib/miniWindow'
import { onBeat } from '../../lib/timerEngine'

/** The time, moving on while `on`. It keeps going in a hidden tab and in the small window. */
export function useNow(on: boolean, every = 200): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const tick = () => setNow(Date.now())
    tick()
    if (!on) return
    const stop = steadyInterval(tick, every)
    const quiet = onBeat(() => document.hidden && tick())
    return () => {
      stop()
      quiet()
    }
  }, [on, every])
  return now
}
