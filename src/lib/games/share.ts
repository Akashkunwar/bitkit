/** The text behind "Copy result": a title, how it went, an optional emoji grid, and the game's address. */

export type ShareText = {
  /** Game name as shown on the page. */
  title: string
  /** Level, mode or date, joined to the title. */
  mode?: string
  /** One or more short lines on how it went. */
  lines: (string | null | undefined | false)[]
  /** Rows of emoji, already joined. */
  grid?: string[]
  url?: string
}

export function shareText({ title, mode, lines, grid, url }: ShareText): string {
  const head = mode ? `${title} · ${mode}` : title
  const body = lines.filter((line): line is string => !!line && !!line.trim())
  const parts = [[head, ...body].join('\n')]
  if (grid?.length) parts.push(grid.join('\n'))
  if (url) parts.push(url)
  return parts.join('\n\n')
}

const FULL = '\u{1F7E9}'
const EMPTY = '\u2B1C'

/** Ten squares showing how much of something was done, such as pegs cleared or levels reached. */
export function shareBar(done: number, total: number): string {
  const filled = total > 0 ? Math.max(0, Math.min(10, Math.round((done / total) * 10))) : 0
  return FULL.repeat(filled) + EMPTY.repeat(10 - filled)
}

/** Turns rows of cells into rows of emoji through a lookup; unknown cells become a blank square. */
export function shareGrid<T extends string | number>(rows: T[][], look: Partial<Record<T, string>>): string[] {
  return rows.map((row) => row.map((cell) => look[cell] ?? EMPTY).join(''))
}
