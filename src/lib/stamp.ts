/**
 * Watermarks, page numbers, and running heads, written straight into the PDF.
 *
 * Everything here draws on top of the existing page content with pdf-lib, so
 * the original text stays selectable and nothing is re-rendered or re-encoded.
 * A watermark added this way is a visible mark, not a security control — it can
 * be removed by anyone with a PDF editor, and the UI says so.
 */
import { inPageLanguage } from './inPageLanguage'
import { loadPdfLib } from './pdfLib'
import type { CarryNotes } from './pdfCarry'
import { loadPdf } from './pdfLoad'
import { embedTextFont, needsUnicodeFont } from './pdfFonts'
import { openForChange, parsePageRange, takePages } from './pdfPages'
import { parseHex } from './contrast'
import { dropControls } from './winAnsi'
import { dateLocale } from './numberStyle'

export type Placement = 'top-left' | 'top-center' | 'top-right' | 'bottom-left' | 'bottom-center' | 'bottom-right'

export const PLACEMENTS: { value: Placement; label: string }[] = [
  { value: 'top-left', label: 'Top left' },
  { value: 'top-center', label: 'Top centre' },
  { value: 'top-right', label: 'Top right' },
  { value: 'bottom-left', label: 'Bottom left' },
  { value: 'bottom-center', label: 'Bottom centre' },
  { value: 'bottom-right', label: 'Bottom right' },
]

export type NumberFormat = 'n' | 'n-of-m' | 'page-n' | 'page-n-of-m' | 'bates' | 'custom'

export const NUMBER_FORMATS: { value: NumberFormat; label: string }[] = [
  { value: 'n', label: '1' },
  { value: 'n-of-m', label: '1 / 10' },
  { value: 'page-n', label: 'Page 1' },
  { value: 'page-n-of-m', label: 'Page 1 of 10' },
  { value: 'bates', label: 'Bates (ABC000001)' },
  { value: 'custom', label: 'My own words' },
]

/** Nine places on a page, in reading order. */
export const MARK_PLACES = [
  'top-left',
  'top-center',
  'top-right',
  'middle-left',
  'middle-center',
  'middle-right',
  'bottom-left',
  'bottom-center',
  'bottom-right',
] as const
export type MarkPlace = (typeof MARK_PLACES)[number]

export type MarkFace = 'sans' | 'serif' | 'mono'

export type MarkPicture = { bytes: Uint8Array; kind: 'png' | 'jpg' }

export type WatermarkSpec = {
  text: string
  size: number
  /** Degrees, counter-clockwise. 45 is the classic diagonal. */
  angle: number
  /** 0–1. */
  opacity: number
  color: string
  /** Repeat across the page instead of a single mark. */
  tile: boolean
  /** Where a single mark stands. The middle when left out. */
  place?: MarkPlace
  /** Letters other than Latin always come in the sans font. */
  face?: MarkFace
  /** True when left out. */
  bold?: boolean
  /** Under what is on the page instead of over it. */
  behind?: boolean
  /** Drawn instead of the text. */
  picture?: MarkPicture | null
  /** Width of the picture as a share of the page width, 0 to 1. */
  width?: number
  /** White parts of the picture let the page show through. */
  clearWhite?: boolean
}

export type NumberSpec = {
  format: NumberFormat
  placement: Placement
  startAt: number
  /** Leave a cover page unnumbered. */
  skipFirst: boolean
  size: number
  /** Bates prefix, e.g. "ACME". Ignored by the other formats. */
  prefix: string
  /** Bates zero padding. */
  digits: number
  /** After a Bates number, e.g. "-A". */
  suffix?: string
  /** For `custom`: words with {n} and {total} in them. */
  words?: string
}

export type LineSide = 'left' | 'center' | 'right'

export type StampOptions = {
  watermark?: WatermarkSpec | null
  numbers?: NumberSpec | null
  header?: string
  footer?: string
  /** The left when left out. */
  headerSide?: LineSide
  footerSide?: LineSide
  /** Points from the page edge for numbers, header, and footer. */
  margin: number
  /** 1-based page range like `2-5,8`. Empty means every page. */
  range?: string
  /** Substituted into {file} in headers and footers. */
  filename?: string
  /** What "of 10" says when the count goes on into another file. */
  countTo?: number
  /** `bytes` is only this page of a longer file, for a preview. */
  part?: { index: number; total: number }
}

export const DEFAULT_WATERMARK: WatermarkSpec = {
  text: 'DRAFT',
  size: 64,
  angle: 45,
  opacity: 0.18,
  color: '#8a8f8f',
  tile: false,
}

