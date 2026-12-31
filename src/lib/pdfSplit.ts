/** Cuts one PDF into several: at chosen pages, at its bookmarks, or so that every piece stays under a size. */
import type { PDFDocument, PDFObject } from '@cantoo/pdf-lib'
import { applyLook, type Placed } from './pdfArrange'
import type { CarryNotes } from './pdfCarry'
import { loadPdf } from './pdfLoad'
import type { Bookmark } from './pdfOutline'
import { takePages } from './pdfPages'

export type Piece = { pages: Placed[]; bytes: Uint8Array }

type Options = {
  notes?: CarryNotes
  signal?: AbortSignal
  progress?: (done: number, total: number) => void
}

const breathe = () => new Promise((resolve) => setTimeout(resolve, 0))

async function finishPiece(doc: PDFDocument, pages: readonly Placed[]): Promise<Uint8Array> {
  for (const [i, page] of doc.getPages().entries()) await applyLook(page, pages[i])
  return doc.save()
}

/** One new file for each group of pages. A page may be in several of them. */
export async function splitInto(
  bytes: Uint8Array,
  groups: readonly (readonly Placed[])[],
  { notes, signal, progress }: Options = {},
): Promise<Piece[]> {
  const wanted = groups.filter((group) => group.length)
  if (!wanted.length) throw new Error('No pages in that range.')
  const { twinOf } = await import('./pdfObjects')
  const out: Piece[] = []
  type Group = { source: readonly Placed[]; at: number[] }
  // Taking pages uses up the document. Halving it needs far fewer copies than one for every piece.
  const halve = async (doc: PDFDocument, parts: Group[]): Promise<void> => {
    signal?.throwIfAborted()
    if (parts.length === 1) {
      const [{ source, at }] = parts
      const whole = at.length === doc.getPageCount() && at.every((page, i) => page === i)
      out.push({ pages: [...source], bytes: await finishPiece(whole ? doc : await takePages(doc, at), source) })
      progress?.(out.length, wanted.length)
      return breathe().then(() => undefined)
    }
    const middle = Math.ceil(parts.length / 2)
    const spare = twinOf(doc)
    for (const [half, from] of [
      [parts.slice(0, middle), doc],
      [parts.slice(middle), spare],
    ] as const) {
      const needed = [...new Set(half.flatMap(({ at }) => at))].sort((a, b) => a - b)
      const place = new Map(needed.map((page, i) => [page, i]))
      const next = half.map((part) => ({ ...part, at: part.at.map((page) => place.get(page)!) }))
      await halve(needed.length === from.getPageCount() ? from : await takePages(from, needed), next)
    }
  }
  const { doc } = await loadPdf(bytes)
  // Copied once as a whole, which is where signatures end and are counted.
  await halve(
    await takePages(doc, doc.getPageIndices(), notes),
    wanted.map((source) => ({ source, at: source.map(({ page }) => page) })),
  )
  return out
}

/** Roughly how many bytes each object adds to a saved file, and which objects each page needs. */
async function weigh(doc: PDFDocument): Promise<{ needs: Set<PDFObject>[]; size: (object: PDFObject) => number }> {
  const { PDFArray, PDFDict, PDFPageLeaf, PDFPageTree, PDFRef, PDFStream } = await import('@cantoo/pdf-lib')
  const { context } = doc
  // These lead out of the page.
  const away = new Set(['/Parent', '/P', '/Dest', '/A', '/AA', '/IRT', '/Popup', '/StructParent'])
  const sizes = new Map<PDFObject, number>()
  const size = (object: PDFObject) => {
    let known = sizes.get(object)
    if (known === undefined) {
      // Everything but streams is packed when it is saved.
      known =
        object instanceof PDFStream
          ? object.getContentsSize() + object.dict.sizeInBytes() + 60
          : object.sizeInBytes() * 0.35 + 8
      sizes.set(object, known)
    }
    return known
  }
  const needs = doc.getPages().map(({ node }) => {
    const found = new Set<PDFObject>()
    const walk = (value: PDFObject | undefined, depth: number) => {
      if (!value || depth > 80) return
      if (value instanceof PDFRef) {
        const target = context.lookup(value)
        if (!target || found.has(target) || target instanceof PDFPageLeaf || target instanceof PDFPageTree) return
        found.add(target)
        walk(target, depth + 1)
      } else if (value instanceof PDFDict) {
        for (const [key, inner] of value.entries()) if (!away.has(key.asString())) walk(inner, depth + 1)
      } else if (value instanceof PDFArray) for (const inner of value.asArray()) walk(inner, depth + 1)
      else if (value instanceof PDFStream) walk(value.dict, depth + 1)
    }
    found.add(node)
    walk(node, 0)
    walk(node.Resources(), 0)
    return found
  })
  return { needs, size }
}

/** What a file weighs before any page is in it. */
const EMPTY = 1200
/** Good enough to stop looking for one more page that fits. */
const FULL = 0.9
const TRIES = 7

