/**
 * Makes form fields, comments, drawings and signature pictures part of the page.
 *
 * Each of them lies on top of the page as an object of its own with a picture
 * of how it looks. The picture is drawn into the page and the object is taken
 * away. Marks that came without a picture, which some programs write, are drawn
 * here from their description.
 */
import { PDFBool, PDFDict, PDFRef, PDFStream, type PDFDocument, type PDFObject, type PDFPage } from '@cantoo/pdf-lib'
import * as lib from '@cantoo/pdf-lib'
import { drawFields } from './pdfForm'
import { embedTextFont, startsFromRight, wrapToWidth } from './pdfFonts'
import { arrowHead } from './pdfMarks'
import { pdfNumber } from './pdfContent'
import { loadPdf } from './pdfLoad'
import {
  annotationsOf,
  arrayAt,
  dictAt,
  filterAnnotations,
  isSigned,
  N,
  nameAt,
  numberAt,
  numbersAt,
  saveClean,
  sealContent,
  startAfresh,
  textAt,
} from './pdfObjects'

export type FlattenOptions = {
  /** Form fields, and the boxes signatures stand in. */
  fields: boolean
  /** Comments, highlights, drawings and stamps. */
  marks: boolean
  /** Links still work after flattening unless this is false. */
  links?: boolean
  /** Headings for a page at the end that lists what the comments say. Left out, the words go with the comments. */
  comments?: CommentWords
}

export type CommentWords = {
  title: string
  page: (number: number) => string
}

export type FlattenReport = {
  fields: number
  marks: number
  /** Certified digital signatures. Their picture stays, but they no longer prove anything. */
  signatures: number
  comments: number
  /** Comments whose words are not in the new file, because no list was asked for. */
  unlisted: number
  links: number
  /** Areas marked for blacking out where it was never done: the words are still there. */
  unfinishedRedactions: number
  /** Form made for Adobe software only. What it shows there may differ from its ordinary fields. */
  xfa: boolean
}

const HIDDEN = 2
const NO_VIEW = 32
const LINK_KINDS = new Set(['Link'])
/** The window a comment opens in. It belongs to the comment and has nothing to draw. */
const WINDOWS = new Set(['Popup'])
/** Things to play or to open, which would be lost as a picture. */
const LEFT_ALONE = new Set(['FileAttachment', 'Sound', 'Movie', 'Screen', '3D', 'RichMedia'])

/** The picture an annotation shows now, or null when it shows nothing, such as an unticked box. */
export function lookOf(doc: PDFDocument, note: PDFDict): PDFRef | null {
  const { context } = doc
  const looks = dictAt(context, note.get(N('AP')))
  const normal = looks?.get(N('N'))
  const found = normal && context.lookup(normal)
  const asRef = (value: PDFObject | undefined): PDFRef | null => {
    const stream = value && context.lookup(value)
    if (!(stream instanceof PDFStream)) return null
    return value instanceof PDFRef ? value : context.register(stream)
  }
  if (found instanceof PDFStream) return asRef(normal)
  // One look for each state: the annotation says which state it is in.
  return found instanceof PDFDict ? asRef(found.get(N(nameAt(context, note.get(N('AS'))) ?? 'Off'))) : null
}

/** Draws a picture into the page where its annotation stood. */
function drawLook(page: PDFPage, look: PDFRef, rect: number[], blend?: string): boolean {
  const { context } = page.doc
  const { dict } = context.lookup(look, PDFStream)
  const box = numbersAt(context, dict.get(N('BBox'))) ?? [
    0,
    0,
    Math.abs(rect[2] - rect[0]),
    Math.abs(rect[3] - rect[1]),
  ]
  const [a, b, c, d, e, f] = numbersAt(context, dict.get(N('Matrix'))) ?? [1, 0, 0, 1, 0, 0]
  const corners = [
    [box[0], box[1]],
    [box[2], box[1]],
    [box[0], box[3]],
    [box[2], box[3]],
  ].map(([x, y]) => [a * x + c * y + e, b * x + d * y + f])
  const xs = corners.map((corner) => corner[0])
  const ys = corners.map((corner) => corner[1])
  const width = Math.max(...xs) - Math.min(...xs)
  const height = Math.max(...ys) - Math.min(...ys)
  if (!width || !height || ![width, height].every(Number.isFinite)) return false
  const scaleX = Math.abs(rect[2] - rect[0]) / width
  const scaleY = Math.abs(rect[3] - rect[1]) / height
  if (!dict.has(N('Subtype'))) dict.set(N('Subtype'), N('Form'))
  const mix = blend
    ? [lib.setGraphicsState(page.node.newExtGState('Mix', context.obj({ Type: 'ExtGState', BM: blend })))]
    : []
  page.pushOperators(
    lib.pushGraphicsState(),
    ...mix,
    lib.concatTransformationMatrix(
      scaleX,
      0,
      0,
      scaleY,
      Math.min(rect[0], rect[2]) - Math.min(...xs) * scaleX,
      Math.min(rect[1], rect[3]) - Math.min(...ys) * scaleY,
    ),
    lib.drawObject(page.node.newXObject('Flat', look)),
    lib.popGraphicsState(),
  )
  return true
}

