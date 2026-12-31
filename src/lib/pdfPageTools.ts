/**
 * Page-level PDF jobs: N-up, interleaving scanned fronts and backs, odd or
 * even pages, reverse, resize, and margins.
 *
 * The layout maths (cell rectangles, fit-and-centre, page order) is pure and
 * unit-tested; the pdf-lib functions below it only apply that maths. Units are
 * PDF points (1/72 inch) with the origin at the bottom-left, as in PDF itself.
 */
import { inPageLanguage } from './inPageLanguage'
import type { PDFDocument, PDFPage } from '@cantoo/pdf-lib'
import { loadPdfLib } from './pdfLib'
import { loadPdf } from './pdfLoad'
import type { Bookmark } from './pdfOutline'
import { PAGE_SIZES } from './pageLayout'

export const PT_PER_MM = 72 / 25.4

export function mmToPt(mm: number): number {
  return mm * PT_PER_MM
}

export type Rect = { x: number; y: number; width: number; height: number }
export type Rotation = 0 | 90 | 180 | 270
export type SheetSize = 'a4' | 'letter' | 'a3' | 'legal' | 'a5'
export type SheetOrientation = 'auto' | 'portrait' | 'landscape'
export type NUpCount = 2 | 4 | 6 | 8 | 9 | 16
export type NUpOrder = 'across' | 'down'

export const N_UP_COUNTS: NUpCount[] = [2, 4, 6, 8, 9, 16]

/** Portrait sheet size in points. */
export function sheetSize(size: SheetSize): { width: number; height: number } {
  const [width, height] = PAGE_SIZES[size]
  return { width, height }
}

/**
 * Columns and rows for N pages per sheet. On a portrait sheet the longer run
 * goes down the page; on a landscape sheet it goes across, so 2-up portrait is
 * one above the other and 2-up landscape is side by side.
 */
export function nUpGrid(count: NUpCount, landscape: boolean): { cols: number; rows: number } {
  const portrait: Record<NUpCount, [number, number]> = {
    2: [1, 2],
    4: [2, 2],
    6: [2, 3],
    8: [2, 4],
    9: [3, 3],
    16: [4, 4],
  }
  const [cols, rows] = portrait[count]
  return landscape ? { cols: rows, rows: cols } : { cols, rows }
}

/**
 * The cell rectangles of an N-up sheet, in reading order. "across" fills a
 * row left to right before moving down; "down" fills a column top to bottom
 * before moving right.
 */
export function nUpCells(
  sheet: { width: number; height: number },
  grid: { cols: number; rows: number },
  marginPt: number,
  gutterPt: number,
  order: NUpOrder,
): Rect[] {
  const { cols, rows } = grid
  const width = (sheet.width - marginPt * 2 - gutterPt * (cols - 1)) / cols
  const height = (sheet.height - marginPt * 2 - gutterPt * (rows - 1)) / rows
  if (!(width > 1) || !(height > 1))
    throw new Error(
      inPageLanguage(
        'That margin and gutter leave no room for the pages.',
        'हाशिए और बीच की जगह के बाद पेजों के लिए जगह नहीं बचती।',
      ),
    )
  const cells: Rect[] = []
  for (let i = 0; i < cols * rows; i += 1) {
    const col = order === 'across' ? i % cols : Math.floor(i / rows)
    const row = order === 'across' ? Math.floor(i / cols) : i % rows
    cells.push({
      x: marginPt + col * (width + gutterPt),
      // Row 0 is the top row; PDF y grows upward.
      y: sheet.height - marginPt - (row + 1) * height - row * gutterPt,
      width,
      height,
    })
  }
  return cells
}

/** Scale a width × height into a box, keeping aspect, centred. Scales up as well as down. */
export function fitInto(width: number, height: number, box: Rect): Rect & { scale: number } {
  const scale = Math.min(box.width / width, box.height / height)
  const w = width * scale
  const h = height * scale
  return { x: box.x + (box.width - w) / 2, y: box.y + (box.height - h) / 2, width: w, height: h, scale }
}

/** How large a page's content can be drawn in an N-up cell; used to pick the auto orientation. */
export function nUpFitScale(
  page: { width: number; height: number },
  sheet: { width: number; height: number },
  count: NUpCount,
  landscape: boolean,
  marginPt: number,
  gutterPt: number,
): number {
  const oriented = landscape
    ? { width: Math.max(sheet.width, sheet.height), height: Math.min(sheet.width, sheet.height) }
    : { width: Math.min(sheet.width, sheet.height), height: Math.max(sheet.width, sheet.height) }
  try {
    const [cell] = nUpCells(oriented, nUpGrid(count, landscape), marginPt, gutterPt, 'across')
    return fitInto(page.width, page.height, cell).scale
  } catch {
    return 0
  }
}

