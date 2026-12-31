/** How pictures share pages. Units are points, from the lower left corner. */
import { pageFor, type Orientation, type PageSize, type Rect } from './pageLayout'

export type PerPage = 1 | 2 | 4 | 6
export const PER_PAGE: readonly PerPage[] = [1, 2, 4, 6]

/** The size of ID, bank and licence cards. */
export const CARD = { long: 242.65, short: 153.01 }

/** Space between two pictures on a page. */
export const GAP = 14

type Size = { width: number; height: number }

export type Sheet = Size & { cells: Rect[] }

function cellsOn(page: Size, perPage: PerPage, margin: number): Rect[] {
  const wide = page.width > page.height
  const across = perPage === 1 ? 1 : perPage === 2 ? (wide ? 2 : 1) : perPage === 4 ? 2 : wide ? 3 : 2
  const down = perPage / across
  const width = (page.width - margin * 2 - GAP * (across - 1)) / across
  const height = (page.height - margin * 2 - GAP * (down - 1)) / down
  return Array.from({ length: perPage }, (_, i) => ({
    x: margin + (i % across) * (width + GAP),
    y: page.height - margin - height - Math.floor(i / across) * (height + GAP),
    width,
    height,
  }))
}

/** The share of the cells that whole pictures would fill. */
const filled = (cells: Rect[], pictures: readonly Size[]) =>
  pictures.reduce((sum, { width, height }, i) => {
    const scale = Math.min(cells[i].width / width, cells[i].height / height)
    return sum + width * height * scale * scale
  }, 0)

/** One page for up to `perPage` pictures. `auto` takes the way round that shows them largest. */
export function sheetFor(
  pictures: readonly Size[],
  {
    pageSize,
    orientation,
    margin,
    perPage,
  }: { pageSize: PageSize; orientation: Orientation; margin: number; perPage: PerPage },
): Sheet {
  if (perPage === 1) {
    const page = pageFor(pictures[0].width, pictures[0].height, pageSize, orientation, margin)
    return { ...page, cells: cellsOn(page, 1, margin) }
  }
  // Pages shaped like the picture make no sense for several of them.
  const paper = pageSize === 'fit' ? 'a4' : pageSize
  const [upright, flat] = (['portrait', 'landscape'] as const).map((way) => {
    const page = pageFor(1, 1, paper, way, margin)
    return { ...page, cells: cellsOn(page, perPage, margin) }
  })
  if (orientation !== 'auto') return orientation === 'portrait' ? upright : flat
  return filled(flat.cells, pictures) > filled(upright.cells, pictures) * 1.02 ? flat : upright
}

/** The middle of a cell, as large as a real card lying the same way as the picture. */
export function cardCell(cell: Rect, picture: Size): Rect {
  const flat = picture.width >= picture.height
  const width = Math.min(cell.width, flat ? CARD.long : CARD.short)
  const height = Math.min(cell.height, flat ? CARD.short : CARD.long)
  return { x: cell.x + (cell.width - width) / 2, y: cell.y + (cell.height - height) / 2, width, height }
}

/** Groups pictures that follow each other. A PDF in between always starts afresh. */
export function groupSheets<T>(items: readonly T[], isPicture: (item: T) => boolean, perPage: PerPage): T[][] {
  const groups: T[][] = []
  let open = false
  for (const item of items) {
    const picture = isPicture(item)
    const last = groups.at(-1)
    if (picture && open && last && last.length < perPage) last.push(item)
    else groups.push([item])
    open = picture
  }
  return groups
}
