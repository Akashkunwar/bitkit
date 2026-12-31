import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { packSaved, unpackSaved, type Saved } from '../../../lib/games/saved'
import { erase, read, write } from './store'

export type SavedGame = {
  /** A game from an earlier visit is waiting for Resume or New game. Hold clocks, keys and the computer's turn. */
  offer: boolean
  /** One line on where it stopped, such as "Easy, 3:12". */
  detail: string
  resume: () => void
  /** Drops the waiting game and keeps the fresh one on the board. */
  discard: () => void
  /** A game with at least one move is under way. */
  active: boolean
  /** The waiting game already had its result counted, so dropping it is not a loss. */
  settled: boolean
}

/**
 * Keeps an unfinished game on this device and offers it back on the next
 * visit. The tool passes its state on every render; it is written when `on`
 * changes (a move) and once more when the page is hidden or left, which
 * catches the clock. While an offer is open nothing is written over it.
 *
 *     const saved = useSavedGame({
 *       id: `fifteen.${size}`,
 *       state: solved || !game.moves ? null : { game, seconds },
 *       on: game,
 *       valid: isFifteenSave,
 *       load: ({ game, seconds }) => { ... },
 *       detail: (state) => formatTime(state.seconds),
 *     })
 *     <GameShell saved={saved} phase={saved.offer ? 'paused' : phase} ... />
 */
export function useSavedGame<T>({
  id,
  state,
  on,
  valid,
  load,
  detail,
  settled,
}: {
  id: string
  /** What to keep, or null when there is nothing worth keeping (untouched or finished). */
  state: T | null
  on: unknown
  valid: (state: unknown) => state is T
  load: (state: T) => void
  detail?: (state: T) => string
  /** For a game that goes on after it was won or taken back: was this one counted already? */
  settled?: (state: T) => boolean
}): SavedGame {
  const key = `${id}.saved`
  const find = (from: string) => ({ key: from, found: unpackSaved(read<unknown>(from, null), valid) })
  const [slot, setSlot] = useState<{ key: string; found: Saved<T> | null }>(() => find(key))
  // Another level has its own slot, and perhaps its own unfinished game.
  let current = slot
  if (slot.key !== key) {
    current = find(key)
    setSlot(current)
  }
  const offer = current.found

  const latest = useRef({ key, state, load, offer })
  latest.current = { key, state, load, offer }

  const keep = useCallback(() => {
    const now = latest.current
    if (now.offer) return
    if (now.state === null) erase(now.key)
    else write(now.key, packSaved(now.state, Date.now()))
  }, [])

  const empty = state === null
  const open = offer !== null
  useEffect(() => {
    if (!open) keep()
  }, [key, on, empty, open, keep])

  useEffect(() => {
    const hidden = () => {
      if (document.hidden) keep()
    }
    document.addEventListener('visibilitychange', hidden)
    window.addEventListener('pagehide', keep)
    return () => {
      document.removeEventListener('visibilitychange', hidden)
      window.removeEventListener('pagehide', keep)
      keep()
    }
  }, [keep])

  const resume = useCallback(() => {
    const { offer: waiting, load: put, key: at } = latest.current
    if (!waiting) return
    put(waiting.state)
    setSlot({ key: at, found: null })
  }, [])
  const discard = useCallback(() => setSlot({ key: latest.current.key, found: null }), [])

  const line = offer ? (detail?.(offer.state) ?? '') : ''
  const active = !open && !empty
  const counted = !!offer && (settled?.(offer.state) ?? false)
  return useMemo(
    () => ({ offer: open, detail: line, resume, discard, active, settled: counted }),
    [open, line, resume, discard, active, counted],
  )
}
