/**
 * Layout jobs that put whole pages on other paper: one page over many sheets,
 * one sheet cut in two, all pages in one long one, and a letterhead under or
 * over a document. The maths is pure; units are points, from the bottom left.
 */
import { inPageLanguage } from './inPageLanguage'
import type { PDFPage } from '@cantoo/pdf-lib'
import type { CarryNotes } from './pdfCarry'
import { loadPdfLib } from './pdfLib'
import { loadPdf } from './pdfLoad'
import { openForChange, parsePageRange } from './pdfPages'
import type { Share } from './pdfPagePlace'
import {
  displaySize,
  embedAll,
  fitInto,
  mmToPt,
  placeRotated,
  save,
  sheetSize,
  type Rect,
  type SheetOrientation,
  type SheetSize,
} from './pdfPageTools'

type Size = { width: number; height: number }

// ---------------------------------------------------------------- poster

export type PosterOptions = {
  /** How many sheets lie side by side. The rows follow from the shape of the page. */
  across: number
  sheet: SheetSize
  orientation: SheetOrientation
  /** White edge a printer cannot reach. */
  marginMm: number
  /** How much neighbouring sheets repeat, for the glue. */
  overlapMm: number
  /** Cut lines, and the row and column of each sheet. */
  marks: boolean
  /** Pages such as `1-2`. Empty for all. */
  range?: string
}

export type PosterPlan = {
  sheet: Size
  columns: number
  rows: number
  /** The finished poster. */
  poster: Size
  scale: number
  /** The part of a sheet that is printed. */
  area: Rect
  overlap: number
}

/** More sheets than this for one page is a slip of the finger. */
const MOST_SHEETS = 400

function planFor(page: Size, opts: PosterOptions, landscape: boolean): PosterPlan {
  const base = sheetSize(opts.sheet)
  const sheet = landscape ? { width: base.height, height: base.width } : base
  const margin = mmToPt(Math.max(0, opts.marginMm))
  const overlap = mmToPt(Math.max(0, opts.overlapMm))
  const area = { x: margin, y: margin, width: sheet.width - margin * 2, height: sheet.height - margin * 2 }
  const stepX = area.width - overlap
  const stepY = area.height - overlap
  if (!(stepX > 20) || !(stepY > 20))
    throw new Error(
      inPageLanguage(
        'That margin and overlap leave no room for the page.',
        'सफ़ेद किनारे और दोहराव के बाद पेज के लिए जगह नहीं बचती।',
      ),
    )
  const columns = Math.max(1, Math.round(opts.across))
  const width = stepX * columns + overlap
  const scale = width / page.width
  const height = page.height * scale
  // A hair of the page is not worth a row of sheets.
  const rows = Math.max(1, Math.ceil((height - overlap) / stepY - 0.002))
  return { sheet, columns, rows, poster: { width, height }, scale, area, overlap }
}

/** `auto` picks the way round that needs the fewest sheets for the same width of poster. */
export function posterPlan(page: Size, opts: PosterOptions): PosterPlan {
  if (opts.orientation !== 'auto') return planFor(page, opts, opts.orientation === 'landscape')
  const plans = [planFor(page, opts, false), planFor(page, opts, true)]
  const wasted = ({ sheet, columns, rows, poster }: PosterPlan) =>
    (sheet.width * sheet.height * columns * rows) / (poster.width * poster.height)
  return wasted(plans[1]) < wasted(plans[0]) - 1e-6 ? plans[1] : plans[0]
}

/** The plan of the first chosen page, and the sheets of all of them. Throws for a range the file does not have. */
export function postersPlan(pages: Size[], opts: PosterOptions): { plan: PosterPlan; sheets: number; posters: number } {
  const chosen = opts.range?.trim() ? parsePageRange(opts.range, pages.length).map((index) => pages[index]) : pages
  const plans = chosen.map((page) => posterPlan(page, opts))
  return {
    plan: plans[0],
    sheets: plans.reduce((sum, { columns, rows }) => sum + columns * rows, 0),
    posters: plans.length,
  }
}

/** Where the poster's lower left corner falls on one sheet. Row 0 is the top row. */
export function posterOffset(plan: PosterPlan, column: number, row: number): { x: number; y: number } {
  const { area, overlap, poster } = plan
  return {
    x: area.x - column * (area.width - overlap),
    y: area.y + area.height - poster.height + row * (area.height - overlap),
  }
}

