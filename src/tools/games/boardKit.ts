import { useEffect, useRef, type KeyboardEvent } from 'react'
import { UNDO_KEPT, type BoardKeep } from '../../lib/games/keep/boards'
import type { Test } from '../../lib/games/saved'
import type { BoardTable } from './boardTable'
import { sfx, useGameWords, useRecord, useSavedGame, type GameWords, type HudItem } from './engine'

/**
 * Logic shared by the turn-based board games (Checkers, Gomoku, Connect
 * Four, Reversi, Dots and Boxes, Sea Battle): the computer's visible
 * thinking pause, the win/loss tally, and arrow-key focus on a grid. The
 * matching controls live in BoardBar.tsx.
 */

export type Level = 'easy' | 'medium' | 'hard'
/** `friend` shares this device; `link` sends each move to a friend elsewhere. */
export type Mode = Level | 'friend' | 'link'
/** Against the computer, as opposed to a friend here or by link. */
export const isCpu = (mode: Mode): mode is Level => mode !== 'friend' && mode !== 'link'
/** How well the computer plays in this mode. */
export const levelOf = (mode: Mode): Level => (isCpu(mode) ? mode : 'hard')
export type First = 'you' | 'cpu'
export type Outcome = 'win' | 'loss' | 'draw' | null

/**
 * Calls `move` once, `delay` ms after `active` turns on or `position`
 * changes, so the computer's reply is a visible beat rather than instant.
 */
export function useCpuTurn(active: boolean, position: unknown, move: () => void, delay = 520) {
  const saved = useRef(move)
  saved.current = move
  useEffect(() => {
    if (!active) return
    const id = window.setTimeout(() => saved.current(), delay)
    return () => window.clearTimeout(id)
  }, [active, position, delay])
}

/** Tallies a finished game against the computer and plays its sound, once. */
export function useOutcome(id: string, mode: Mode, outcome: Outcome) {
  // One tally per level; useRecord reads its key only once, so each level keeps its own hook.
  const tallies = {
    easy: useRecord(`${id}.easy`),
    medium: useRecord(`${id}.medium`),
    hard: useRecord(`${id}.hard`),
    friend: useRecord(`${id}.friend`),
    link: useRecord(`${id}.link`),
  }
  const { record, add } = tallies[mode]
  const seen = useRef<Outcome>(outcome)
  useEffect(() => {
    const before = seen.current
    seen.current = outcome
    if (!outcome || before === outcome) return
    if (mode === 'friend') {
      sfx(outcome === 'draw' ? 'error' : 'win')
      return
    }
    add(outcome)
    sfx(outcome === 'win' ? 'win' : outcome === 'loss' ? 'lose' : 'error')
  }, [outcome, mode, add])
  return record
}

/**
 * What every board game against the computer or a friend hands to GameShell:
 * the unfinished game (kept per level, with its undo steps and who began),
 * how the result is filed, and the text to share. Hold the computer's turn
 * while `saved.offer` is true.
 *
 *     const { saved, shell } = useBoardGame({ id: 'connect', mode, outcome, ... })
 *     useCpuTurn(cpuTurn && !saved.offer, ...)
 *     <GameShell {...shell} ... />
 */
export function useBoardGame<T>({
  id,
  slot,
  mode,
  first,
  setFirst,
  game,
  history,
  startOpts,
  valid,
  table,
  load,
  detail,
  line,
}: {
  id: string
  /** Extra part of the key for boards that come in sizes. */
  slot?: string
  mode: Mode
  first: First
  setFirst: (first: First) => void
  game: T
  history: T[]
  valid: Test<BoardKeep<T>>
  table: BoardTable & { restored: (kept: T, opts: string, moves: number[] | undefined, hints?: number) => void }
  /** Puts a position back on the board, with its undo steps. */
  load: (game: T, history: T[]) => void
  /** The options that game began with, as its `BoardSpec` takes them. */
  startOpts: (mode: Mode, first: First) => string
  detail: (game: T, words: GameWords) => string
  /** One more line for the shared result, such as the score. */
  line?: (words: GameWords) => string
}) {
  const words = useGameWords()
  const level = words.level(`${id}.${mode}`)
  const saved = useSavedGame({
    id: slot ? `${id}.${mode}.${slot}` : `${id}.${mode}`,
    state:
      mode === 'link' || table.end !== null || !history.length
        ? null
        : {
            game,
            history: history.slice(-UNDO_KEPT),
            first,
            ...(table.known ? { moves: table.moves } : {}),
            ...(table.hint.used ? { hints: table.hint.used } : {}),
          },
    on: game,
    valid,
    load: (kept) => {
      if (kept.first !== first) setFirst(kept.first)
      load(kept.game, kept.history)
      table.restored(kept.game, startOpts(mode, kept.first), kept.moves, kept.hints)
    },
    detail: (kept) => words.join(level, detail(kept.game, words)),
  })
  const { outcome, title } = table
  const result =
    mode === 'friend'
      ? title
      : outcome === 'draw'
        ? words.L('A draw', 'बराबरी')
        : outcome === 'win'
          ? words.L('I won', 'मैं जीता')
          : mode === 'link'
            ? words.L('My friend won', 'मेरा दोस्त जीता')
            : words.L('The computer won', 'कंप्यूटर जीता')
  const filed = !outcome ? undefined : mode === 'friend' ? ('none' as const) : table.toFile
  const hints = table.hint.used ? words.hints(table.hint.used) : ''
  return {
    saved,
    shell: {
      saved,
      outcome: filed,
      hints: table.hint.used,
      share: () => ({ mode: level, lines: [result, line?.(words), hints] }),
    },
  }
}

export function recordHud(record: { win: number; loss: number; draw: number }): HudItem[] {
  return [
    { label: 'Wins', value: record.win, tone: 'accent' },
    { label: 'Draws', value: record.draw },
    { label: 'Losses', value: record.loss },
  ]
}

/**
 * Arrow keys move focus between cells of a grid of buttons marked with
 * `data-i`, so a 64-square board does not need 64 Tab presses. `turned` is for
 * a board drawn from the other side.
 */
export function gridArrows(event: KeyboardEvent<HTMLElement>, cols: number, rows: number, turned = false) {
  const step: Record<string, [number, number]> = {
    ArrowUp: [0, -1],
    ArrowDown: [0, 1],
    ArrowLeft: [-1, 0],
    ArrowRight: [1, 0],
  }
  const delta = step[event.key]
  if (!delta) return
  const way = turned ? -1 : 1
  const target = (event.target as HTMLElement).closest<HTMLElement>('[data-i]')
  if (!target) return
  const index = Number(target.dataset.i)
  const col = Math.min(cols - 1, Math.max(0, (index % cols) + delta[0] * way))
  const row = Math.min(rows - 1, Math.max(0, Math.floor(index / cols) + delta[1] * way))
  const next = event.currentTarget.querySelector<HTMLElement>(`[data-i="${row * cols + col}"]`)
  if (next) {
    event.preventDefault()
    next.focus()
  }
}
