import { useCallback, useState } from 'react'
import type { Cue } from '../../lib/captions'

export type Row = Cue & { id: number }

let nextId = 1

/** For an edit that needs to know the new row afterwards, to select it. */
export const newRowId = () => nextId++

/** Keeps each row's identity through an edit. Rows an edit made, such as the second half of a split, get a new one. */
function withIds(cues: Cue[]): Row[] {
  const seen = new Set<number>()
  return cues.map((cue) => {
    const known = (cue as Partial<Row>).id
    const id = known === undefined || seen.has(known) ? nextId++ : known
    seen.add(id)
    return { ...cue, id }
  })
}

const LIMIT = 200

type State = { past: Row[][]; rows: Row[]; future: Row[][]; key: string | null }

export function useCueHistory() {
  const [state, setState] = useState<State>({ past: [], rows: [], future: [], key: null })

  /** Edits that share a `key` in a row, such as typing in one box, undo as one step. */
  const change = useCallback((edit: (rows: Row[]) => Cue[], key: string | null = null) => {
    setState((old) => {
      const next = edit(old.rows)
      if (next === old.rows) return old
      const joined = key !== null && key === old.key
      return {
        past: joined ? old.past : [...old.past, old.rows].slice(-LIMIT),
        rows: withIds(next),
        future: [],
        key,
      }
    })
  }, [])

  const undo = useCallback(
    () =>
      setState((old) =>
        old.past.length
          ? {
              past: old.past.slice(0, -1),
              rows: old.past[old.past.length - 1],
              future: [old.rows, ...old.future],
              key: null,
            }
          : old,
      ),
    [],
  )

  const redo = useCallback(
    () =>
      setState((old) =>
        old.future.length
          ? { past: [...old.past, old.rows], rows: old.future[0], future: old.future.slice(1), key: null }
          : old,
      ),
    [],
  )

  const reset = useCallback((cues: Cue[]) => setState({ past: [], rows: withIds(cues), future: [], key: null }), [])

  return {
    rows: state.rows,
    canUndo: state.past.length > 0,
    canRedo: state.future.length > 0,
    change,
    undo,
    redo,
    reset,
  }
}

export type CueHistory = ReturnType<typeof useCueHistory>
