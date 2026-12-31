/** Puts fields to fill in on a PDF, or on new blank pages. */
import {
  PDFDocument,
  PDFHexString,
  PDFName,
  concatTransformationMatrix,
  popGraphicsState,
  pushGraphicsState,
  rgb,
  type PDFField,
  type PDFFont,
  type PDFPage,
} from '@cantoo/pdf-lib'
import type { CarryNotes } from './pdfCarry'
import { embedTextFont, needsUnicodeFont, wrapToWidth } from './pdfFonts'
import { drawFields } from './pdfForm'
import { choiceSpots, LABEL_SIZE, LABEL_GAP, type MadeField } from './formMake'
import { sealContent } from './pdfObjects'
import { openForChange } from './pdfPages'
import {
  placeOfPage,
  rectToShare,
  shareToRect,
  uprightMatrix,
  type PagePlace,
  type Rect,
  type Share,
} from './pdfPagePlace'

const INK = rgb(0.1, 0.1, 0.12)
const LINE = rgb(0.45, 0.47, 0.5)
const N = PDFName.of.bind(PDFName)

export type FormPlan = {
  /** Null to start from nothing. */
  source: Uint8Array | null
  /** Empty pages behind those of the source, in points. */
  blank: { width: number; height: number }[]
  fields: MadeField[]
}

export async function makeForm({ source, blank, fields }: FormPlan, notes?: CarryNotes): Promise<Uint8Array> {
  const pdf = source ? await openForChange(source, notes) : await PDFDocument.create()
  for (const { width, height } of blank) pdf.addPage([width, height])
  const pages = pdf.getPages()
  const form = pdf.getForm()
  const used = new Set(form.getFields().map((field) => field.getName()))
  const words = fields.flatMap(({ label, options, print }) => (print ? [label, ...options] : []))
  const font = words.some((word) => word.trim()) ? await embedTextFont(pdf, words) : null

  for (const [index, page] of pages.entries()) {
    const here = fields.filter((field) => field.page === index)
    if (!here.length) continue
    const place = placeOfPage(page)
    if (font && here.some(({ print }) => print)) {
      sealContent(page)
      page.pushOperators(pushGraphicsState(), concatTransformationMatrix(...uprightMatrix(place)))
      for (const field of here) if (field.print) drawWords(page, place, font, field)
      page.pushOperators(popGraphicsState())
    }
    // The key that goes to the next field follows the rows of the page.
    if (!page.node.has(N('Tabs'))) page.node.set(N('Tabs'), N('R'))
    for (const field of here) if (field.kind !== 'words') addField(pdf, page, place, field, used)
  }
  await drawFields(pdf)
  return pdf.save({ updateFieldAppearances: false })
}

/** Labels and answers that become part of the page. */
function drawWords(page: PDFPage, { width, height }: PagePlace, font: PDFFont, field: MadeField): void {
  const x = field.x * width
  const top = height - field.y * height
  const [w, h] = [field.w * width, field.h * height]
  const draw = (text: string, left: number, base: number, size: number) =>
    page.drawText(text, { x: left, y: base, size, font, color: INK })
  if (field.kind === 'words') {
    const size = field.size ?? 12
    wrapToWidth(font, field.label, size, w).forEach((line, i) => draw(line, x, top - size - i * size * 1.35, size))
    return
  }
  if (field.kind === 'tick') {
    draw(field.label, x + w + 6, top - h / 2 - LABEL_SIZE * 0.35, LABEL_SIZE)
    return
  }
  if (field.kind === 'signature')
    page.drawLine({ start: { x, y: top - h }, end: { x: x + w, y: top - h }, thickness: 0.8, color: LINE })
  draw(field.label, x, top + LABEL_GAP, LABEL_SIZE)
  if (field.kind === 'choice')
    for (const { option, x: sx, y: sy, w: sw, h: sh } of choiceSpots(field, { width, height }))
      draw(option, (sx + sw) * width + 5, height - (sy + sh / 2) * height - LABEL_SIZE * 0.35, LABEL_SIZE)
}

