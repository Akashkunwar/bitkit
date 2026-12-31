import {
  PDFButton,
  PDFCheckBox,
  PDFDict,
  PDFDropdown,
  PDFHexString,
  PDFName,
  PDFOptionList,
  PDFRadioGroup,
  PDFSignature,
  PDFString,
  PDFTextField,
  type PDFDocument,
  type PDFField,
  type PDFFont,
  type PDFObject,
} from '@cantoo/pdf-lib'
import type { CarryNotes } from './pdfCarry'
import {
  chosen,
  isFillable,
  readableName,
  refusal,
  type FieldSpot,
  type FormFieldView,
  type RefusedValue,
} from './pdfFormField'
import { embedTextFont, needsUnicodeFont, wrapToWidth } from './pdfFonts'
import { loadPdf } from './pdfLoad'
import { arrayAt, dictAt, textAt } from './pdfObjects'
import { placeOfPage, rectToShare } from './pdfPagePlace'
import { openForChange } from './pdfPages'

export { isFillable, type FormFieldView, type RefusedValue } from './pdfFormField'

const name = PDFName.of.bind(PDFName)

/**
 * Compares against the classes themselves. Their names cannot be trusted: the
 * production build shortens `PDFTextField` to a letter or two.
 */
function fieldType(field: PDFField): FormFieldView['type'] {
  if (field instanceof PDFTextField) return 'text'
  if (tickAnswers(field)) return 'radio'
  if (field instanceof PDFCheckBox) return 'checkbox'
  if (field instanceof PDFDropdown || field instanceof PDFOptionList) return 'dropdown'
  if (field instanceof PDFRadioGroup) return 'radio'
  if (field instanceof PDFSignature) return 'signature'
  if (field instanceof PDFButton) return 'button'
  return 'other'
}

type TickAnswer = { label: string; on: PDFName | undefined }

/**
 * Tick boxes can share one name and each stand for an answer of its own, such
 * as Male, Female and Other. Ticking one then clears the rest, as with a
 * choice. pdf-lib knows only the first of them. Null for a usual tick box.
 */
function tickAnswers(field: PDFField): TickAnswer[] | null {
  if (!(field instanceof PDFCheckBox)) return null
  const ons = field.acroField.getWidgets().map((widget) => widget.getOnValue())
  const different = new Set(ons.filter((on) => on !== undefined))
  if (different.size < 2) return null
  const written = field.acroField.getExportValues()?.map((value) => value.decodeText()) ?? []
  // The written answers are only of use when they tell the boxes apart.
  const clear = written.length === ons.length && new Set(written).size === different.size
  return ons.map((on, i) => ({ on, label: clear ? written[i] : (on?.decodeText() ?? '') }))
}

function pickTick(field: PDFCheckBox, answers: TickAnswer[], next: string): void {
  const off = name('Off')
  const on = answers.find(({ label }) => next && label === next)?.on ?? off
  field.acroField.dict.set(name('V'), on)
  field.acroField.getWidgets().forEach((widget, i) => widget.setAppearanceState(answers[i].on === on ? on : off))
}

type ChoiceField = PDFDropdown | PDFOptionList

function isChoiceField(field: PDFField): field is ChoiceField {
  return field instanceof PDFDropdown || field instanceof PDFOptionList
}

/**
 * The chosen entries by the names a visitor sees. A list can store a short code
 * for each name, such as "MH" for "Maharashtra", and pdf-lib gives back the code.
 */
function selectedLabels(field: ChoiceField): string[] {
  const choices = field.acroField.getOptions()
  return field.getSelected().map((stored) => {
    const match = choices.find(({ value }) => value.decodeText() === stored)
    return match ? (match.display || match.value).decodeText() : stored
  })
}

function readValue(field: PDFField): string {
  try {
    if (field instanceof PDFTextField) return field.getText() ?? ''
    const ticks = tickAnswers(field)
    if (ticks) {
      const now = (field as PDFCheckBox).acroField.getValue()
      return ticks.find(({ on }) => on === now)?.label ?? ''
    }
    if (field instanceof PDFCheckBox) return field.isChecked() ? 'true' : 'false'
    if (isChoiceField(field)) return selectedLabels(field).join('\n')
    if (field instanceof PDFRadioGroup) return field.getSelected() ?? ''
  } catch {
    return ''
  }
  return ''
}

function readOptions(field: PDFField): string[] | undefined {
  try {
    const ticks = tickAnswers(field)
    if (ticks) return [...new Set(ticks.flatMap(({ on, label }) => (on ? [label] : [])))]
    if (field instanceof PDFRadioGroup) return field.getOptions()
    if (isChoiceField(field)) {
      // A list that takes typed text can hold an answer that is not one of its own.
      return [...new Set([...field.getOptions(), ...selectedLabels(field)])]
    }
  } catch {
    return undefined
  }
  return undefined
}