export type SizedPiece = Piece & {
  /** One page alone is larger than the limit, so it could not be cut further. */
  over: boolean
}

/** Files as large as the limit allows, in the order of `pages`. */
export async function splitBySize(
  bytes: Uint8Array,
  pages: readonly Placed[],
  limit: number,
  { notes, signal, progress }: Options = {},
): Promise<SizedPiece[]> {
  if (!pages.length) throw new Error('No pages in that range.')
  const { twinOf } = await import('./pdfObjects')
  const { doc } = await loadPdf(bytes)
  const base = await takePages(doc, doc.getPageIndices(), notes)
  const { needs, size } = await weigh(base)
  const out: SizedPiece[] = []
  let start = 0
  /** How far the guess is off, learned from the pieces made so far. */
  let scale = 1

  const guess = (room: number) => {
    const seen = new Set<PDFObject>()
    let sum = EMPTY
    let count = 0
    for (const { page } of pages.slice(start)) {
      for (const object of needs[page]) {
        if (seen.has(object)) continue
        seen.add(object)
        sum += size(object)
      }
      if (count && sum * scale > room) break
      count += 1
    }
    return count
  }

  while (start < pages.length) {
    const left = pages.length - start
    let fits = 0
    let tooMany = left + 1
    let best: Uint8Array | null = null
    let count = Math.min(left, guess(limit))
    for (let attempt = 0; attempt < TRIES && count > fits && count < tooMany; attempt += 1) {
      signal?.throwIfAborted()
      const chosen = pages.slice(start, start + count)
      const made = await finishPiece(
        await takePages(
          twinOf(base),
          chosen.map(({ page }) => page),
        ),
        chosen,
      )
      await breathe()
      if (made.length <= limit || count === 1) {
        best = made
        fits = count
        if (made.length > limit) break
      } else tooMany = count
      const full = made.length / limit
      if (fits === left || (fits === count && full >= FULL && attempt)) break
      const next = Math.floor(count / Math.max(full, 0.05))
      // Between the largest that fits and the smallest that does not.
      count = Math.min(tooMany - 1, Math.max(fits + 1, next))
    }
    if (!best) {
      // Never got down to a size that fits: one page is always possible.
      const chosen = pages.slice(start, start + 1)
      best = await finishPiece(await takePages(twinOf(base), [chosen[0].page]), chosen)
      fits = 1
    }
    const chosen = pages.slice(start, start + fits)
    const guessed = [...new Set(chosen.flatMap(({ page }) => [...needs[page]]))].reduce(
      (sum, o) => sum + size(o),
      EMPTY,
    )
    scale = Math.min(1.5, Math.max(0.02, best.length / guessed))
    out.push({ pages: chosen, bytes: best, over: best.length > limit })
    start += fits
    progress?.(start, pages.length)
  }
  return out
}

export type Chapter = { title: string; page: number }

/** How many levels of bookmarks lead to pages. */
export function outlineDepth(list: readonly Bookmark[]): number {
  return list.reduce((deep, mark) => {
    const under = outlineDepth(mark.children)
    return Math.max(deep, under ? under + 1 : mark.page === null ? 0 : 1)
  }, 0)
}

/** The bookmarks down to a level, by page. Where several lead to one page, the first gives the name. */
export function chaptersOf(list: readonly Bookmark[], level: number): Chapter[] {
  const found: Chapter[] = []
  const walk = (marks: readonly Bookmark[], depth: number) => {
    for (const mark of marks) {
      if (mark.page !== null) found.push({ title: mark.title, page: mark.page })
      if (depth < level) walk(mark.children, depth + 1)
    }
  }
  walk(list, 1)
  const seen = new Set<number>()
  return found
    .filter(({ page }) => !seen.has(page) && seen.add(page))
    .map((chapter, i) => ({ chapter, i }))
    .sort((a, b) => a.chapter.page - b.chapter.page || a.i - b.i)
    .map(({ chapter }) => chapter)
}

/** The first level that cuts the file into more than one piece. Many files have one entry with everything under it. */
export function usefulLevel(list: readonly Bookmark[]): number {
  const depth = outlineDepth(list)
  for (let level = 1; level < depth; level += 1) if (chaptersOf(list, level).length > 1) return level
  return Math.max(1, depth)
}

/** Every chapter runs up to the next one. Pages before the first get a piece without a name. */
export function chapterParts(chapters: readonly Chapter[], count: number): { title: string; pages: number[] }[] {
  const starts = chapters[0]?.page === 0 ? [...chapters] : [{ title: '', page: 0 }, ...chapters]
  return starts.map(({ title, page }, i) => ({
    title,
    pages: Array.from({ length: (starts[i + 1]?.page ?? count) - page }, (_, k) => page + k),
  }))
}

/** A title as part of a file name, on any system. */
export function titleForFile(title: string): string {
  return title
    .replace(/[\\/:*?"<>|\p{Cc}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80)
    .replace(/[. ]+$/, '')
}
