/** The pages of all files as one list of cards: their order, turns and frames. */
import { writeRange } from '../../lib/pageRanges'
import type { Share } from '../../lib/pdfPagePlace'
import type { PageSize } from '../../lib/picturePage'

export type Source = {
  id: string
  file: File
  bytes: Uint8Array
  kind: 'pdf' | 'picture'
  /** Of each page as it is shown, in points. For a picture, its dots. */
  sizes: PageSize[]
  /** Address of the small copy of a picture. */
  thumb?: string
}

export type Sheet = {
  id: string
  source: string
  /** Counted from 0 in its own file. */
  page: number
  /** Quarter turns to the right that the visitor added, 0 to 3. */
  turn: number
  /** What stays in view, when this page has a frame of its own. Shares of the page as it is shown. */
  crop?: Share
}

export const WHOLE: Share = { x: 0, y: 0, w: 1, h: 1 }

export const isWholeFrame = ({ x, y, w, h }: Share) => x + y + (1 - w) + (1 - h) < 0.002

/** Ways to cut a file into several. */
export const SPLIT_KINDS = ['each', 'ranges', 'every', 'size', 'bookmarks'] as const
export type SplitKind = (typeof SPLIT_KINDS)[number]

export const sheetsFor = (source: Source): Sheet[] =>
  source.sizes.map((_, page) => ({ id: `${source.id}.${page}`, source: source.id, page, turn: 0 }))

/** Puts one card before another, or at the end. */
export function moveBefore(sheets: readonly Sheet[], id: string, before: string | null): Sheet[] {
  const card = sheets.find((sheet) => sheet.id === id)
  if (!card || id === before) return [...sheets]
  const rest = sheets.filter((sheet) => sheet !== card)
  const at = before === null ? rest.length : rest.findIndex((sheet) => sheet.id === before)
  rest.splice(at < 0 ? rest.length : at, 0, card)
  return rest
}

/** All pages of a file together, the files in this order. */
export const groupBy = (sheets: readonly Sheet[], sources: readonly { id: string }[]): Sheet[] =>
  sources.flatMap(({ id }) => sheets.filter((sheet) => sheet.source === id))

/** Whether pages of different files are mixed. */
export function isMixed(sheets: readonly Sheet[]): boolean {
  const done = new Set<string>()
  let last = ''
  for (const { source } of sheets) {
    if (source === last) continue
    if (done.has(source)) return true
    done.add(source)
    last = source
  }
  return false
}

/** The pages in `wanted`, counted from 0, get the order they are written in. The others keep their places. */
export function orderPages(sheets: readonly Sheet[], source: string, wanted: readonly number[]): Sheet[] {
  const rank = new Map(wanted.map((page, i) => [page, i]))
  const picked = sheets
    .filter((sheet) => sheet.source === source && rank.has(sheet.page))
    .sort((a, b) => rank.get(a.page)! - rank.get(b.page)!)
  let next = 0
  return sheets.map((sheet) => (sheet.source === source && rank.has(sheet.page) ? picked[next++] : sheet))
}

/** The frame of a page after the page itself was turned to the right. */
export function turnShare({ x, y, w, h }: Share, by: number): Share {
  let share = { x, y, w, h }
  for (let i = 0; i < by; i += 1) share = { x: 1 - share.y - share.h, y: share.x, w: share.h, h: share.w }
  return share
}

export function turnSheets(sheets: readonly Sheet[], ids: ReadonlySet<string>, by: number): Sheet[] {
  const quarter = ((by % 4) + 4) % 4
  return sheets.map((sheet) =>
    ids.has(sheet.id)
      ? {
          ...sheet,
          turn: (sheet.turn + quarter) % 4,
          ...(sheet.crop ? { crop: turnShare(sheet.crop, quarter) } : null),
        }
      : sheet,
  )
}

export const baseOf = (file: File) => file.name.replace(/\.[^.]+$/, '').trim() || 'document'

/** "report-page-07" or "report-pages-1-3", so that files sort in page order. */
export function partName(base: string, pages: readonly number[], count: number): string {
  const width = Math.max(2, String(count).length)
  if (pages.length === 1) return `${base}-page-${String(pages[0] + 1).padStart(width, '0')}`
  const range = writeRange(pages).replace(/\s/g, '')
  return range.length > 24 ? `${base}-pages` : `${base}-pages-${range}`
}

/** Page size after the visitor's turn. */
export const shownSize = ({ sizes }: Source, { page, turn }: Sheet): PageSize => {
  const { w, h } = sizes[page] ?? { w: 595, h: 842 }
  return turn % 2 ? { w: h, h: w } : { w, h }
}