export const DEFAULT_NUMBERS: NumberSpec = {
  format: 'page-n-of-m',
  placement: 'bottom-center',
  startAt: 1,
  skipFirst: false,
  size: 10,
  prefix: 'ABC',
  digits: 6,
}

/** Pasted line breaks and tabs have no place in a mark that takes one line. */
const oneLine = (text: string) => dropControls(text.replace(/\s+/g, ' '))

export function numberLabel(spec: NumberSpec, n: number, total: number): string {
  if (spec.format === 'bates')
    return `${spec.prefix}${String(n).padStart(Math.min(20, Math.max(1, spec.digits || 1)), '0')}${spec.suffix ?? ''}`
  if (spec.format === 'custom')
    return (spec.words ?? '{n}').replaceAll('{n}', String(n)).replaceAll('{total}', String(total))
  if (spec.format === 'n') return String(n)
  if (spec.format === 'n-of-m') return `${n} / ${total}`
  if (spec.format === 'page-n') return `Page ${n}`
  return `Page ${n} of ${total}`
}

export function expandTokens(template: string, ctx: { n: number; total: number; filename: string }): string {
  return template
    .replaceAll('{n}', String(ctx.n))
    .replaceAll('{total}', String(ctx.total))
    .replaceAll('{file}', ctx.filename)
    .replaceAll('{date}', new Date().toLocaleDateString(dateLocale()))
}

/** How many numbers a file uses up. */
const numbersIn = (spec: NumberSpec, pages: number) => Math.max(0, pages - (spec.skipFirst ? 1 : 0))

export type NumberRun = {
  startAt: number
  /** The last number of the count, for "of 10". */
  countTo: number
  /** The first and the last number as they are printed. Null when no page gets one. */
  first: string | null
  last: string | null
}

/**
 * Where the numbers of each file start. With `goOn` a file starts where the one before it stopped.
 * Every page keeps its own number, so with a `range` the ones left out are missing from the count.
 */
export function numberRuns(spec: NumberSpec, pageCounts: number[], goOn: boolean, range = ''): NumberRun[] {
  const all = pageCounts.reduce((sum, pages) => sum + numbersIn(spec, pages), 0)
  let next = spec.startAt
  return pageCounts.map((pages) => {
    const startAt = goOn ? next : spec.startAt
    const used = numbersIn(spec, pages)
    next += used
    const countTo = spec.startAt - 1 + (goOn ? all : used)
    const label = (n: number) => (used ? oneLine(numberLabel(spec, n, countTo)) : null)
    const chosen = chosenPages(range, pages)
    if (!chosen) return { startAt, countTo, first: label(startAt), last: label(startAt + used - 1) }
    const skipped = spec.skipFirst ? 1 : 0
    const printed = chosen.filter((index) => index >= skipped).map((index) => startAt + index - skipped)
    if (!printed.length) return { startAt, countTo, first: null, last: null }
    return { startAt, countTo, first: label(Math.min(...printed)), last: label(Math.max(...printed)) }
  })
}

/** Null for every page, and while the range is not one this file has: saving then says what is wrong. */
function chosenPages(range: string, pages: number): number[] | null {
  if (!range.trim()) return null
  try {
    return parsePageRange(range.trim(), pages)
  } catch {
    return null
  }
}

type Size = { width: number; height: number }

/** The upright box around something turned by `angle` degrees. */
function turnedBox({ width, height }: Size, angle: number): Size {
  const rad = (angle * Math.PI) / 180
  const cos = Math.abs(Math.cos(rad))
  const sin = Math.abs(Math.sin(rad))
  return { width: width * cos + height * sin, height: width * sin + height * cos }
}

/** The middle of a mark so that the box around it keeps `margin` from the edges it stands at. */
export function markCentre(place: MarkPlace, page: Size, box: Size, margin: number): { x: number; y: number } {
  const [vertical, horizontal] = place.split('-')
  const x =
    horizontal === 'left'
      ? margin + box.width / 2
      : horizontal === 'right'
        ? page.width - margin - box.width / 2
        : page.width / 2
  const y =
    vertical === 'top'
      ? page.height - margin - box.height / 2
      : vertical === 'bottom'
        ? margin + box.height / 2
        : page.height / 2
  return { x, y }
}

/** More marks than this on one page only make the file heavy. */
const MOST_TILES = 1500

/**
 * The middles of marks that cover the page. The rows run along the marks, so
 * they never lie over each other, whatever the angle.
 */
