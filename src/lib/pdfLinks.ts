/**
 * Links and comments inside a PDF, and links between its pages.
 *
 * A link to a page points at the page object itself. When pages are copied to
 * a new file, pdf-lib follows it and copies that page a second time, where
 * nobody sees it, and the link then leads there. So links are first cut loose,
 * with a note of the page they went to, and tied to the right page afterwards.
 */
import {
  PDFArray,
  PDFDict,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFRef,
  PDFString,
  type PDFDocument,
  type PDFObject,
  type PDFPage,
} from '@cantoo/pdf-lib'
import type { Point } from './pdfEdit'

const name = (value: string) => PDFName.of(value)
/** Holds the place a loose link led to: the page by its number, then the rest of the place. */
const LOOSE = name('BitKitPlace')

type Rect = { x: number; y: number; width: number; height: number }

/** The key of a named place, written as a name or as text. */
export const placeName = (value: PDFObject | undefined): string | null =>
  value instanceof PDFName || value instanceof PDFString || value instanceof PDFHexString ? value.decodeText() : null

/** Every named place in the file. */
export function namedPlaces(doc: PDFDocument): Map<string, PDFObject> {
  const found = new Map<string, PDFObject>()
  const old = doc.context.lookup(doc.catalog.get(name('Dests')))
  if (old instanceof PDFDict) for (const [key, value] of old.entries()) found.set(key.decodeText(), value)
  const names = doc.context.lookup(doc.catalog.get(name('Names')))
  const waiting = names instanceof PDFDict ? [names.get(name('Dests'))] : []
  const seen = new Set<PDFObject>()
  while (waiting.length) {
    const node = doc.context.lookup(waiting.pop())
    if (!(node instanceof PDFDict) || seen.has(node)) continue
    seen.add(node)
    const kids = doc.context.lookup(node.get(name('Kids')))
    if (kids instanceof PDFArray) waiting.push(...kids.asArray())
    const list = doc.context.lookup(node.get(name('Names')))
    if (!(list instanceof PDFArray)) continue
    for (let i = 0; i + 1 < list.size(); i += 2) {
      const key = placeName(doc.context.lookup(list.get(i)))
      if (key !== null) found.set(key, list.get(i + 1))
    }
  }
  return found
}

function annotationsOf(page: PDFPage): PDFDict[] {
  const { context } = page.doc
  const list = context.lookup(page.node.get(name('Annots')))
  if (!(list instanceof PDFArray)) return []
  return list.asArray().flatMap((entry) => {
    const note = context.lookup(entry)
    return note instanceof PDFDict ? [note] : []
  })
}

/** Cuts the links between pages of a file loose. Do this right before its pages are copied. */
export function loosenPageLinks(doc: PDFDocument): void {
  const pages = doc.getPages()
  const numbers = new Map<PDFObject, number>()
  pages.forEach((page, index) => numbers.set(page.ref, index).set(page.node, index))
  let places: Map<string, PDFObject> | null = null
  const look = (value: PDFObject | undefined) => (value ? doc.context.lookup(value) : undefined)

  for (const note of new Set(pages.flatMap(annotationsOf))) {
    note.delete(name('P'))
    const action = look(note.get(name('A')))
    const goes = action instanceof PDFDict && look(action.get(name('S'))) === name('GoTo')
    let place = look(goes ? action.get(name('D')) : note.get(name('Dest')))
    const key = placeName(place)
    if (key !== null) place = look((places ??= namedPlaces(doc)).get(key))
    if (place instanceof PDFDict) place = look(place.get(name('D')))
    if (!(place instanceof PDFArray) || !place.size()) continue
    const [target, ...rest] = place.asArray()
    const number = numbers.get(target) ?? numbers.get(look(target)!)
    // Not one of the listed pages. Left alone it would only bring a hidden page along.
    if (number === undefined) {
      if (!(target instanceof PDFRef)) continue
    } else {
      const loose = doc.context.obj([number])
      for (const part of rest) loose.push(look(part) ?? part)
      note.set(LOOSE, loose)
    }
    if (goes) note.delete(name('A'))
    note.delete(name('Dest'))
  }
}

