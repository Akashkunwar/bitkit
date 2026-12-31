import { useCallback, useEffect, useRef, useState } from 'react'

/** A fresh random seed, and a way to draw the next one. */
export function useSeed(): [number, () => number] {
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 1_000_000_000) + 1)
  const next = useCallback(() => {
    const value = Math.floor(Math.random() * 1_000_000_000) + 1
    setSeed(value)
    return value
  }, [])
  return [seed, next]
}

/**
 * A countdown measured against the clock, so it keeps time in a background tab.
 * `left` is in milliseconds; `onDone` fires once when it reaches zero.
 */
export function useCountdown(total: number, onDone?: () => void) {
  const [left, setLeft] = useState(total)
  const [running, setRunning] = useState(false)
  const endAt = useRef(0)
  const done = useRef(onDone)
  done.current = onDone

  useEffect(() => {
    if (!running) return
    const id = window.setInterval(() => {
      const next = Math.max(0, endAt.current - performance.now())
      setLeft(next)
      if (next <= 0) {
        setRunning(false)
        done.current?.()
      }
    }, 100)
    return () => window.clearInterval(id)
  }, [running])

  const start = useCallback(
    (from?: number) => {
      const base = from ?? (left > 0 ? left : total)
      endAt.current = performance.now() + base
      setLeft(base)
      setRunning(true)
    },
    [left, total],
  )
  const pause = useCallback(() => {
    setLeft(Math.max(0, endAt.current - performance.now()))
    setRunning(false)
  }, [])
  const reset = useCallback(
    (to = total) => {
      setRunning(false)
      setLeft(to)
    },
    [total],
  )
  const add = useCallback((ms: number) => {
    endAt.current += ms
    setLeft((value) => Math.max(0, value + ms))
  }, [])
  return { left, running, start, pause, reset, add }
}