function writeValue(field: PDFField, next: string): void {
  const ticks = tickAnswers(field)
  if (field instanceof PDFTextField) field.setText(next)
  else if (ticks) pickTick(field as PDFCheckBox, ticks, next)
  else if (field instanceof PDFCheckBox) {
    // A box that came without looks needs them first, or it is ticked in name only.
    if (!field.acroField.getOnValue()) field.defaultUpdateAppearances()
    if (next === 'true' || next === 'on' || next === '1') field.check()
    else field.uncheck()
  } else if (isChoiceField(field)) {
    if (!next) return field.clear()
    const picked = field instanceof PDFOptionList && field.isMultiselect() ? chosen(next) : [next]
    field.select(picked)
    // Point at the list's own entries, byte for byte: some readers show nothing when the two differ.
    const choices = field.acroField.getOptions()
    const own = picked.map((one) => choices.find(({ value, display }) => (display || value).decodeText() === one))
    const { dict } = field.acroField
    if (own.every((entry) => entry !== undefined)) {
      const stored = own.map(({ value }) => value.clone())
      dict.set(name('V'), stored.length === 1 ? stored[0] : dict.context.obj(stored))
    }
  } else if (field instanceof PDFRadioGroup) {
    if (next) field.select(next)
    else field.clear()
  }
}

/** The words a field shows, read before pdf-lib draws them. */
function shownText(field: PDFField): string[] {
  try {
    if (field instanceof PDFTextField) return [field.getText() ?? '']
    // An open list shows all of its choices, not only the chosen one.
    if (field instanceof PDFOptionList) return field.getOptions()
    if (field instanceof PDFDropdown) return selectedLabels(field)
    if (field instanceof PDFButton) {
      return field.acroField
        .getWidgets()
        .map((widget) => widget.getAppearanceCharacteristics()?.getCaptions().normal ?? '')
    }
  } catch {
    /* A field that cannot be read is drawn as it was. */
  }
  return []
}

/**
 * Hindi and some other scripts need taller lines than the font a form was made
 * with, so a second line would be cut off. Makes such text only as small as it has to be.
 */
function fitLines(field: PDFTextField, font: PDFFont): void {
  const [widget] = field.acroField.getWidgets()
  const given = widget?.getDefaultAppearance() ?? field.acroField.getDefaultAppearance() ?? ''
  const asked = Number(/([\d.]+)\s+Tf\b/.exec(given)?.[1] ?? 0)
  // Without a size of its own the text is fitted anyway.
  if (!field.isMultiline() || !asked) return
  const { width, height } = widget.getRectangle()
  const text = field.getText() ?? ''
  const fits = (size: number) =>
    // The last line needs room below it for its vowel signs.
    (wrapToWidth(font, text, size, width - 4).length * 1.2 + 0.2) * font.heightAtSize(size) <= height - 4
  let size = asked
  while (size > 6 && !fits(size)) size -= 0.5
  if (size < asked) field.setFontSize(size)
}

/**
 * Redraws every field that changed or has no picture yet. pdf-lib draws the
 * stored value, so a list that stores codes holds its names while it is drawn,
 * and a password holds stars.
 */
export async function drawFields(pdf: PDFDocument): Promise<void> {
  const form = pdf.getForm()
  const waiting = form.getFields().filter((field) => field.needsAppearancesUpdate())
  const stored: { dict: PDFDict; value?: PDFObject }[] = []
  for (const field of waiting) {
    if (field instanceof PDFTextField && field.isPassword() && field.getText()) {
      // The letters of a password do not belong on the page.
      const { dict } = field.acroField
      stored.push({ dict, value: dict.get(name('V')) })
      dict.set(name('V'), PDFString.of('*'.repeat(field.getText()!.length)))
    }
    if (!isChoiceField(field)) continue
    const labels = selectedLabels(field).map((label) => PDFHexString.fromText(label))
    if (!labels.length) continue
    const { dict } = field.acroField
    stored.push({ dict, value: dict.get(name('V')) })
    dict.set(name('V'), labels.length === 1 ? labels[0] : dict.context.obj(labels))
  }

  const font = form.getDefaultFont()
  const others = waiting.flatMap((field) => {
    const texts = shownText(field)
    return texts.some(needsUnicodeFont) ? [{ field, texts }] : []
  })
  if (others.length) {
    const wide = await embedTextFont(
      pdf,
      others.flatMap(({ texts }) => texts),
    )
    for (const { field } of others) {
      if (field instanceof PDFTextField) fitLines(field, wide)
      field.defaultUpdateAppearances(wide)
      // That font holds only the letters drawn here. Whoever types in the field later needs the whole alphabet.
      for (const { dict } of [field.acroField, ...field.acroField.getWidgets()]) {
        const look = dict.lookup(name('DA'))
        if (look instanceof PDFString || look instanceof PDFHexString) {
          dict.set(name('DA'), PDFString.of(look.decodeText().replace(`/${wide.name}`, `/${font.name}`)))
        }
      }
    }
  }
  form.updateFieldAppearances(font)
  for (const { dict, value } of stored) {
    if (value) dict.set(name('V'), value)
    else dict.delete(name('V'))
  }

  // The redrawn fields name this font, and readers look it up in the form when somebody edits them.
  const { dict } = form.acroForm
  const child = (parent: PDFDict, key: string): PDFDict => {
    const found = parent.lookupMaybe(name(key), PDFDict)
    if (found) return found
    const made = dict.context.obj({})
    parent.set(name(key), made)
    return made
  }
  const fonts = child(child(dict, 'DR'), 'Font')
  if (!fonts.has(name(font.name))) fonts.set(name(font.name), font.ref)
}