/** Ties loose links to the pages they are about. Links to a page that is no longer there are taken out. */
export function tieLinks(pages: PDFPage[], pageFor: (number: number) => PDFPage | undefined): void {
  for (const page of pages) {
    const { context } = page.doc
    const list = context.lookup(page.node.get(name('Annots')))
    if (!(list instanceof PDFArray)) continue
    for (let i = list.size() - 1; i >= 0; i -= 1) {
      const note = context.lookup(list.get(i))
      const loose = note instanceof PDFDict ? context.lookup(note.get(LOOSE)) : null
      if (!(note instanceof PDFDict) || !(loose instanceof PDFArray)) continue
      const [number, ...rest] = loose.asArray()
      const target = number instanceof PDFNumber ? pageFor(number.asNumber()) : undefined
      if (!target) {
        list.remove(i)
        continue
      }
      note.delete(LOOSE)
      const place = context.obj([target.ref])
      for (const part of rest) place.push(part)
      note.set(name('Dest'), place)
    }
  }
}

/** Copies of one page share a single list of links, so something added to one would show on all. */
export function ownAnnotations(page: PDFPage): void {
  const list = page.doc.context.lookup(page.node.get(name('Annots')))
  if (list instanceof PDFArray) page.node.set(name('Annots'), list.clone(page.doc.context))
}

const corners = ({ x, y, width, height }: Rect) => [x, y, x + width, y + height]

/** Makes part of a page open a web address, or a place on another page. */
export function addLink(page: PDFPage, area: Rect, to: string | { page: PDFPage; at: Point }): void {
  const { context } = page.doc
  const link = context.obj({ Type: 'Annot', Subtype: 'Link', Rect: corners(area), Border: [0, 0, 0], F: 4 })
  if (typeof to === 'string') {
    // The text ends at a bracket, so brackets and backslashes are written the way addresses allow.
    const uri = to.replace(/[()\\]/g, (sign) => `%${sign.charCodeAt(0).toString(16).toUpperCase()}`)
    link.set(name('A'), context.obj({ Type: 'Action', S: 'URI', URI: PDFString.of(uri) }))
  } else {
    link.set(name('Dest'), context.obj([to.page.ref, 'XYZ', to.at.x, to.at.y, null]))
  }
  page.node.addAnnot(context.register(link))
}

type Colour = { red: number; green: number; blue: number }

/** The speech bubble of a comment, on a square of 20 by 20 counted from its bottom left corner. */
const BUBBLE = '3 7 m 3 17.5 l 17 17.5 l 17 7 l 10 7 l 6 3 l 6 7 l h'
const BUBBLE_LINES = '6 14 m 14 14 l 6 10.7 m 12 10.7 l'

/**
 * A comment that opens when its sign on the page is pressed. The sign is drawn
 * here because some readers show nothing without it. `turn` is how far the page
 * is turned, so that the sign stands upright on it.
 */
export function addComment(page: PDFPage, area: Rect, text: string, colour: Colour, turn: number): void {
  const { context } = page.doc
  const { red, green, blue } = colour
  const paint = [red, green, blue].map((part) => part.toFixed(3)).join(' ')
  const ink = 0.299 * red + 0.587 * green + 0.114 * blue > 0.6 ? 0.15 : 1
  const matrix = {
    0: [1, 0, 0, 1, 0, 0],
    90: [0, 1, -1, 0, 20, 0],
    180: [-1, 0, 0, -1, 20, 20],
    270: [0, -1, 1, 0, 0, 20],
  }
  const sign = context.stream(
    `${paint} rg 0.25 0.25 0.25 RG 0.8 w 1 j ${BUBBLE} B ${ink} G 1.2 w 1 J ${BUBBLE_LINES} S`,
    {
      Type: 'XObject',
      Subtype: 'Form',
      BBox: [0, 0, 20, 20],
      Matrix: matrix[turn as keyof typeof matrix] ?? matrix[0],
    },
  )
  const note = context.obj({
    Type: 'Annot',
    Subtype: 'Text',
    Rect: corners(area),
    Contents: PDFHexString.fromText(text),
    M: PDFString.fromDate(new Date()),
    C: [red, green, blue],
    Name: 'Comment',
    // Shown, but not printed: on paper nobody could open it.
    F: 0,
    AP: { N: context.register(sign) },
  })
  const ref = context.register(note)
  // Where readers that keep a separate window for the words will open it.
  const popup = context.obj({
    Type: 'Annot',
    Subtype: 'Popup',
    Rect: [area.x + area.width, area.y - 100, area.x + area.width + 200, area.y + area.height],
    Parent: ref,
    Open: false,
  })
  const popupRef = context.register(popup)
  note.set(name('Popup'), popupRef)
  page.node.addAnnot(ref)
  page.node.addAnnot(popupRef)
}
