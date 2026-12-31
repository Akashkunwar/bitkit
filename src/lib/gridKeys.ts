import type { KeyboardEvent } from 'react'

type Box = { left: number; top: number; width: number; height: number }

const ARROWS = ['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'] as const
type Arrow = (typeof ARROWS)[number]

/**
 * Where an arrow key goes from one item of a grid, by where the items are on
 * screen, so it is right for any number of columns. -1 means off the top, and
 * the same index means there is nothing further that way.
 */
export function nextInGrid(boxes: Box[], from: number, key: Arrow): number {
  const at = boxes[from]
  if (!at) return from
  if (key === 'ArrowLeft') return Math.max(0, from - 1)
  if (key === 'ArrowRight') return Math.min(boxes.length - 1, from + 1)
  const middle = (box: Box) => box.left + box.width / 2
  const down = key === 'ArrowDown'
  const rows = boxes
    .map((box, index) => ({
      index,
      gap: down ? box.top - at.top : at.top - box.top,
      aside: Math.abs(middle(box) - middle(at)),
    }))
    .filter((row) => row.gap > at.height / 2)
  if (!rows.length) return down ? from : -1
  const nearest = Math.min(...rows.map((row) => row.gap))
  return rows
    .filter((row) => row.gap < nearest + at.height / 2)
    .reduce((best, row) => (row.aside < best.aside ? row : best)).index
}

/** Moves the focus through the links in a list of results. `above` is where the first row leads up to. */
export function arrowThrough(
  event: KeyboardEvent<HTMLElement>,
  selector: string,
  above: () => HTMLElement | null,
): void {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
  const key = ARROWS.find((arrow) => arrow === event.key)
  if (!key) return
  const items = [...event.currentTarget.querySelectorAll<HTMLElement>(selector)]
  const from = items.indexOf(event.target as HTMLElement)
  if (from < 0) return
  event.preventDefault()
  const next = nextInGrid(
    items.map((item) => item.getBoundingClientRect()),
    from,
    key,
  )
  const target = next < 0 ? above() : items[next]
  target?.focus()
}
