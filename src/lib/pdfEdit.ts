import type { PDFDocument, PDFObject, PDFPage, RGB } from '@cantoo/pdf-lib'
import { loadPdfLib } from './pdfLib'
import { embedUnicodeFont, needsUnicodeFont } from './pdfFonts'
import { linkAddress } from './linkAddress'
import { loadPdf } from './pdfLoad'
import { arrowHead, boxOf, covers, NOTE_SIZE } from './pdfMarks'
import type { TextEdit } from './pdfTextEdit'

export type Point = { x: number; y: number }
export type Quarter = 0 | 90 | 180 | 270

export type PenAnnotation = { id: string; kind: 'pen'; points: Point[]; color: string; width: number }
export type TextAnnotation = {
  id: string
  kind: 'text'
  x: number
  y: number
  text: string
  size: number
  color: string
  /** Clockwise turn on screen around x, y, set when the page is rotated under it. */
  turn?: Quarter
}
type RectBase = { id: string; x: number; y: number; w: number; h: number; color: string; opacity: number }
export type WhiteoutAnnotation = RectBase & { kind: 'whiteout' }
export type HighlightAnnotation = RectBase & { kind: 'highlight' }
export type RedactAnnotation = RectBase & { kind: 'redact' }
export type RectAnnotation = WhiteoutAnnotation | HighlightAnnotation | RedactAnnotation
export type ImageAnnotation = {
  id: string
  kind: 'image'
  x: number
  y: number
  w: number
  h: number
  dataUrl: string
  turn?: Quarter
}

export type LineStyle = 'line' | 'arrow' | 'underline' | 'strike'
/** One straight line, or one for every row of words an underline runs under. */
export type LineAnnotation = {
  id: string
  kind: 'line'
  style: LineStyle
  lines: [Point, Point][]
  color: string
  width: number
}
export type ShapeAnnotation = {
  id: string
  kind: 'shape'
  shape: 'box' | 'oval'
  x: number
  y: number
  w: number
  h: number
  color: string
  width: number
  fill?: string
}

/** A part of the page that opens a web address, as typed, or another page of the file. */
export type LinkAnnotation = {
  id: string
  kind: 'link'
  x: number
  y: number
  w: number
  h: number
  url: string
  /** The page to open, by its id. `url` counts when it is not set. */
  page?: string
}
/** A comment that readers open by pressing its sign. */
export type NoteAnnotation = { id: string; kind: 'note'; x: number; y: number; text: string; color: string }

export type Annotation =
  | PenAnnotation
  | TextAnnotation
  | RectAnnotation
  | ImageAnnotation
  | LineAnnotation
  | ShapeAnnotation
  | LinkAnnotation
  | NoteAnnotation

export type PageState = {
  id: string
  /** Index of this page in the source document. */
  sourceIndex: number
  /** Extra user rotation in degrees, on top of the page's own /Rotate. */
  rotation: Quarter
  annotations: Annotation[]
  /** Changes to words that were already on the page. The same array is never changed in place. */
  edits?: TextEdit[]
}

let seq = 0
export function annotationId(): string {
  seq += 1
  return `a${Date.now().toString(36)}${seq}`
}

/** The same as pdf-lib's own `rgb`, without having to fetch the library for it. */
function rgb(red: number, green: number, blue: number): RGB {
  return { type: 'RGB' as RGB['type'], red, green, blue }
}

export function hexToRgb(hex: string): RGB {
  const raw = hex.trim().replace('#', '')
  const m =
    raw.length === 3
      ? raw
          .split('')
          .map((c) => c + c)
          .join('')
      : raw
  if (!/^[0-9a-fA-F]{6}$/.test(m)) return rgb(0, 0, 0)
  return rgb(parseInt(m.slice(0, 2), 16) / 255, parseInt(m.slice(2, 4), 16) / 255, parseInt(m.slice(4, 6), 16) / 255)
}

/**
 * Map a point in rendered-view coordinates (origin top-left, y down, measured in
 * PDF points at the *rotated* orientation) to native PDF coordinates (origin
 * bottom-left, y up, unrotated page).
 */
export function viewToPdf(rotation: number, pageW: number, pageH: number, v: Point): Point {
  switch (((rotation % 360) + 360) % 360) {
    case 90:
      return { x: v.y, y: v.x }
    case 180:
      return { x: pageW - v.x, y: v.y }
    case 270:
      return { x: pageW - v.y, y: pageH - v.x }
    default:
      return { x: v.x, y: pageH - v.y }
  }
}