type Paint = { page: PDFPage; note: PDFDict; colour: string; fill: string | null; width: number; alpha: number }

/** "1 0 0 RG" from a colour given as grey, RGB or CMYK. */
function colourOps(values: number[] | null, stroke: boolean): string | null {
  const sign = values && { 1: 'g', 3: 'rg', 4: 'k' }[values.length]
  return sign ? `${values.map(pdfNumber).join(' ')} ${stroke ? sign.toUpperCase() : sign}` : null
}

const num = pdfNumber
const path = (points: number[]): string => {
  let out = ''
  for (let i = 0; i + 1 < points.length; i += 2) out += `${num(points[i])} ${num(points[i + 1])} ${i ? 'l' : 'm'} `
  return out
}

function oval([x1, y1, x2, y2]: number[]): string {
  const [cx, cy, rx, ry] = [(x1 + x2) / 2, (y1 + y2) / 2, (x2 - x1) / 2, (y2 - y1) / 2]
  const k = 0.5523
  const at = (x: number, y: number) => `${num(cx + rx * x)} ${num(cy + ry * y)}`
  const curves = [
    [at(1, k), at(k, 1), at(0, 1)],
    [at(-k, 1), at(-1, k), at(-1, 0)],
    [at(-1, -k), at(-k, -1), at(0, -1)],
    [at(k, -1), at(1, -k), at(1, 0)],
  ]
  return `${at(1, 0)} m ${curves.map((curve) => `${curve.join(' ')} c`).join(' ')} h `
}

