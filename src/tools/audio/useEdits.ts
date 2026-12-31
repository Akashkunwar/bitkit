import { useCallback, useState } from 'react'
import type { Step } from './steps'

/** `time` is in seconds of the opened file, so a marker keeps its place through cuts and speed changes. */
export type Marker = { id: number; time: number; name: string }

export type Edits = { steps: Step[]; markers: Marker[]; firstName: string }

const NOTHING: Edits = { steps: [], markers: [], firstName: '' }
const LIMIT = 200

type State = { past: Edits[]; now: Edits; future: Edits[]; key: string | null }

/** The steps and markers, with undo. Changes in a row that share a `key`, such as dragging one slider, undo as one. */
export function useEdits() {
  const [state, setState] = useState<State>({ past: [], now: NOTHING, future: [], key: null })

  const change = useCallback((edit: (edits: Edits) => Partial<Edits>, key: string | null = null) => {
    setState((old) => {
      const joined = key !== null && key === old.key
      return {
        past: joined ? old.past : [...old.past, old.now].slice(-LIMIT),
        now: { ...old.now, ...edit(old.now) },
        future: [],
        key,
      }
    })
  }, [])

  const undo = useCallback(
    () =>
      setState((old) =>
        old.past.length
          ? { past: old.past.slice(0, -1), now: old.past.at(-1)!, future: [old.now, ...old.future], key: null }
          : old,
      ),
    [],
  )

  const redo = useCallback(
    () =>
      setState((old) =>
        old.future.length
          ? { past: [...old.past, old.now], now: old.future[0], future: old.future.slice(1), key: null }
          : old,
      ),
    [],
  )

  const reset = useCallback(() => setState({ past: [], now: NOTHING, future: [], key: null }), [])

  return {
    ...state.now,
    canUndo: state.past.length > 0,
    canRedo: state.future.length > 0,
    change,
    undo,
    redo,
    reset,
  }
}

export type EditHistory = ReturnType<typeof useEdits>