export function tileCentres(page: Size, mark: Size, angle: number): { x: number; y: number }[] {
  let stepAlong = Math.max(mark.width * 1.25, 80)
  let stepAcross = Math.max(mark.height * 2, mark.height + 40, 80)
  const reach = Math.hypot(page.width, page.height) / 2
  const crowd = (page.width * page.height) / (stepAlong * stepAcross) / MOST_TILES
  if (crowd > 1) {
    stepAlong *= Math.sqrt(crowd)
    stepAcross *= Math.sqrt(crowd)
  }
  const rad = (angle * Math.PI) / 180
  const [cos, sin] = [Math.cos(rad), Math.sin(rad)]
  const box = turnedBox(mark, angle)
  const rows = Math.ceil(reach / stepAcross) + 1
  const columns = Math.ceil(reach / stepAlong) + 1
  const spots: { x: number; y: number }[] = []
  for (let row = -rows; row <= rows; row += 1) {
    for (let column = -columns; column <= columns; column += 1) {
      const along = (column + (row % 2 ? 0.5 : 0)) * stepAlong
      const across = row * stepAcross
      const x = page.width / 2 + along * cos - across * sin
      const y = page.height / 2 + along * sin + across * cos
      const outside =
        x + box.width / 2 <= 0 ||
        y + box.height / 2 <= 0 ||
        x - box.width / 2 >= page.width ||
        y - box.height / 2 >= page.height
      if (!outside) spots.push({ x, y })
    }
  }
  return spots
}

/**
 * pdf-lib turns things about their lower left corner, so a mark that stands
 * around a point needs that corner moved by half of itself.
 */