/** The drawing instructions of a mark that brought no picture. Null when there is nothing to go by. */
function describe(kind: string, { page, note, colour, fill, width }: Paint): { ops: string; blend?: string } | null {
  const { context } = page.doc
  const read = (key: string) => numbersAt(context, note.get(N(key)))
  const rect = read('Rect') ?? []
  const quads = read('QuadPoints') ?? []
  const line = `${num(width)} w `
  const closed = (shape: string) => `${fill ? `${fill} ` : ''}${line}${shape}${fill ? (width ? 'B' : 'f') : 'S'}`
  const inner = [rect[0] + width / 2, rect[1] + width / 2, rect[2] - width / 2, rect[3] - width / 2]

  if (kind === 'Highlight' || kind === 'Underline' || kind === 'StrikeOut' || kind === 'Squiggly') {
    let ops = ''
    for (let i = 0; i + 7 < quads.length; i += 8) {
      // Corners as programs write them: top left, top right, bottom left, bottom right.
      const [ax, ay, bx, by, cx, cy, dx, dy] = quads.slice(i, i + 8)
      const between = (part: number) => [
        cx + (ax - cx) * part,
        cy + (ay - cy) * part,
        dx + (bx - dx) * part,
        dy + (by - dy) * part,
      ]
      if (kind === 'Highlight') {
        ops += `${path([ax, ay, bx, by, dx, dy, cx, cy])}h f `
        continue
      }
      const thick = Math.max(0.6, Math.hypot(ax - cx, ay - cy) * 0.06)
      const [x1, y1, x2, y2] = between(kind === 'StrikeOut' ? 0.42 : 0.08)
      if (kind !== 'Squiggly') {
        ops += `${num(thick)} w ${path([x1, y1, x2, y2])}S `
        continue
      }
      const length = Math.hypot(x2 - x1, y2 - y1)
      const [ux, uy] = length ? [(x2 - x1) / length, (y2 - y1) / length] : [1, 0]
      const wave: number[] = []
      for (let at = 0, up = 1; at <= length && wave.length < 4000; at += thick * 2.5, up = -up) {
        wave.push(x1 + ux * at - uy * up * thick, y1 + uy * at + ux * up * thick)
      }
      ops += `${num(thick)} w ${path(wave)}S `
    }
    return ops ? { ops, blend: kind === 'Highlight' ? 'Multiply' : undefined } : null
  }
  if (kind === 'Square' && rect.length === 4) {
    return {
      ops: closed(`${num(inner[0])} ${num(inner[1])} ${num(inner[2] - inner[0])} ${num(inner[3] - inner[1])} re `),
    }
  }
  if (kind === 'Circle' && rect.length === 4) return { ops: closed(oval(inner)) }
  if (kind === 'Ink') {
    const strokes = arrayAt(context, note.get(N('InkList')))?.asArray() ?? []
    const lines = strokes.map((stroke) => numbersAt(context, stroke) ?? []).filter((points) => points.length > 3)
    return lines.length ? { ops: `${line}1 J 1 j ${lines.map((points) => `${path(points)}S`).join(' ')}` } : null
  }
  if (kind === 'Polygon' || kind === 'PolyLine') {
    const points = read('Vertices') ?? []
    if (points.length < 4) return null
    return { ops: kind === 'Polygon' ? closed(`${path(points)}h `) : `${line}${path(points)}S` }
  }
  if (kind === 'Line') {
    const points = read('L') ?? []
    if (points.length < 4) return null
    const ends = (arrayAt(context, note.get(N('LE')))?.asArray() ?? []).map((end) =>
      /Arrow/.test(nameAt(context, end) ?? ''),
    )
    const [from, to] = [
      { x: points[0], y: points[1] },
      { x: points[2], y: points[3] },
    ]
    const heads = [ends[0] && arrowHead(to, from, width), ends[1] && arrowHead(from, to, width)].flatMap(
      (head) => head || [],
    )
    const tips = heads.map(({ points: tip }) => `${path(tip.flatMap(({ x, y }) => [x, y]))}h f`)
    return {
      ops: `${line}${path(points)}S ${colour.replace(/[A-Z]+$/, (sign) => sign.toLowerCase())} ${tips.join(' ')}`,
    }
  }
  return null
}

/** Draws a mark from its description. */
async function drawMark(page: PDFPage, note: PDFDict, kind: string): Promise<boolean> {
  const { context } = page.doc
  const style = dictAt(context, note.get(N('BS')))
  const width = numberAt(context, style?.get(N('W'))) ?? numbersAt(context, note.get(N('Border')))?.[2] ?? 1
  const marker = ['Highlight', 'Underline', 'StrikeOut', 'Squiggly'].includes(kind)
  const own = numbersAt(context, note.get(N('C')))
  // A shape with an empty colour has no outline.
  const colour = colourOps(own ?? (marker ? [1, 0.85, 0] : [0, 0, 0]), true) ?? '0 G'
  const paint: Paint = {
    page,
    note,
    colour,
    fill: colourOps(numbersAt(context, note.get(N('IC'))), false),
    width: own && !own.length && !marker ? 0 : Math.min(200, Math.max(0, width)),
    alpha: numberAt(context, note.get(N('CA'))) ?? 1,
  }
  const rect = numbersAt(context, note.get(N('Rect')))
  if (kind === 'FreeText' && rect?.length === 4) return drawWords(page, note, rect)
  const made = describe(kind, paint)
  if (!made) return false
  const state = context.obj({ Type: 'ExtGState', CA: paint.alpha, ca: paint.alpha })
  if (made.blend) state.set(N('BM'), N(made.blend))
  const solid = colour.replace(/[A-Z]+$/, (sign) => sign.toLowerCase())
  const name = page.node.newExtGState('Mark', state).asString()
  const start = kind === 'Highlight' ? solid : colour
  page.node.addContentStream(context.register(context.flateStream(`q ${name} gs ${start} ${made.ops} Q\n`)))
  // Later instructions must go after this, not into the stream before it.
  startAfresh(page)
  return true
}

