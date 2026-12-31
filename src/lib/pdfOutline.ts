/**
 * The bookmarks of a PDF, as a plain tree that a tool can show, change and
 * write into the same file or another one.
 */
import {
  PDFArray,
  PDFDict,
  PDFHexString,
  PDFName,
  PDFNull,
  PDFNumber,
  PDFRef,
  PDFString,
  type PDFDocument,
  type PDFObject,
  type PDFPage,
} from '@cantoo/pdf-lib'
import { namedPlaces, placeName } from './pdfLinks'
import type { CarryNotes } from './pdfCarry'
import { loadPdf } from './pdfLoad'
import { N, dictAt, nameAt, numberAt, numbersAt, saveClean, textAt } from './pdfObjects'
import { openForChange } from './pdfPages'

/** How the page is shown after the jump, such as ['XYZ', 0, 700, null]. */
export type View = (string | number | null)[]

export type Bookmark = {
  title: string
  /** Counted from 0. Null when it leads nowhere, or to a web address. */
  page: number | null
  view?: View
  url?: string
  bold?: boolean
  italic?: boolean
  colour?: [number, number, number]
  /** Whether the entries under it are shown at first. */
  open: boolean
  children: Bookmark[]
}

/** No real file comes near this. A damaged one can loop for ever. */
const MOST = 50_000

export function readOutline(doc: PDFDocument): Bookmark[] {
  const { context, catalog } = doc
  const root = dictAt(context, catalog.get(N('Outlines')))
  if (!root) return []
  const numbers = new Map<PDFObject, number>()
  doc.getPages().forEach((page, index) => {
    // A page can be listed twice. The first place is the one readers go to.
    if (!numbers.has(page.ref)) numbers.set(page.ref, index)
  })
  let places: Map<string, PDFObject> | null = null
  const seen = new Set<PDFDict>()

  const placeOf = (item: PDFDict): Pick<Bookmark, 'page' | 'view' | 'url'> => {
    const action = dictAt(context, item.get(N('A')))
    const kind = action && nameAt(context, action.get(N('S')))
    if (kind === 'URI') {
      const url = textAt(context, action!.get(N('URI')))
      return url ? { page: null, url } : { page: null }
    }
    const written = kind === 'GoTo' ? action!.get(N('D')) : item.get(N('Dest'))
    let place = written && context.lookup(written)
    const key = placeName(place)
    if (key !== null) {
      const named = (places ??= namedPlaces(doc)).get(key)
      place = named && context.lookup(named)
    }
    if (place instanceof PDFDict) place = context.lookup(place.get(N('D')))
    if (!(place instanceof PDFArray) || !place.size()) return { page: null }
    const [target, ...rest] = place.asArray()
    const number = target instanceof PDFNumber ? target.asNumber() : numbers.get(target)
    if (number === undefined || number < 0 || number >= doc.getPageCount()) return { page: null }
    const view = rest.map((part) => {
      const value = context.lookup(part)
      if (value instanceof PDFName) return value.decodeText()
      return value instanceof PDFNumber ? value.asNumber() : null
    })
    return { page: number, view }
  }

  const level = (first: PDFObject | undefined, depth: number): Bookmark[] => {
    const out: Bookmark[] = []
    let item = dictAt(context, first)
    while (item && !seen.has(item) && seen.size < MOST && depth < 60) {
      seen.add(item)
      const flags = numberAt(context, item.get(N('F'))) ?? 0
      const colour = numbersAt(context, item.get(N('C')))
      const children = level(item.get(N('First')), depth + 1)
      out.push({
        title: (textAt(context, item.get(N('Title'))) ?? '').replace(/\s+/g, ' ').trim(),
        ...placeOf(item),
        ...(flags & 2 ? { bold: true } : {}),
        ...(flags & 1 ? { italic: true } : {}),
        ...(colour?.length === 3 && colour.some(Boolean) ? { colour: colour as [number, number, number] } : {}),
        open: (numberAt(context, item.get(N('Count'))) ?? 0) > 0,
        children,
      })
      item = dictAt(context, item.get(N('Next')))
    }
    return out
  }
  return level(root.get(N('First')), 0)
}

/** Only the entries that lead to a page which is still there. What was under a dropped one moves up in its place. */
export function keepBookmarks(list: Bookmark[], pageFor: (page: number) => number | null | undefined): Bookmark[] {
  return list.flatMap((mark) => {
    const children = keepBookmarks(mark.children, pageFor)
    if (mark.page === null) return mark.url || children.length ? [{ ...mark, children }] : []
    const page = pageFor(mark.page)
    return typeof page === 'number' ? [{ ...mark, page, children }] : children
  })
}