/** A point `dx`, `dy` from the mark's own top-left corner, in view coordinates. */
function withinMark(mark: { x: number; y: number; turn?: Quarter }, dx: number, dy: number): Point {
  switch (mark.turn) {
    case 90:
      return { x: mark.x - dy, y: mark.y + dx }
    case 180:
      return { x: mark.x - dx, y: mark.y - dy }
    case 270:
      return { x: mark.x + dy, y: mark.y - dx }
    default:
      return { x: mark.x + dx, y: mark.y + dy }
  }
}

/** Where a mark ends up when its page turns 90° clockwise. `viewHeight` is the shown height before the turn. */
export function turnAnnotation(ann: Annotation, viewHeight: number): Annotation {
  const turned = (p: Point): Point => ({ x: viewHeight - p.y, y: p.x })
  if (ann.kind === 'pen') return { ...ann, points: ann.points.map(turned) }
  if (ann.kind === 'line') return { ...ann, lines: ann.lines.map(([from, to]) => [turned(from), turned(to)]) }
  if (ann.kind === 'text' || ann.kind === 'image') {
    return { ...ann, ...turned(ann), turn: (((ann.turn ?? 0) + 90) % 360) as Quarter }
  }
  // The sign of a comment stays upright.
  if (ann.kind === 'note') return { ...ann, ...turned({ x: ann.x, y: ann.y + NOTE_SIZE }) }
  return { ...ann, ...turned({ x: ann.x, y: ann.y + ann.h }), w: ann.h, h: ann.w }
}

export function hasRedaction(page: PageState): boolean {
  return page.annotations.some((ann) => ann.kind === 'redact')
}

/** True when the page would be saved exactly as it came. */
export function pagesUntouched(pages: PageState[], sourceCount: number): boolean {
  return (
    pages.length === sourceCount &&
    pages.every(
      (page, index) => page.sourceIndex === index && !page.rotation && !page.annotations.length && !page.edits?.length,
    )
  )
}

/** Numbers of pages with no black boxes that repeat a page which has some, so the words are still there to read. */
export function readableCopies(pages: PageState[]): number[] {
  const marked = new Set(pages.filter(hasRedaction).map((page) => page.sourceIndex))
  return pages.flatMap((page, index) => (marked.has(page.sourceIndex) && !hasRedaction(page) ? [index + 1] : []))
}

/** The first link that leads nowhere: no address yet, one that is not an address, or a page that was deleted. */
export function brokenLink(pages: PageState[]): { page: PageState; link: LinkAnnotation; gone: boolean } | null {
  const known = new Set(pages.map((page) => page.id))
  for (const page of pages) {
    for (const link of page.annotations) {
      if (link.kind !== 'link') continue
      const gone = link.page !== undefined && !known.has(link.page)
      if (gone || (link.page === undefined && !linkAddress(link.url))) return { page, link, gone }
    }
  }
  return null
}

/** Every added text that Helvetica has no letters for, such as Hindi. */
export function lettersBeyondLatin(pages: PageState[]): string[] {
  const texts = pages.flatMap((page) => page.annotations).flatMap((ann) => (ann.kind === 'text' ? [ann.text] : []))
  return [...new Set(texts.filter(needsUnicodeFont))]
}

/** A page as a flat picture. Width and height are in PDF points, the way the page is shown. */
export type PagePicture = { bytes: Uint8Array; type: 'png' | 'jpeg'; width: number; height: number }

/** The part of a page that is shown, worked out the way pdf.js does: the crop box, as far as it lies on the page. */
function visibleBox(page: PDFPage): { x: number; y: number; width: number; height: number } {
  const media = page.getMediaBox()
  const crop = page.getCropBox()
  const x = Math.max(media.x, crop.x)
  const y = Math.max(media.y, crop.y)
  const width = Math.min(media.x + media.width, crop.x + crop.width) - x
  const height = Math.min(media.y + media.height, crop.y + crop.height) - y
  return width > 0 && height > 0 ? { x, y, width, height } : media
}

type Area = { x: number; y: number; w: number; h: number }

/** Part of the page as shown, as a rectangle on the unturned page. */
function areaOn(map: (v: Point) => Point, { x, y, w, h }: Area) {
  const [a, b] = [map({ x, y }), map({ x: x + w, y: y + h })]
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y) }
}