/** Text typed onto the page by a program that did not draw it. */
async function drawWords(page: PDFPage, note: PDFDict, rect: number[]): Promise<boolean> {
  const { context } = page.doc
  const text = textAt(context, note.get(N('Contents')))?.trim()
  if (!text) return false
  const look = textAt(context, note.get(N('DA'))) ?? ''
  const size = Math.min(144, Number(/([\d.]+)\s+Tf/.exec(look)?.[1]) || 12)
  const values = /((?:[\d.]+\s+){1,4})(?:g|rg|k)\b/.exec(look)?.[1].trim().split(/\s+/).map(Number) ?? [0]
  const colour =
    values.length === 3
      ? lib.rgb(values[0], values[1], values[2])
      : values.length === 4
        ? lib.cmyk(values[0], values[1], values[2], values[3])
        : lib.grayscale(Math.min(1, values[0] || 0))
  const font = await embedTextFont(page.doc, text)
  const [left, bottom, right, top] = [
    Math.min(rect[0], rect[2]),
    Math.min(rect[1], rect[3]),
    Math.max(rect[0], rect[2]),
    Math.max(rect[1], rect[3]),
  ]
  let y = top - 2
  const align = numberAt(context, note.get(N('Q'))) ?? 0
  for (const line of wrapToWidth(font, text, size, right - left - 4)) {
    y -= size * 1.2
    if (y < bottom - size) break
    const room = right - left - 4 - font.widthOfTextAtSize(line, size)
    const x = left + 2 + room * (align === 1 ? 0.5 : align === 2 || startsFromRight(line) ? 1 : 0)
    page.drawText(line, { x, y: y + size * 0.22, size, font, color: colour })
  }
  return true
}

const clean = (text: string) => text.replace(/\r\n?/g, '\n').trim()

/** Every comment with something written in it, in reading order. */
export function readComments(doc: PDFDocument): { page: number; author: string; text: string }[] {
  const { context } = doc
  return doc.getPages().flatMap((page, index) => {
    const notes = annotationsOf(page).flatMap((note) => {
      const kind = nameAt(context, note.get(N('Subtype'))) ?? ''
      if (['Widget', 'Link', 'Popup', 'FreeText'].includes(kind)) return []
      const text = clean(textAt(context, note.get(N('Contents'))) ?? '')
      const rect = numbersAt(context, note.get(N('Rect'))) ?? [0, 0, 0, 0]
      return text ? [{ page: index, author: clean(textAt(context, note.get(N('T'))) ?? ''), text, top: rect[3] }] : []
    })
    return notes.sort((a, b) => b.top - a.top).map(({ top: _top, ...note }) => note)
  })
}

const PAPER: [number, number] = [595.28, 841.89]
const EDGE = 50

async function listComments(
  doc: PDFDocument,
  comments: ReturnType<typeof readComments>,
  words: CommentWords,
): Promise<void> {
  const lines = comments.map(({ page, author, text }) => ({
    head: [words.page(page + 1), author].filter(Boolean).join(' · '),
    text,
  }))
  const plain = await embedTextFont(
    doc,
    lines.map(({ text }) => text),
  )
  const bold = await embedTextFont(doc, [words.title, ...lines.map(({ head }) => head)], { bold: true })
  let page = doc.addPage(PAPER)
  let y = PAPER[1] - EDGE
  const write = (text: string, size: number, font: typeof plain, tone: number) => {
    for (const line of wrapToWidth(font, text, size, PAPER[0] - EDGE * 2)) {
      if (y - size * 1.5 < EDGE) {
        page = doc.addPage(PAPER)
        y = PAPER[1] - EDGE
      }
      y -= size * 1.5
      const x = startsFromRight(line) ? PAPER[0] - EDGE - font.widthOfTextAtSize(line, size) : EDGE
      page.drawText(line, { x, y, size, font, color: lib.grayscale(tone) })
    }
  }
  write(words.title, 18, bold, 0.1)
  for (const { head, text } of lines) {
    y -= 10
    write(head, 9.5, bold, 0.4)
    write(text, 11, plain, 0.1)
  }
}