/** Auto orientation: whichever sheet orientation lets the pages print larger. */
export function autoLandscape(
  page: { width: number; height: number },
  sheet: { width: number; height: number },
  count: NUpCount,
  marginPt: number,
  gutterPt: number,
): boolean {
  return (
    nUpFitScale(page, sheet, count, true, marginPt, gutterPt) >
    nUpFitScale(page, sheet, count, false, marginPt, gutterPt) + 1e-9
  )
}

/** Size of a page as a reader shows it, after its /Rotate. */
export function displaySize(width: number, height: number, rotation: number): { width: number; height: number } {
  const r = normRotation(rotation)
  return r === 90 || r === 270 ? { width: height, height: width } : { width, height }
}

export function normRotation(rotation: number): Rotation {
  return ((((Math.round(rotation / 90) * 90) % 360) + 360) % 360) as Rotation
}

/**
 * Where to anchor an embedded (unrotated) page, and how much to rotate it,
 * so it appears inside `target` the way a reader shows a page with /Rotate.
 * A reader turns the page clockwise; pdf-lib rotates counter-clockwise about
 * the anchor, so the angle is negated and the anchor moved to compensate.
 */
export function placeRotated(
  target: Rect,
  scale: number,
  pageWidth: number,
  pageHeight: number,
  rotation: number,
): { x: number; y: number; rotate: number } {
  const w = pageWidth * scale
  const h = pageHeight * scale
  switch (normRotation(rotation)) {
    case 90:
      return { x: target.x, y: target.y + w, rotate: -90 }
    case 180:
      return { x: target.x + w, y: target.y + h, rotate: -180 }
    case 270:
      return { x: target.x + h, y: target.y, rotate: -270 }
    default:
      return { x: target.x, y: target.y, rotate: 0 }
  }
}

export type PageRef = { file: 0 | 1; index: number }

/**
 * Merge scanned fronts and backs into reading order: front 1, back 1, front
 * 2, back 2… A duplex-less scanner feeds the stack back upside down, so the
 * backs usually arrive last page first; `backsReversed` undoes that. Pages
 * left over when the counts differ are appended in order.
 */
export function interleaveOrder(fronts: number, backs: number, backsReversed: boolean): PageRef[] {
  const out: PageRef[] = []
  const backIndex = (i: number) => (backsReversed ? backs - 1 - i : i)
  for (let i = 0; i < Math.max(fronts, backs); i += 1) {
    if (i < fronts) out.push({ file: 0, index: i })
    if (i < backs) out.push({ file: 1, index: backIndex(i) })
  }
  return out
}

/** One file whose first half is the fronts and second half the backs. Fronts get the extra page if odd. */
export function interleaveSingle(count: number, backsReversed: boolean): number[] {
  const fronts = Math.ceil(count / 2)
  return interleaveOrder(fronts, count - fronts, backsReversed).map((ref) =>
    ref.file === 0 ? ref.index : fronts + ref.index,
  )
}

export type PickMode = 'odd' | 'even' | 'nth'

/** 0-based indices of odd pages (1, 3, 5…), even pages, or every Nth page starting at a 1-based page. */
export function pickPages(count: number, mode: PickMode, every = 2, startPage = 1): number[] {
  const out: number[] = []
  if (mode === 'odd') for (let i = 0; i < count; i += 2) out.push(i)
  else if (mode === 'even') for (let i = 1; i < count; i += 2) out.push(i)
  else {
    const step = Math.max(1, Math.floor(every))
    for (let i = Math.max(1, Math.floor(startPage)) - 1; i < count; i += step) out.push(i)
  }
  return out
}

export function reverseOrder(count: number): number[] {
  return Array.from({ length: count }, (_, i) => count - 1 - i)
}

export type Sides = { top: number; right: number; bottom: number; left: number }

/**
 * Margins are asked for as the reader sees the page. A page with /Rotate
 * shows a different unrotated edge on each side, so map them back.
 */
export function sidesForRotation(sides: Sides, rotation: number): Sides {
  switch (normRotation(rotation)) {
    case 90:
      return { left: sides.top, top: sides.right, right: sides.bottom, bottom: sides.left }
    case 180:
      return { left: sides.right, right: sides.left, top: sides.bottom, bottom: sides.top }
    case 270:
      return { left: sides.bottom, top: sides.left, right: sides.top, bottom: sides.right }
    default:
      return { ...sides }
  }
}

/** A box grown outward by margins, as the new page box. */
export function grow(box: Rect, sides: Sides): Rect {
  return {
    x: box.x - sides.left,
    y: box.y - sides.bottom,
    width: box.width + sides.left + sides.right,
    height: box.height + sides.top + sides.bottom,
  }
}