/** Rewrites the words on a copied page. Gives back the old content, which must not stay in the file. */
export type Retext = (out: PDFDocument, page: PDFPage, state: PageState) => Promise<PDFObject[]>

/**
 * Builds the edited file. A page with a redact box is never copied: the words
 * under a drawn box can still be selected, so that page is replaced by the
 * picture `flatten` makes of it, with every mark already burned in.
 */
export async function exportPdf(
  sourceBytes: Uint8Array,
  pages: PageState[],
  flatten?: (page: PageState) => Promise<PagePicture>,
  retext?: Retext,
): Promise<Uint8Array> {
  const lib = await loadPdfLib()
  const { PDFArray, PDFDocument, PDFName, PDFNumber, PDFRef, LineCapStyle, StandardFonts, degrees } = lib
  const [{ carryInto }, links, { sealContent }] = await Promise.all([
    import('./pdfCarry'),
    import('./pdfLinks'),
    import('./pdfObjects'),
  ])
  const { doc: src } = await loadPdf(sourceBytes)
  const out = await PDFDocument.create()
  const whole = pages.filter((page) => !hasRedaction(page))
  const latin = await out.embedFont(StandardFonts.Helvetica)
  const others = lettersBeyondLatin(whole)
  const unicode = others.length ? await embedUnicodeFont(out, others) : latin
  const carry = carryInto(out)
  // A title or a bookmark often repeats the very words somebody has just blacked out.
  const silent = new Set(pages.filter(hasRedaction).map((page) => page.sourceIndex))
  const copied = await carry.copy(
    src,
    whole.map((page) => page.sourceIndex),
    { silent, about: !silent.size },
  )

  const imageCache = new Map<string, Awaited<ReturnType<typeof out.embedPng>>>()
  const replaced = new Set<PDFObject>()
  /** The finished pages, with where a spot on the page as shown lies on each. */
  const made = new Map<string, { page: PDFPage; map: (v: Point) => Point; turn: number }>()

  for (const state of pages) {
    if (hasRedaction(state)) {
      if (!flatten) throw new Error('This page has redact boxes, so it has to be saved as a picture.')
      const picture = await flatten(state)
      const image = await (picture.type === 'png' ? out.embedPng(picture.bytes) : out.embedJpg(picture.bytes))
      const page = out.addPage([picture.width, picture.height])
      page.drawImage(image, { x: 0, y: 0, width: picture.width, height: picture.height })
      const map = (v: Point) => ({ x: v.x, y: picture.height - v.y })
      made.set(state.id, { page, map, turn: 0 })
      continue
    }

    const page = copied[whole.indexOf(state)]
    // Copies of one page share a single list of content, so a mark on one would show on all.
    const contents = page.node.Contents()
    if (contents instanceof PDFArray) page.node.set(PDFName.of('Contents'), contents.clone(out.context))
    links.ownAnnotations(page)
    out.addPage(page)
    if (state.edits?.length) {
      if (!retext) throw new Error('The words on this page were changed, but cannot be written here.')
      for (const old of await retext(out, page, state)) replaced.add(old)
    }

    const baseRotation = page.getRotation().angle
    const effective = ((((baseRotation + state.rotation) % 360) + 360) % 360) as Quarter
    page.setRotation(degrees(effective))

    const shown = visibleBox(page)
    // Some large plans count in bigger units. The editor shows and stores plain points.
    const unit = out.context.lookup(page.node.get(PDFName.of('UserUnit')))
    const shrink = unit instanceof PDFNumber && unit.asNumber() > 0 ? 1 / unit.asNumber() : 1
    const map = (v: Point) => {
      const p = viewToPdf(effective, shown.width, shown.height, { x: v.x * shrink, y: v.y * shrink })
      return { x: p.x + shown.x, y: p.y + shown.y }
    }
    const area = (r: Area) => areaOn(map, r)
    made.set(state.id, { page, map, turn: effective })

    if (state.annotations.length) sealContent(page)
    for (const ann of state.annotations) {
      if (ann.kind === 'whiteout' || ann.kind === 'highlight' || ann.kind === 'redact') {
        page.drawRectangle({ ...area(ann), color: hexToRgb(ann.color), opacity: ann.opacity })
      } else if (ann.kind === 'shape') {
        const { x, y, width, height } = area(ann)
        const look = {
          color: ann.fill ? hexToRgb(ann.fill) : undefined,
          borderColor: hexToRgb(ann.color),
          borderWidth: ann.width * shrink,
        }
        if (ann.shape === 'box') page.drawRectangle({ x, y, width, height, ...look })
        else {
          const [xScale, yScale] = [width / 2, height / 2]
          page.drawEllipse({ x: x + xScale, y: y + yScale, xScale, yScale, ...look })
        }
      } else if (ann.kind === 'line') {
        const color = hexToRgb(ann.color)
        for (const [from, to] of ann.lines) {
          const head = ann.style === 'arrow' ? arrowHead(from, to, ann.width) : null
          page.drawLine({
            start: map(from),
            end: map(head ? head.neck : to),
            thickness: ann.width * shrink,
            color,
            lineCap: head || ann.style === 'line' ? LineCapStyle.Round : LineCapStyle.Butt,
          })
          if (!head) continue
          const [tip, left, right] = head.points.map(map)
          page.pushOperators(
            lib.pushGraphicsState(),
            lib.setFillingColor(color),
            lib.moveTo(tip.x, tip.y),
            lib.lineTo(left.x, left.y),
            lib.lineTo(right.x, right.y),
            lib.closePath(),
            lib.fill(),
            lib.popGraphicsState(),
          )
        }
      } else if (ann.kind === 'pen') {
        const color = hexToRgb(ann.color)
        for (let p = 1; p < ann.points.length; p += 1) {
          page.drawLine({
            start: map(ann.points[p - 1]),
            end: map(ann.points[p]),
            thickness: ann.width * shrink,
            color,
            lineCap: LineCapStyle.Round,
          })
        }
      } else if (ann.kind === 'text') {
        const anchor = map(withinMark(ann, 0, ann.size))
        page.drawText(ann.text, {
          x: anchor.x,
          y: anchor.y,
          size: ann.size * shrink,
          font: needsUnicodeFont(ann.text) ? unicode : latin,
          color: hexToRgb(ann.color),
          rotate: degrees(effective - (ann.turn ?? 0)),
          lineHeight: ann.size * 1.25 * shrink,
        })
      } else if (ann.kind === 'image') {
        let image = imageCache.get(ann.dataUrl)
        if (!image) {
          image = await (ann.dataUrl.startsWith('data:image/jpeg') ? out.embedJpg : out.embedPng).call(out, ann.dataUrl)
          imageCache.set(ann.dataUrl, image)
        }
        const anchor = map(withinMark(ann, 0, ann.h))
        page.drawImage(image, {
          x: anchor.x,
          y: anchor.y,
          width: ann.w * shrink,
          height: ann.h * shrink,
          rotate: degrees(effective - (ann.turn ?? 0)),
        })
      }
    }
  }

  const bySource = new Map<number, PDFPage>()
  for (const { id, sourceIndex } of pages) if (!bySource.has(sourceIndex)) bySource.set(sourceIndex, made.get(id)!.page)
  carry.finish((number) => bySource.get(number))
  for (const state of pages) {
    const { page, map, turn } = made.get(state.id)!
    const black = state.annotations.filter((ann) => ann.kind === 'redact')
    for (const ann of state.annotations) {
      if (ann.kind !== 'link' && ann.kind !== 'note') continue
      const box = boxOf(ann)!
      // What a black box hides must not open from under it.
      if (black.some((cover) => covers(cover, box))) continue
      if (ann.kind === 'note') {
        if (ann.text.trim()) links.addComment(page, areaOn(map, box), ann.text, hexToRgb(ann.color), turn)
        continue
      }
      const goal = ann.page === undefined ? undefined : made.get(ann.page)
      const to = goal ? { page: goal.page, at: goal.map({ x: 0, y: 0 }) } : linkAddress(ann.url)
      if (to && (goal || ann.page === undefined)) links.addLink(page, areaOn(map, box), to)
    }
  }

  if (replaced.size) {
    const inUse = new Set(
      out.getPages().flatMap(({ node }) => {
        const raw = node.get(PDFName.of('Contents'))
        const list = out.context.lookup(raw)
        return list instanceof PDFArray ? [raw, ...list.asArray()] : [raw]
      }),
    )
    // The old words would otherwise lie in the file for anyone who looks.
    for (const old of replaced) if (old instanceof PDFRef && !inUse.has(old)) out.context.delete(old)
  }
  return out.save()
}