export async function posterPdf(
  bytes: Uint8Array,
  opts: PosterOptions,
): Promise<{ bytes: Uint8Array; sheets: number }> {
  const { PDFDocument, clip, degrees, endPath, popGraphicsState, pushGraphicsState, rectangle, rgb } =
    await loadPdfLib()
  const { doc: src } = await loadPdf(bytes)
  const chosen = opts.range?.trim() ? parsePageRange(opts.range, src.getPageCount()) : src.getPageIndices()
  const out = await PDFDocument.create()
  const items = await embedAll(out, src)
  const font = await out.embedFont('Helvetica')
  const grey = rgb(0.45, 0.45, 0.45)

  for (const index of chosen) {
    const item = items[index]
    const shown = displaySize(item.width, item.height, item.rotation)
    const plan = posterPlan(shown, opts)
    if (plan.columns * plan.rows > MOST_SHEETS)
      throw new Error(
        inPageLanguage(
          `That poster would take ${plan.columns * plan.rows} sheets. Choose fewer sheets side by side.`,
          `इस पोस्टर में ${plan.columns * plan.rows} शीट लगेंगी। साथ-साथ कम शीट चुनें।`,
        ),
      )
    const { sheet, area, scale } = plan
    for (let row = 0; row < plan.rows; row += 1) {
      for (let column = 0; column < plan.columns; column += 1) {
        const page = out.addPage([sheet.width, sheet.height])
        const offset = posterOffset(plan, column, row)
        const at = placeRotated({ ...offset, ...plan.poster }, scale, item.width, item.height, item.rotation)
        page.pushOperators(pushGraphicsState(), rectangle(area.x, area.y, area.width, area.height), clip(), endPath())
        page.drawPage(item.embedded, {
          x: at.x,
          y: at.y,
          width: item.width * scale,
          height: item.height * scale,
          rotate: degrees(at.rotate),
        })
        page.pushOperators(popGraphicsState())
        if (!opts.marks) continue
        // Dashed where the next sheet begins, so it is clear how far to glue.
        const line = (x1: number, y1: number, x2: number, y2: number) =>
          page.drawLine({
            start: { x: x1, y: y1 },
            end: { x: x2, y: y2 },
            thickness: 0.4,
            color: grey,
            dashArray: [4, 4],
          })
        const [right, top] = [area.x + area.width, area.y + area.height]
        if (column < plan.columns - 1) line(right - plan.overlap, area.y, right - plan.overlap, top)
        if (row < plan.rows - 1) line(area.x, area.y + plan.overlap, right, area.y + plan.overlap)
        const label = `${chosen.length > 1 ? `p${index + 1}  ` : ''}${row + 1}-${column + 1}`
        const size = Math.min(8, Math.max(5, area.y * 0.6))
        page.drawText(label, { x: area.x, y: Math.max(1, (area.y - size) / 2 + 1), size, font, color: grey })
      }
    }
  }
  return { bytes: await save(out), sheets: out.getPageCount() }
}

// ---------------------------------------------------------------- halves

export type HalveOptions = {
  /** `auto` cuts through the longer side. */
  cut: 'auto' | 'upright' | 'level'
  /** Where the cut goes, as a share from the left or the top. */
  at: number
  /** The right or lower half comes first, as in books read from the right. */
  secondFirst: boolean
  /** A first page that is a single page already. */
  keepFirst: boolean
}

/** The two parts of a page as it is shown. */
export function halves({ width, height }: Size, { cut, at, secondFirst }: HalveOptions): [Share, Share] {
  const upright = cut === 'upright' || (cut === 'auto' && width >= height)
  const share = Math.min(0.9, Math.max(0.1, at))
  const parts: [Share, Share] = upright
    ? [
        { x: 0, y: 0, w: share, h: 1 },
        { x: share, y: 0, w: 1 - share, h: 1 },
      ]
    : [
        { x: 0, y: 0, w: 1, h: share },
        { x: 0, y: share, w: 1, h: 1 - share },
      ]
  return secondFirst ? [parts[1], parts[0]] : parts
}

export async function halvePdf(bytes: Uint8Array, opts: HalveOptions, notes?: CarryNotes): Promise<Uint8Array> {
  const [{ doc }, { arrangeFile }, { placeOfPage }] = await Promise.all([
    loadPdf(bytes),
    import('./pdfArrange'),
    import('./pdfPagePlace'),
  ])
  const placed = doc.getPages().flatMap((page, index) => {
    if (opts.keepFirst && index === 0) return [{ page: index }]
    return halves(placeOfPage(page), opts).map((crop) => ({ page: index, crop }))
  })
  return arrangeFile(bytes, placed, notes)
}

// ---------------------------------------------------------------- one long page

/** Readers and printers stop at 200 inches. */
export const LONGEST = 14400

export type LongPlan = { width: number; pages: { height: number; items: { index: number; box: Rect }[] }[] }