/** A box of a new size centred on an old one: the "change the page box only" resize. */
export function recentre(box: Rect, width: number, height: number): Rect {
  return { x: box.x + (box.width - width) / 2, y: box.y + (box.height - height) / 2, width, height }
}

// ---------------------------------------------------------------- pdf-lib jobs

export async function save(doc: PDFDocument): Promise<Uint8Array> {
  return doc.save()
}

function visibleBox(page: PDFPage): Rect {
  const box = page.getCropBox()
  return { x: box.x, y: box.y, width: box.width, height: box.height }
}

/** The pages of `src` as pictures that keep their text, to draw on the pages of `out`. */
export async function embedAll(out: PDFDocument, src: PDFDocument) {
  // Only the page itself can be placed on a sheet, so what was typed or drawn on top of it has to be part of it.
  const { flattenDocument } = await import('./pdfFlatten')
  await flattenDocument(src, { fields: true, marks: true, links: false })
  await src.flush()
  const pages = src.getPages()
  // A blank page can have no content at all, which pdf-lib refuses to draw.
  for (const { node } of pages)
    if (!node.Contents()) node.addContentStream(src.context.register(src.context.stream('')))
  const boxes = pages.map((page) => {
    const box = visibleBox(page)
    return { left: box.x, bottom: box.y, right: box.x + box.width, top: box.y + box.height }
  })
  const embedded = await out.embedPages(pages, boxes)
  return pages.map((page, i) => {
    const box = visibleBox(page)
    return { embedded: embedded[i], width: box.width, height: box.height, rotation: page.getRotation().angle }
  })
}

export type NUpOptions = {
  count: NUpCount
  sheet: SheetSize
  orientation: SheetOrientation
  order: NUpOrder
  marginMm: number
  gutterMm: number
  borders: boolean
}

export async function nUpPdf(bytes: Uint8Array, opts: NUpOptions): Promise<Uint8Array> {
  const { PDFDocument, degrees, rgb } = await loadPdfLib()
  const { doc: src } = await loadPdf(bytes)
  const out = await PDFDocument.create()
  const items = await embedAll(out, src)
  if (!items.length) throw new Error(inPageLanguage('This PDF has no pages.', 'इस PDF में कोई पेज नहीं है।'))
  const margin = mmToPt(opts.marginMm)
  const gutter = mmToPt(opts.gutterMm)
  const base = sheetSize(opts.sheet)
  const first = displaySize(items[0].width, items[0].height, items[0].rotation)
  const landscape =
    opts.orientation === 'auto'
      ? autoLandscape(first, base, opts.count, margin, gutter)
      : opts.orientation === 'landscape'
  const sheet = landscape ? { width: base.height, height: base.width } : base
  const cells = nUpCells(sheet, nUpGrid(opts.count, landscape), margin, gutter, opts.order)

  for (let start = 0; start < items.length; start += opts.count) {
    const page = out.addPage([sheet.width, sheet.height])
    items.slice(start, start + opts.count).forEach((item, i) => {
      const shown = displaySize(item.width, item.height, item.rotation)
      const fit = fitInto(shown.width, shown.height, cells[i])
      const at = placeRotated(fit, fit.scale, item.width, item.height, item.rotation)
      page.drawPage(item.embedded, {
        x: at.x,
        y: at.y,
        width: item.width * fit.scale,
        height: item.height * fit.scale,
        rotate: degrees(at.rotate),
      })
      if (opts.borders) {
        page.drawRectangle({
          x: fit.x,
          y: fit.y,
          width: fit.width,
          height: fit.height,
          borderColor: rgb(0.45, 0.45, 0.45),
          borderWidth: 0.5,
        })
      }
    })
  }
  return save(out)
}

/** Copy pages from one or two sources into a new file in the given order. */
async function assemble(sources: PDFDocument[], order: PageRef[]): Promise<Uint8Array> {
  if (!order.length) throw new Error(inPageLanguage('No pages match that choice.', 'इस चुनाव में कोई पेज नहीं आता।'))
  const { PDFDocument } = await loadPdfLib()
  const { carryInto } = await import('./pdfCarry')
  const out = await PDFDocument.create()
  const carry = carryInto(out)
  // One copy per position in the order, so a page listed twice gets two copies.
  const slots: PDFPage[] = new Array<PDFPage>(order.length)
  for (let s = 0; s < sources.length; s += 1) {
    const positions = order.flatMap((ref, position) => (ref.file === s ? [position] : []))
    const copied = await carry.copy(
      sources[s],
      positions.map((position) => order[position].index),
    )
    positions.forEach((position, i) => {
      slots[position] = copied[i]
    })
  }
  for (const page of slots) out.addPage(page)
  carry.finish()
  return save(out)
}

