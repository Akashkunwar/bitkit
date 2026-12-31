import { useCallback, useState } from 'react'

/**
 * Best scores and small game settings, kept in localStorage under one prefix
 * so the Data & settings backup can find them and nothing else collides.
 */

export const PREFIX = 'bitkit.game.'

export function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(PREFIX + key)
    return raw === null ? fallback : (JSON.parse(raw) as T)
  } catch {
    return fallback
  }
}

export function write(key: string, value: unknown) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value))
  } catch {
    /* storage can be full or blocked; the game still plays */
  }
}

export function erase(key: string) {
  try {
    localStorage.removeItem(PREFIX + key)
  } catch {
    /* ignore */
  }
}

/** Every stored game key without its prefix, for the statistics page. */
export function storedKeys(): string[] {
  try {
    return Object.keys(localStorage)
      .filter((key) => key.startsWith(PREFIX))
      .map((key) => key.slice(PREFIX.length))
  } catch {
    return []
  }
}

export type BestMode = 'high' | 'low' | 'none'

export function readBest(id: string): number | null {
  const value = read<number | null>(`${id}.best`, null)
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

/** Is `score` a new record for `mode`? A zero high score never counts. */
export function beats(score: number, best: number | null, mode: BestMode): boolean {
  if (mode === 'none' || !Number.isFinite(score)) return false
  if (mode === 'high') return score > 0 && (best === null || score > best)
  return score >= 0 && (best === null || score < best)
}

export function useBest(id: string, mode: BestMode = 'high') {
  const [state, setState] = useState(() => ({ id, best: mode === 'none' ? null : readBest(id) }))
  // A new id (another difficulty or board size) loads that record.
  if (state.id !== id) setState({ id, best: mode === 'none' ? null : readBest(id) })
  const best = state.id === id ? state.best : null
  const setBest = useCallback((value: number | null) => setState({ id, best: value }), [id])
  const submit = useCallback(
    (score: number): boolean => {
      const current = readBest(id)
      if (!beats(score, current, mode)) return false
      write(`${id}.best`, score)
      setBest(score)
      return true
    },
    [id, mode, setBest],
  )
  /** Puts a best in place without comparing: null clears it, a number brings a cleared one back. */
  const set = useCallback(
    (value: number | null) => {
      if (value === null) erase(`${id}.best`)
      else write(`${id}.best`, value)
      setBest(value)
    },
    [id, setBest],
  )
  return { best, submit, set }
}

/** A remembered setting such as difficulty or board size. */
export function useSetting<T>(id: string, name: string, initial: T): [T, (next: T) => void] {
  const key = `${id}.${name}`
  const [value, setValue] = useState<T>(() => read(key, initial))
  const set = useCallback(
    (next: T) => {
      write(key, next)
      setValue(next)
    },
    [key],
  )
  return [value, set]
}

/** Win/loss/draw tallies for board games against the computer. */
export function useRecord(id: string) {
  const load = (key: string) => ({ id: key, record: read(`${key}.record`, { win: 0, loss: 0, draw: 0 }) })
  const [state, setState] = useState(() => load(id))
  // Each difficulty keeps its own tally, so a new id loads that one.
  if (state.id !== id) setState(load(id))
  const record = state.id === id ? state.record : load(id).record
  const add = useCallback(
    (result: 'win' | 'loss' | 'draw') => {
      const current = read(`${id}.record`, { win: 0, loss: 0, draw: 0 })
      const next = { ...current, [result]: current[result] + 1 }
      write(`${id}.record`, next)
      setState({ id, record: next })
    },
    [id],
  )
  return { record, add }
}