/** Hidden, or never shown on a screen. */
const UNSEEN = (1 << 1) | (1 << 5)

function spotsOf(field: PDFField, pages: ReadonlyMap<PDFDict, number>, pdf: PDFDocument): FieldSpot[] {
  const widgets = field.acroField.getWidgets()
  const answers = field instanceof PDFRadioGroup ? (field.acroField.getExportValues() ?? null) : null
  const ticks = tickAnswers(field)
  return widgets.flatMap((widget, i): FieldSpot[] => {
    const page = pages.get(widget.dict)
    if (page === undefined || widget.getFlags() & UNSEEN) return []
    const place = placeOfPage(pdf.getPages()[page])
    const spot = { page, ...rectToShare(widget.getRectangle(), place) }
    if (ticks) return ticks[i].on ? [{ ...spot, option: ticks[i].label }] : []
    if (!(field instanceof PDFRadioGroup)) return [spot]
    const option = (answers?.[i] ?? widget.getOnValue())?.decodeText()
    return option === undefined ? [] : [{ ...spot, option }]
  })
}

/** On which page each box stands. Only some files say so in the box itself. */
function boxPages(pdf: PDFDocument): Map<PDFDict, number> {
  const found = new Map<PDFDict, number>()
  pdf.getPages().forEach((page, index) => {
    for (const item of arrayAt(pdf.context, page.node.get(name('Annots')))?.asArray() ?? []) {
      const box = dictAt(pdf.context, item)
      if (box) found.set(box, index)
    }
  })
  return found
}

function describe(field: PDFField, pages: ReadonlyMap<PDFDict, number>, pdf: PDFDocument): FormFieldView {
  const { dict } = field.acroField
  const tip = textAt(pdf.context, dict.get(name('TU')))
    ?.replace(/\s+/g, ' ')
    .trim()
  const actions = dictAt(pdf.context, dict.get(name('AA')) ?? field.acroField.getWidgets()[0]?.dict.get(name('AA')))
  const sums = !!actions?.has(name('C'))
  const text = field instanceof PDFTextField ? field : null
  let spots: FieldSpot[] = []
  try {
    spots = spotsOf(field, pages, pdf)
  } catch {
    /* A box without a place can still be filled from the list. */
  }
  return {
    name: field.getName(),
    label: tip || readableName(field.getName()),
    type: fieldType(field),
    ticks: tickAnswers(field) !== null,
    value: readValue(field),
    options: readOptions(field),
    lines: !!text?.isMultiline(),
    longest: text?.getMaxLength() || undefined,
    // A total that Adobe Reader would work out is often locked, and would stay empty here.
    locked: field.isReadOnly() && !sums,
    required: field.isRequired(),
    several: field instanceof PDFOptionList && field.isMultiselect(),
    open: field instanceof PDFDropdown && field.isEditable(),
    secret: !!text?.isPassword(),
    sums,
    spots,
  }
}

export async function listFormFields(bytes: Uint8Array): Promise<FormFieldView[]> {
  const { doc: pdf } = await loadPdf(bytes)
  const pages = boxPages(pdf)
  return pdf
    .getForm()
    .getFields()
    .map((field) => describe(field, pages, pdf))
}

export async function fillForm(
  bytes: Uint8Array,
  values: Record<string, string>,
  options: { flatten?: boolean; notes?: CarryNotes; refused?: RefusedValue[] } = {},
): Promise<Uint8Array> {
  const pdf = await openForChange(bytes, options.notes)
  const form = pdf.getForm()
  const none = new Map<PDFDict, number>()
  for (const field of form.getFields()) {
    const next = values[field.getName()]
    // Untouched fields keep exactly what they had, including text this library could not redraw.
    if (next === undefined || next === readValue(field)) continue
    const view = describe(field, none, pdf)
    if (!isFillable(view.type)) continue
    let why = refusal(view, next)
    try {
      if (!why) writeValue(field, next)
    } catch {
      why = 'failed'
    }
    if (why) options.refused?.push({ name: view.name, label: view.label, why, longest: view.longest })
  }
  await drawFields(pdf)
  if (options.flatten) {
    const { flattenDocument } = await import('./pdfFlatten')
    await flattenDocument(pdf, { fields: true, marks: false })
  }
  return pdf.save({ updateFieldAppearances: false })
}