/** Dots split a name into levels, and two fields with one name would be one field. */
function freeName(label: string, used: Set<string>): string {
  const base = label.replace(/\./g, ' ').replace(/\s+/g, ' ').trim() || 'Field'
  let name = base
  for (let n = 2; used.has(name); n += 1) name = `${base} ${n}`
  used.add(name)
  return name
}

function addField(pdf: PDFDocument, page: PDFPage, place: PagePlace, made: MadeField, used: Set<string>): void {
  const form = pdf.getForm()
  const name = freeName(made.label, used)
  const rect = shareToRect(made, place)
  const look = { ...rect, borderWidth: 0.8, borderColor: LINE, textColor: INK, backgroundColor: undefined }
  if (made.kind === 'signature') return addSignature(pdf, page, place, made, name, rect)

  const lay = (field: PDFField, spots: Share[]) => {
    const boxes = field.acroField.getWidgets()
    spots.forEach((spot, i) => {
      boxes[i].setRectangle(shareToRect(spot, place))
      // On a page that is turned, the box turns back so that its text stands upright.
      if (place.turn) boxes[i].getOrCreateAppearanceCharacteristics().setRotation(place.turn * 90)
    })
    field.acroField.dict.set(N('TU'), PDFHexString.fromText(made.label.trim() || name))
    if (made.required) field.enableRequired()
  }

  if (made.kind === 'text' || made.kind === 'lines') {
    const field = form.createTextField(name)
    field.addToPage(page, look)
    if (made.kind === 'lines') field.enableMultiline()
    const tall = made.h * place.height
    field.setFontSize(made.kind === 'lines' ? 11 : Math.round(Math.min(12, Math.max(6, tall * 0.6))))
    lay(field, [made])
    field.defaultUpdateAppearances(form.getDefaultFont())
  } else if (made.kind === 'tick') {
    const field = form.createCheckBox(name)
    field.addToPage(page, look)
    lay(field, [made])
    field.defaultUpdateAppearances()
  } else if (made.kind === 'list') {
    const field = form.createDropdown(name)
    field.setOptions(made.options)
    field.addToPage(page, look)
    field.setFontSize(Math.round(Math.min(12, Math.max(6, made.h * place.height * 0.6))))
    lay(field, [made])
    if (!made.options.some(needsUnicodeFont)) field.defaultUpdateAppearances(form.getDefaultFont())
  } else {
    const field = form.createRadioGroup(name)
    const spots = choiceSpots(made, place)
    for (const { option } of spots) field.addOptionToPage(option, page, look)
    lay(field, spots)
    field.defaultUpdateAppearances()
  }
}

/** pdf-lib reads signature fields but cannot make them. */
function addSignature(
  pdf: PDFDocument,
  page: PDFPage,
  { turn }: PagePlace,
  { label, required }: MadeField,
  name: string,
  { x, y, width, height }: Rect,
): void {
  const { context } = pdf
  const box = context.obj({
    Type: 'Annot',
    Subtype: 'Widget',
    FT: 'Sig',
    F: 4,
    Ff: required ? 2 : 0,
    Rect: [x, y, x + width, y + height],
    P: page.ref,
    MK: turn ? { R: turn * 90 } : {},
  })
  box.set(N('T'), PDFHexString.fromText(name))
  box.set(N('TU'), PDFHexString.fromText(label.trim() || name))
  const ref = context.register(box)
  page.node.addAnnot(ref)
  pdf.getForm().acroForm.addField(ref)
}

export type PageOutline = { width: number; height: number; taken: Share[] }

/** The size of each page and where fields already stand, so that new ones do not cover them. */
export async function outlinePages(source: Uint8Array): Promise<PageOutline[]> {
  const pdf = await openForChange(source)
  return pdf.getPages().map((page) => {
    const place = placeOfPage(page)
    const taken = (page.node.Annots()?.asArray() ?? []).flatMap((item): Share[] => {
      const note = page.doc.context.lookup(item) as { get?: (key: PDFName) => unknown } | undefined
      if (note?.get?.(N('Subtype')) !== N('Widget')) return []
      const rect = page.doc.context.lookup(note.get(N('Rect')) as never) as { asRectangle?: () => Rect } | undefined
      return rect?.asRectangle ? [rectToShare(rect.asRectangle(), place)] : []
    })
    return { width: place.width, height: place.height, taken }
  })
}