export async function selectPages(bytes: Uint8Array, indices: number[]): Promise<Uint8Array> {
  const { doc } = await loadPdf(bytes)
  return assemble(
    [doc],
    indices.map((index) => ({ file: 0, index })),
  )
}

export async function interleavePdfs(
  fronts: Uint8Array,
  backs: Uint8Array | null,
  backsReversed: boolean,
): Promise<Uint8Array> {
  const { doc: a } = await loadPdf(fronts)
  if (!backs) {
    return assemble(
      [a],
      interleaveSingle(a.getPageCount(), backsReversed).map((index) => ({ file: 0, index })),
    )
  }
  const { doc: b } = await loadPdf(backs)
  return assemble([a, b], interleaveOrder(a.getPageCount(), b.getPageCount(), backsReversed))
}

export type ResizeOptions = {
  /** Target width × height in points, portrait. */
  size: { width: number; height: number }
  orientation: 'match' | 'portrait' | 'landscape'
  mode: 'fit' | 'box'
}

function targetFor(shown: { width: number; height: number }, opts: ResizeOptions): { width: number; height: number } {
  const short = Math.min(opts.size.width, opts.size.height)
  const long = Math.max(opts.size.width, opts.size.height)
  const landscape = opts.orientation === 'match' ? shown.width > shown.height : opts.orientation === 'landscape'
  return landscape ? { width: long, height: short } : { width: short, height: long }
}

export async function resizePdf(bytes: Uint8Array, opts: ResizeOptions): Promise<Uint8Array> {
  const { doc: src } = await loadPdf(bytes)
  if (opts.mode === 'box') {
    for (const page of src.getPages()) {
      const rotation = page.getRotation().angle
      const box = visibleBox(page)
      const shown = displaySize(box.width, box.height, rotation)
      const target = targetFor(shown, opts)
      // The page box is unrotated, so a turned page takes the target turned too.
      const raw = displaySize(target.width, target.height, rotation)
      const next = recentre(box, raw.width, raw.height)
      page.setMediaBox(next.x, next.y, next.width, next.height)
      page.setCropBox(next.x, next.y, next.width, next.height)
    }
    return save(src)
  }
  const { PDFDocument, degrees } = await loadPdfLib()
  const { readOutline, writeOutline } = await import('./pdfOutline')
  // The places inside a page move when it is scaled, so a bookmark leads to the top of its page.
  const topOnly = (list: Bookmark[]): Bookmark[] =>
    list.map((mark) => ({ ...mark, view: undefined, children: topOnly(mark.children) }))
  const outline = topOnly(readOutline(src))
  const out = await PDFDocument.create()
  const items = await embedAll(out, src)
  for (const item of items) {
    const shown = displaySize(item.width, item.height, item.rotation)
    const target = targetFor(shown, opts)
    const page = out.addPage([target.width, target.height])
    const fit = fitInto(shown.width, shown.height, { x: 0, y: 0, width: target.width, height: target.height })
    const at = placeRotated(fit, fit.scale, item.width, item.height, item.rotation)
    page.drawPage(item.embedded, {
      x: at.x,
      y: at.y,
      width: item.width * fit.scale,
      height: item.height * fit.scale,
      rotate: degrees(at.rotate),
    })
  }
  writeOutline(out, outline)
  return save(out)
}

/** Enlarge every page by margins (in points) so the content gains white space around it. */
export async function addMarginsPdf(bytes: Uint8Array, sides: Sides): Promise<Uint8Array> {
  const { doc } = await loadPdf(bytes)
  for (const page of doc.getPages()) {
    const raw = sidesForRotation(sides, page.getRotation().angle)
    const media = page.getMediaBox()
    const crop = visibleBox(page)
    const nextMedia = grow({ x: media.x, y: media.y, width: media.width, height: media.height }, raw)
    const nextCrop = grow(crop, raw)
    page.setMediaBox(nextMedia.x, nextMedia.y, nextMedia.width, nextMedia.height)
    page.setCropBox(nextCrop.x, nextCrop.y, nextCrop.width, nextCrop.height)
  }
  return save(doc)
}

export async function pageCountOf(bytes: Uint8Array): Promise<{
  pages: number
  encrypted: boolean
  first: { width: number; height: number } | null
  /** Every page as a reader shows it. */
  sizes: { width: number; height: number }[]
}> {
  const { doc, encrypted } = await loadPdf(bytes)
  const sizes = doc.getPages().map((page) => {
    const box = visibleBox(page)
    return displaySize(box.width, box.height, page.getRotation().angle)
  })
  return { pages: sizes.length, encrypted, first: sizes[0] ?? null, sizes }
}
