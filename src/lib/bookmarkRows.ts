/** Bookmarks as a list of rows with a depth, which is easier to edit than a tree. */
import { plainDigits } from './digits'
import type { Bookmark } from './pdfOutline'

export type Row = {
  id: string
  title: string
  /** As typed, counted from 1. Empty for a heading that leads nowhere, or for a web address. */
  page: string
  depth: number
  /** What the file said about it. Its exact place on the page counts only while the page is the same. */
  origin?: Omit<Bookmark, 'children' | 'title'>
}

export const MAX_DEPTH = 8

export const newRow = (title: string, page: string, depth = 0, origin?: Row['origin']): Row => ({
  id: crypto.randomUUID(),
  title,
  page,
  depth,
  origin,
})

export function rowsOf(marks: Bookmark[], depth = 0): Row[] {
  return marks.flatMap(({ children, title, ...origin }) => [
    newRow(title, origin.page === null ? '' : String(origin.page + 1), Math.min(depth, MAX_DEPTH), origin),
    ...rowsOf(children, depth + 1),
  ])
}

/** The page a row leads to, counted from 0. Null when it leads nowhere, undefined when what was typed is no page. */
export function pageOf(row: Row, pages: number): number | null | undefined {
  const typed = plainDigits(row.page).trim()
  if (!typed) return null
  const page = /^\d+$/.test(typed) ? Number(typed) : 0
  return page >= 1 && page <= pages ? page - 1 : undefined
}

export function treeOf(rows: Row[], pages: number, untitled: string): Bookmark[] {
  const top: Bookmark[] = []
  const path: { depth: number; children: Bookmark[] }[] = [{ depth: -1, children: top }]
  for (const row of rows) {
    const page = pageOf(row, pages) ?? null
    const { origin } = row
    const mark: Bookmark = {
      open: row.depth === 0 && !origin ? false : (origin?.open ?? false),
      bold: origin?.bold,
      italic: origin?.italic,
      colour: origin?.colour,
      title: row.title.replace(/\s+/g, ' ').trim() || untitled,
      page,
      view: page !== null && origin?.page === page ? origin.view : undefined,
      url: page === null ? origin?.url : undefined,
      children: [],
    }
    while (path[path.length - 1].depth >= row.depth) path.pop()
    path[path.length - 1].children.push(mark)
    path.push({ depth: row.depth, children: mark.children })
  }
  return top
}

/** The place just after a row and everything under it. */
export function endOf(rows: Row[], index: number): number {
  let end = index + 1
  while (end < rows.length && rows[end].depth > rows[index].depth) end += 1
  return end
}

/** Puts a row, with those under it, one level deeper or higher. Gives back the same list when that cannot be. */
export function shift(rows: Row[], index: number, by: 1 | -1): Row[] {
  const { depth } = rows[index]
  if (by > 0 && (!index || depth > rows[index - 1].depth || depth >= MAX_DEPTH)) return rows
  if (by < 0 && !depth) return rows
  const end = endOf(rows, index)
  return rows.map((row, i) => (i >= index && i < end ? { ...row, depth: Math.min(MAX_DEPTH, row.depth + by) } : row))
}

/** Swaps a row, with those under it, with its neighbour on the same level. */
export function move(rows: Row[], index: number, by: 1 | -1): Row[] {
  const { depth } = rows[index]
  const end = endOf(rows, index)
  if (by > 0) {
    if (end >= rows.length || rows[end].depth < depth) return rows
    const next = endOf(rows, end)
    return [...rows.slice(0, index), ...rows.slice(end, next), ...rows.slice(index, end), ...rows.slice(next)]
  }
  let before = index - 1
  while (before >= 0 && rows[before].depth > depth) before -= 1
  if (before < 0 || rows[before].depth < depth) return rows
  return [...rows.slice(0, before), ...rows.slice(index, end), ...rows.slice(before, index), ...rows.slice(end)]
}

/** Takes one row out. Those under it move up a level and stay. */
export function takeOut(rows: Row[], index: number): Row[] {
  const end = endOf(rows, index)
  return rows.flatMap((row, i) =>
    i === index ? [] : i > index && i < end ? [{ ...row, depth: row.depth - 1 }] : [row],
  )
}

/**
 * A typed or pasted list of contents: one entry on each line, its page at the
 * end, spaces or tabs in front for the level. "2.1 Method" goes under "2" even
 * without spaces.
 */
export function rowsFromText(text: string): Row[] {
  const lines = text.split(/\r\n?|\n/).filter((line) => line.trim())
  const indents = lines.map((line) => /^\s*/.exec(line)![0].replace(/\t/g, '    ').length)
  const steps = [...new Set(indents)].sort((a, b) => a - b)
  const flat = steps.length === 1
  const rows: Row[] = []
  lines.forEach((line, i) => {
    const found = /^(.*?)(?:[\s.·…_-]+|\t)(\p{Nd}+)\s*$/u.exec(line.trim())
    const title = (found ? found[1] : line).trim()
    const numbered = flat ? /^\p{Nd}+((?:\.\p{Nd}+)*)\.?\s/u.exec(title) : null
    const wanted = numbered ? numbered[1].split('.').length - 1 : steps.indexOf(indents[i])
    const before = rows[rows.length - 1]
    rows.push(
      newRow(title, found ? plainDigits(found[2]) : '', Math.min(wanted, before ? before.depth + 1 : 0, MAX_DEPTH)),
    )
  })
  return rows
}

export const textOfRows = (rows: Row[]) =>
  rows.map(({ title, page, depth }) => `${'    '.repeat(depth)}${title}${page ? `\t${page}` : ''}`).join('\n')
