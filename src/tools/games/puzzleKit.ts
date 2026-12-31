import { useMemo, useSyncExternalStore } from 'react'

/** Shared bits for the puzzle group: keyboard cursors and a media-query hook. */

export type Dir = 'up' | 'down' | 'left' | 'right'

export const KEY_DIR: Record<string, Dir> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  w: 'up',
  W: 'up',
  s: 'down',
  S: 'down',
  a: 'left',
  A: 'left',
  d: 'right',
  D: 'right',
}

/** Move a grid cursor one step, stopping at the edges. */
export function stepCursor(index: number, dir: Dir, cols: number, rows: number): number {
  const row = Math.floor(index / cols)
  const col = index % cols
  if (dir === 'left') return row * cols + Math.max(0, col - 1)
  if (dir === 'right') return row * cols + Math.min(cols - 1, col + 1)
  if (dir === 'up') return Math.max(0, row - 1) * cols + col
  return Math.min(rows - 1, row + 1) * cols + col
}

/** Keys aimed at a settings control (a segmented radio group) belong to it, not the board. */
export function onControl(event: KeyboardEvent): boolean {
  const el = event.target as HTMLElement | null
  return !!el?.closest?.('[role="radiogroup"], select, input, textarea')
}

/** Focus a board cell without scrolling the page. */
export function focusCell(board: HTMLElement | null, index: number) {
  const cell = board?.querySelector<HTMLElement>(`[data-index="${index}"]`)
  cell?.focus({ preventScroll: true })
}

function subscribe(query: string) {
  return (notify: () => void) => {
    const list = window.matchMedia?.(query)
    list?.addEventListener('change', notify)
    return () => list?.removeEventListener('change', notify)
  }
}

export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    useMemo(() => subscribe(query), [query]),
    () => window.matchMedia?.(query).matches ?? false,
    () => false,
  )
}