export function countBookmarks(list: Bookmark[]): number {
  return list.reduce((sum, mark) => sum + 1 + countBookmarks(mark.children), 0)
}

/** Written text ends at a bracket, so brackets and backslashes are written the way addresses allow. */
const plainAddress = (url: string) =>
  url.replace(/[()\\]/g, (sign) => `%${sign.charCodeAt(0).toString(16).toUpperCase()}`)

/** Replaces the bookmarks of a file. An empty list takes them away. */
export function writeOutline(doc: PDFDocument, list: Bookmark[], pages: PDFPage[] = doc.getPages()): void {
  const { context, catalog } = doc
  dropOutline(doc)
  if (!list.length) return
  const root = context.obj({ Type: 'Outlines' })
  const rootRef = context.register(root)

  /** Gives back how many entries are in view when this level is. */
  const write = (marks: Bookmark[], parent: PDFDict, parentRef: PDFRef): number => {
    const refs = marks.map(() => context.nextRef())
    let shown = 0
    marks.forEach((mark, i) => {
      const item = context.obj({ Title: PDFHexString.fromText(mark.title || ' ') })
      item.set(N('Parent'), parentRef)
      if (i) item.set(N('Prev'), refs[i - 1])
      if (i < marks.length - 1) item.set(N('Next'), refs[i + 1])
      if (mark.url) {
        item.set(N('A'), context.obj({ S: 'URI', URI: PDFString.of(plainAddress(mark.url)) }))
      } else if (mark.page !== null && pages[mark.page]) {
        const place = context.obj([pages[mark.page].ref])
        const view = mark.view?.length ? mark.view : ['XYZ', null, null, null]
        for (const part of view) {
          place.push(part === null ? PDFNull : typeof part === 'number' ? PDFNumber.of(part) : N(part))
        }
        item.set(N('Dest'), place)
      }
      const flags = (mark.italic ? 1 : 0) | (mark.bold ? 2 : 0)
      if (flags) item.set(N('F'), PDFNumber.of(flags))
      if (mark.colour) item.set(N('C'), context.obj(mark.colour))
      context.assign(refs[i], item)
      shown += 1
      if (!mark.children.length) return
      const under = write(mark.children, item, refs[i])
      item.set(N('Count'), PDFNumber.of(mark.open ? under : -under))
      if (mark.open) shown += under
    })
    parent.set(N('First'), refs[0])
    parent.set(N('Last'), refs[refs.length - 1])
    return shown
  }
  root.set(N('Count'), PDFNumber.of(write(list, root, rootRef)))
  catalog.set(N('Outlines'), rootRef)
}

/** Takes the old entries out of the file, not only out of sight. */
function dropOutline(doc: PDFDocument): void {
  const { context, catalog } = doc
  const waiting = [catalog.get(N('Outlines'))]
  const seen = new Set<PDFObject>()
  while (waiting.length) {
    const value = waiting.pop()
    const item = dictAt(context, value)
    if (!item || seen.has(item)) continue
    seen.add(item)
    waiting.push(item.get(N('First')), item.get(N('Next')))
    if (value instanceof PDFRef) context.delete(value)
  }
  catalog.delete(N('Outlines'))
}

/** Whether readers should open the file with the bookmarks in view. */
export function showOutlineFirst(doc: PDFDocument, on: boolean): void {
  const key = N('PageMode')
  if (on) doc.catalog.set(key, N('UseOutlines'))
  else if (nameAt(doc.context, doc.catalog.get(key)) === 'UseOutlines') doc.catalog.delete(key)
}

/** The bookmarks of a file, and what is needed to edit them. */
export async function readBookmarks(bytes: Uint8Array): Promise<{ list: Bookmark[]; pages: number; first: boolean }> {
  const { doc } = await loadPdf(bytes, false)
  const first = nameAt(doc.context, doc.catalog.get(N('PageMode'))) === 'UseOutlines'
  return { list: readOutline(doc), pages: doc.getPageCount(), first }
}

/** The same file with other bookmarks. `first` opens the list next to the pages. */
export async function saveBookmarks(
  bytes: Uint8Array,
  list: Bookmark[],
  first: boolean,
  notes?: CarryNotes,
): Promise<Uint8Array> {
  const doc = await openForChange(bytes, notes, false)
  writeOutline(doc, list)
  showOutlineFirst(doc, first && list.length > 0)
  return saveClean(doc)
}