function cornerOf(centre: { x: number; y: number }, { width, height }: Size, angle: number): { x: number; y: number } {
  const rad = (angle * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  return {
    x: centre.x - (width / 2) * cos + (height / 2) * sin,
    y: centre.y - (width / 2) * sin - (height / 2) * cos,
  }
}

const sideX = (side: LineSide, page: number, text: number, margin: number) =>
  side === 'left' ? margin : side === 'right' ? page - margin - text : (page - text) / 2

const FACES = {
  sans: ['Helvetica', 'Helvetica-Bold'],
  serif: ['Times-Roman', 'Times-Bold'],
  mono: ['Courier', 'Courier-Bold'],
} as const

export async function stampPdf(bytes: Uint8Array, opts: StampOptions, notes?: CarryNotes): Promise<Uint8Array> {
  const { BlendMode, degrees, rgb } = await loadPdfLib()
  const [{ sealContent }, { layerPainter }] = await Promise.all([import('./pdfObjects'), import('./pdfLayer')])
  const paint = await layerPainter()
  const doc = await openForChange(bytes, notes)
  const pages = doc.getPages()
  if (!pages.length) throw new Error(inPageLanguage('This PDF has no pages.', 'इस PDF में कोई पेज नहीं है।'))
  const total = opts.part?.total ?? pages.length

  const filename = opts.filename ?? 'document'

  const selected = opts.range?.trim()
    ? new Set(parsePageRange(opts.range.trim(), total))
    : new Set(Array.from({ length: total }, (_, i) => i))

  const mark = opts.watermark && (opts.watermark.picture || opts.watermark.text.trim()) ? opts.watermark : null
  const picture = mark?.picture
    ? await (mark.picture.kind === 'png' ? doc.embedPng(mark.picture.bytes) : doc.embedJpg(mark.picture.bytes))
    : null
  const watermark = mark && !picture ? oneLine(mark.text) : ''
  const header = opts.header?.trim() ? oneLine(opts.header) : ''
  const footer = opts.footer?.trim() ? oneLine(opts.footer) : ''
  const numbers = opts.numbers
  const skipped = numbers?.skipFirst ? 1 : 0
  const countTo = opts.countTo ?? total - skipped + (numbers?.startAt ?? 1) - 1
  const heavy = mark?.bold !== false
  const face = mark?.face ?? 'sans'
  const markFont =
    face === 'sans' || needsUnicodeFont(watermark)
      ? await embedTextFont(doc, watermark, { bold: heavy })
      : await doc.embedFont(FACES[face][heavy ? 1 : 0])
  // The date can bring letters of its own, so the font is chosen from the text as it will be drawn.
  const sample = { n: 1234567890, total, filename }
  const font = await embedTextFont(doc, [
    expandTokens(header, sample),
    expandTokens(footer, sample),
    numbers ? oneLine(numberLabel(numbers, 1234567890, 1234567890)) : '',
  ])

  const markColor = mark ? (parseHex(mark.color) ?? { r: 138, g: 143, b: 143 }) : null
  const ink = markColor ? rgb(markColor.r / 255, markColor.g / 255, markColor.b / 255) : rgb(0.5, 0.5, 0.5)

  pages.forEach((page, at) => {
    const index = opts.part?.index ?? at
    if (!selected.has(index)) return
    sealContent(page)
    const margin = Math.max(8, opts.margin || 0)

    const drawMark = (mark: WatermarkSpec, place: Size) => {
      const { width, height } = place
      const wanted = Math.max(6, mark.size || 0)
      let size: Size
      if (picture) {
        const wide = Math.min(1, Math.max(0.02, mark.width ?? 0.4)) * width
        size = { width: wide, height: (wide * picture.height) / picture.width }
      } else size = { width: markFont.widthOfTextAtSize(watermark, wanted), height: wanted * 0.72 }
      const angle = Number.isFinite(mark.angle) ? mark.angle : 0
      let scale = 1
      if (!mark.tile) {
        const edge = (mark.place ?? 'middle-center') === 'middle-center' ? 8 : margin
        const box = turnedBox(size, angle)
        scale = Math.min(1, Math.max(1, width - edge * 2) / box.width, Math.max(1, height - edge * 2) / box.height)
        size = { width: size.width * scale, height: size.height * scale }
      }
      const opacity = Math.min(1, Math.max(0.02, mark.opacity))
      const spots = mark.tile
        ? tileCentres(place, size, angle)
        : [markCentre(mark.place ?? 'middle-center', place, turnedBox(size, angle), margin)]
      for (const spot of spots) {
        const corner = cornerOf(spot, size, angle)
        if (picture)
          page.drawImage(picture, {
            ...corner,
            ...size,
            opacity,
            rotate: degrees(angle),
            blendMode: mark.clearWhite ? BlendMode.Multiply : undefined,
          })
        else
          page.drawText(watermark, {
            ...corner,
            size: wanted * scale,
            font: markFont,
            color: ink,
            opacity,
            rotate: degrees(angle),
          })
      }
    }

    if (mark?.behind) paint(page, (place) => drawMark(mark, place), true)

    // Everything is placed on the page as people see it: turned pages and pages with trimmed edges too.
    paint(page, (place) => {
      const { width, height } = place
      if (mark && !mark.behind) drawMark(mark, place)

      const ctx = { n: index + 1, total, filename }
      const chrome = rgb(0.35, 0.38, 0.38)
      if (header) {
        const text = expandTokens(header, ctx)
        const x = sideX(opts.headerSide ?? 'left', width, font.widthOfTextAtSize(text, 9), margin)
        page.drawText(text, { x, y: height - margin - 8, size: 9, font, color: chrome })
      }
      if (footer) {
        const text = expandTokens(footer, ctx)
        const x = sideX(opts.footerSide ?? 'left', width, font.widthOfTextAtSize(text, 9), margin)
        page.drawText(text, { x, y: margin, size: 9, font, color: chrome })
      }

      if (numbers && !(numbers.skipFirst && index === 0)) {
        const label = oneLine(numberLabel(numbers, numbers.startAt + index - skipped, countTo))
        const size = Math.max(6, numbers.size || 0)
        const [vertical, side] = numbers.placement.split('-') as ['top' | 'bottom', LineSide]
        page.drawText(label, {
          x: sideX(side, width, font.widthOfTextAtSize(label, size), margin),
          y: vertical === 'top' ? height - margin - size * 0.8 : margin,
          size,
          font,
          color: rgb(0.2, 0.22, 0.22),
        })
      }
    })
  })

  return doc.save()
}

/** Rotate selected pages by a quarter turn, keeping everything else intact. */
export async function rotatePages(
  bytes: Uint8Array,
  range: string,
  turns: number,
  notes?: CarryNotes,
): Promise<Uint8Array> {
  const { degrees } = await loadPdfLib()
  const doc = await openForChange(bytes, notes)
  const pages = doc.getPages()
  const selected = range.trim() ? parsePageRange(range.trim(), pages.length) : pages.map((_, i) => i)
  for (const index of selected) {
    const page = pages[index]
    const current = page.getRotation().angle
    page.setRotation(degrees((((current + turns * 90) % 360) + 360) % 360))
  }
  return doc.save()
}

/** Drop pages by 1-based range; the rest keep their order. */
export async function deletePages(bytes: Uint8Array, range: string, notes?: CarryNotes): Promise<Uint8Array> {
  const { doc: src } = await loadPdf(bytes)
  const count = src.getPageCount()
  const drop = new Set(parsePageRange(range, count))
  const keep = src.getPageIndices().filter((i) => !drop.has(i))
  if (!keep.length) throw new Error(inPageLanguage('That range would remove every page.', 'इससे सारे पेज हट जाएँगे।'))
  return (await takePages(src, keep, notes)).save()
}