/** Flattens a document that is open. The parts of the form that are left without boxes go too. */
export async function flattenDocument(doc: PDFDocument, options: FlattenOptions): Promise<FlattenReport> {
  const { context, catalog } = doc
  const report: FlattenReport = {
    fields: 0,
    marks: 0,
    signatures: 0,
    comments: 0,
    unlisted: 0,
    links: 0,
    unfinishedRedactions: 0,
    xfa: false,
  }
  const form = dictAt(context, catalog.get(N('AcroForm')))
  report.xfa = Boolean(form?.has(N('XFA')))
  if (options.fields && form) {
    const redraw = context.lookup(form.get(N('NeedAppearances'))) === PDFBool.True
    if (redraw) for (const field of doc.getForm().getFields()) doc.getForm().markFieldAsDirty(field.ref)
    try {
      await drawFields(doc)
    } catch (err) {
      // The looks the file came with are better than no file.
      console.warn('Some form fields could not be redrawn', err)
    }
  }
  const comments = options.marks ? readComments(doc) : []

  for (const page of doc.getPages()) {
    let sealed = false
    for (const note of annotationsOf(page)) {
      const kind = nameAt(context, note.get(N('Subtype'))) ?? ''
      const widget = kind === 'Widget'
      if (LINK_KINDS.has(kind) || WINDOWS.has(kind) || LEFT_ALONE.has(kind)) continue
      if (widget ? !options.fields : !options.marks) continue
      if (kind === 'Redact') report.unfinishedRedactions += 1
      const signed = widget && isSigned(doc, note)
      if (signed) report.signatures += 1
      if (widget) report.fields += 1
      else report.marks += 1
      if ((numberAt(context, note.get(N('F'))) ?? 0) & (HIDDEN | NO_VIEW)) continue
      if (!sealed) sealContent(page)
      sealed = true
      const rect = numbersAt(context, note.get(N('Rect')))
      const look = lookOf(doc, note)
      const drawn =
        look && rect && rect.length > 3 && drawLook(page, look, rect, kind === 'Highlight' ? 'Multiply' : undefined)
      if (!drawn && !widget) await drawMark(page, note, kind)
    }
    filterAnnotations(page, (note) => {
      const kind = nameAt(context, note.get(N('Subtype'))) ?? ''
      if (LINK_KINDS.has(kind)) {
        if (options.links === false) report.links += 1
        return options.links !== false
      }
      if (LEFT_ALONE.has(kind)) return true
      return kind === 'Widget' ? !options.fields : !options.marks
    })
  }

  if (options.fields) {
    catalog.delete(N('AcroForm'))
    // Seals and rights that were tied to the signatures.
    for (const key of ['Perms', 'DSS']) catalog.delete(N(key))
  }
  if (!options.comments) report.unlisted = comments.length
  else if (comments.length) {
    report.comments = comments.length
    await listComments(doc, comments, options.comments)
  }
  return report
}

export type Flattenable = {
  pages: number
  fields: number
  marks: number
  comments: number
  links: number
  signatures: number
  xfa: boolean
}

/** What there is to flatten in a file. */
export async function findFlattenable(bytes: Uint8Array): Promise<Flattenable> {
  const { doc } = await loadPdf(bytes)
  const { context } = doc
  const found = { fields: 0, marks: 0, links: 0, signatures: 0 }
  const pages = doc.getPages()
  for (const page of pages) {
    for (const note of annotationsOf(page)) {
      const kind = nameAt(context, note.get(N('Subtype'))) ?? ''
      if (kind === 'Widget') {
        found.fields += 1
        if (isSigned(doc, note)) found.signatures += 1
      } else if (kind === 'Link') found.links += 1
      else if (!WINDOWS.has(kind) && !LEFT_ALONE.has(kind)) found.marks += 1
    }
  }
  const xfa = Boolean(dictAt(context, doc.catalog.get(N('AcroForm')))?.has(N('XFA')))
  return { ...found, pages: pages.length, comments: readComments(doc).length, xfa }
}

export async function flattenPdf(
  bytes: Uint8Array,
  options: FlattenOptions,
): Promise<{ bytes: Uint8Array; note: FlattenReport }> {
  const { doc } = await loadPdf(bytes)
  const note = await flattenDocument(doc, options)
  // The old boxes would otherwise stay in the file, with everything typed into them.
  return { bytes: await saveClean(doc), note }
}