/**
 * Stacks pages under each other. `sameWidth` makes every page as wide as the
 * widest. When a page would get too long for readers, another one is started.
 */
export function longPlan(sizes: Size[], gap: number, sameWidth: boolean): LongPlan {
  const width = Math.min(LONGEST, Math.max(...sizes.map((size) => size.width)))
  const pages: { height: number; items: { index: number; top: number; size: Size }[] }[] = []
  sizes.forEach((size, index) => {
    const scale = Math.min(sameWidth ? width / size.width : 1, LONGEST / size.height, width / size.width)
    const shown = { width: size.width * scale, height: size.height * scale }
    const now = pages.at(-1)
    if (now && now.height + gap + shown.height <= LONGEST) {
      now.items.push({ index, top: now.height + gap, size: shown })
      now.height += gap + shown.height
    } else pages.push({ height: shown.height, items: [{ index, top: 0, size: shown }] })
  })
  return {
    width,
    pages: pages.map(({ height, items }) => ({
      height,
      items: items.map(({ index, top, size }) => ({
        index,
        box: { x: (width - size.width) / 2, y: height - top - size.height, ...size },
      })),
    })),
  }
}

export async function longPagePdf(
  bytes: Uint8Array,
  opts: { gapMm: number; sameWidth: boolean },
): Promise<{ bytes: Uint8Array; pages: number }> {
  const { PDFDocument, degrees } = await loadPdfLib()
  const { doc: src } = await loadPdf(bytes)
  const out = await PDFDocument.create()
  const items = await embedAll(out, src)
  const plan = longPlan(
    items.map((item) => displaySize(item.width, item.height, item.rotation)),
    mmToPt(Math.max(0, opts.gapMm)),
    opts.sameWidth,
  )
  for (const long of plan.pages) {
    const page = out.addPage([plan.width, long.height])
    for (const { index, box } of long.items) {
      const item = items[index]
      const { scale } = fitInto(
        ...(Object.values(displaySize(item.width, item.height, item.rotation)) as [number, number]),
        box,
      )
      const at = placeRotated(box, scale, item.width, item.height, item.rotation)
      page.drawPage(item.embedded, {
        x: at.x,
        y: at.y,
        width: item.width * scale,
        height: item.height * scale,
        rotate: degrees(at.rotate),
      })
    }
  }
  return { bytes: await save(out), pages: plan.pages.length }
}

// ---------------------------------------------------------------- letterhead

export type OverlayOptions = {
  /** Under the document's own text, or over it. */
  behind: boolean
  /**
   * Which page of the letterhead goes on which page: always the first, page by
   * page with the last one repeated, or page by page from the start again.
   */
  pages: 'first' | 'last-repeats' | 'loop'
  /** Pages such as `1-2`. Empty for all. */
  range?: string
}

export function overlayPage(index: number, count: number, pages: OverlayOptions['pages']): number {
  if (pages === 'first') return 0
  return pages === 'loop' ? index % count : Math.min(index, count - 1)
}

export async function overlayPdf(
  bytes: Uint8Array,
  layer: Uint8Array,
  opts: OverlayOptions,
  notes?: CarryNotes,
): Promise<Uint8Array> {
  const { degrees } = await loadPdfLib()
  const [{ sealContent }, { layerPainter }] = await Promise.all([import('./pdfObjects'), import('./pdfLayer')])
  const paint = await layerPainter()
  const doc = await openForChange(bytes, notes)
  const { doc: head } = await loadPdf(layer)
  const pages = doc.getPages()
  const chosen = new Set(opts.range?.trim() ? parsePageRange(opts.range, pages.length) : pages.map((_, i) => i))
  const items = await embedAll(doc, head)
  if (!items.length) throw new Error(inPageLanguage('This PDF has no pages.', 'इस PDF में कोई पेज नहीं है।'))
  let turn = 0
  pages.forEach((page: PDFPage, index) => {
    if (!chosen.has(index)) return
    const item = items[overlayPage(turn, items.length, opts.pages)]
    turn += 1
    sealContent(page)
    paint(
      page,
      ({ width, height }) => {
        const shown = displaySize(item.width, item.height, item.rotation)
        const fit = fitInto(shown.width, shown.height, { x: 0, y: 0, width, height })
        const at = placeRotated(fit, fit.scale, item.width, item.height, item.rotation)
        page.drawPage(item.embedded, {
          x: at.x,
          y: at.y,
          width: item.width * fit.scale,
          height: item.height * fit.scale,
          rotate: degrees(at.rotate),
        })
      },
      opts.behind,
    )
  })
  return save(doc)
}
