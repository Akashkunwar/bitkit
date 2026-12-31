import { describe, expect, it } from 'vitest'
import { PDFDocument, PDFHexString, PDFName, PDFRawStream, PDFString, decodePDFRawStream } from '@cantoo/pdf-lib'
import { flattenDocument, flattenPdf } from '../lib/pdfFlatten'
import { fillForm } from '../lib/pdfForm'
import { nUpPdf } from '../lib/pdfPageTools'

const N = (value: string) => PDFName.of(value)

/** One of every mark a program may leave without a picture, and a small form. */
async function marked(): Promise<PDFDocument> {
  const doc = await PDFDocument.create()
  const page = doc.addPage([400, 400])
  page.drawText('Some words on the page', { x: 40, y: 350, size: 16 })
  const add = (note: Record<string, unknown>) =>
    page.node.addAnnot(doc.context.register(doc.context.obj({ Type: 'Annot', F: 4, ...note } as never)))
  const quad = [40, 366, 120, 366, 40, 346, 120, 346]
  add({ Subtype: 'Highlight', Rect: [40, 346, 120, 366], QuadPoints: quad, C: [1, 1, 0] })
  add({
    Subtype: 'Squiggly',
    Rect: [130, 346, 210, 366],
    QuadPoints: quad.map((v, i) => (i % 2 ? v : v + 90)),
    C: [1, 0, 0],
  })
  add({ Subtype: 'Square', Rect: [40, 280, 100, 320], C: [0, 0, 1], IC: [0.8, 0.9, 1], BS: { W: 3 } })
  add({ Subtype: 'Circle', Rect: [120, 280, 180, 320], C: [0, 0.5, 0] })
  add({
    Subtype: 'Line',
    Rect: [200, 280, 300, 320],
    L: [200, 285, 300, 315],
    LE: ['None', 'ClosedArrow'],
    C: [1, 0, 0],
    BS: { W: 2 },
  })
  add({ Subtype: 'Ink', Rect: [40, 220, 100, 260], InkList: [[40, 220, 70, 260, 100, 220]], C: [0.5, 0, 0.5] })
  add({
    Subtype: 'FreeText',
    Rect: [120, 220, 300, 260],
    Contents: PDFString.of('Typed note'),
    DA: PDFString.of('1 0 0 rg /Helv 14 Tf'),
  })
  add({
    Subtype: 'Text',
    Rect: [320, 340, 340, 360],
    Contents: PDFHexString.fromText('Please check'),
    T: PDFString.of('Ravi'),
  })
  add({ Subtype: 'Link', Rect: [40, 340, 60, 350], A: { S: 'URI', URI: PDFString.of('https://example.com') } })
  add({ Subtype: 'Ink', F: 2, Rect: [0, 0, 9, 9], InkList: [[0, 0, 9, 9]], C: [0, 1, 1] })
  const form = doc.getForm()
  const name = form.createTextField('name')
  name.setText('Asha')
  name.addToPage(page, { x: 40, y: 150, width: 150, height: 24 })
  const box = form.createCheckBox('box')
  box.addToPage(page, { x: 210, y: 150, width: 24, height: 24 })
  box.check()
  return PDFDocument.load(await doc.save())
}

const kinds = (doc: PDFDocument, page = 0) =>
  (doc.getPage(page).node.Annots()?.asArray() ?? []).map((ref) =>
    String((doc.context.lookup(ref) as unknown as { get: (key: PDFName) => unknown }).get(N('Subtype'))),
  )
const content = (doc: PDFDocument) =>
  doc.context
    .enumerateIndirectObjects()
    .map(([, object]) =>
      object instanceof PDFRawStream ? new TextDecoder('latin1').decode(decodePDFRawStream(object).decode()) : '',
    )
    .join('\n')

describe('flattening a PDF', () => {
  it('draws marks and fields into the page and leaves links working', async () => {
    const doc = await marked()
    const words = { title: 'Comments', page: (n: number) => `Page ${n}` }
    const report = await flattenDocument(doc, { fields: true, marks: true, comments: words })
    expect(report).toMatchObject({ fields: 2, marks: 9, comments: 1, signatures: 0, unfinishedRedactions: 0 })
    const bytes = await doc.save()
    const out = await PDFDocument.load(bytes)
    expect(kinds(out)).toEqual(['/Link'])
    expect(out.catalog.has(N('AcroForm'))).toBe(false)
    expect(out.getPageCount()).toBe(2)
    const drawn = content(out)
    expect(drawn).toContain('1 1 0 rg 40 366 m')
    expect(drawn).toContain('0.5 0 0.5 RG')
    // Marked as hidden, so nobody saw it before either.
    expect(drawn).not.toContain('0 1 1 RG')
  })

  it('leaves nothing of the form or the comments in the saved file', async () => {
    const source = await (await marked()).save({ useObjectStreams: false })
    const { bytes } = await flattenPdf(source, { fields: true, marks: true })
    const words = new TextDecoder('latin1').decode(
      await (await PDFDocument.load(bytes)).save({ useObjectStreams: false }),
    )
    expect(words).not.toMatch(/\/Widget|\/Popup|\/FT|\/InkList/)
  })

  it('can leave the form alone, or the marks', async () => {
    const one = await marked()
    await flattenDocument(one, { fields: false, marks: true })
    expect(kinds(one)).toEqual(['/Link', '/Widget', '/Widget'])
    expect(one.getForm().getFields()).toHaveLength(2)
    const two = await marked()
    await flattenDocument(two, { fields: true, marks: false, links: false })
    expect(kinds(two)).not.toContain('/Widget')
    expect(kinds(two)).toHaveLength(9)
  })

  it('says when blacking out was marked but never done', async () => {
    const doc = await marked()
    doc.getPage(0).node.addAnnot(doc.context.register(doc.context.obj({ Subtype: 'Redact', Rect: [40, 340, 90, 360] })))
    expect((await flattenDocument(doc, { fields: false, marks: true })).unfinishedRedactions).toBe(1)
  })
})

describe('form fields in other languages', () => {
  it('are filled in and drawn, and leave a font for typing on', async () => {
    const bytes = await fillForm(await (await marked()).save(), { name: 'नमस्ते' })
    const doc = await PDFDocument.load(bytes)
    const field = doc.getForm().getTextField('name')
    expect(field.getText()).toBe('नमस्ते')
    expect(field.acroField.getDefaultAppearance()).toContain('/Helvetica')
  })
})

it('puts what was typed into a form on the sheet when several pages share one', async () => {
  const source = await (await marked()).save()
  const options = {
    count: 2,
    sheet: 'a4',
    orientation: 'auto',
    order: 'across',
    marginMm: 5,
    gutterMm: 5,
    borders: false,
  } as const
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const loading = getDocument({ data: await nUpPdf(source, options), verbosity: 0 })
  const { items } = await (await (await loading.promise).getPage(1)).getTextContent()
  expect(items.map((item) => ('str' in item ? item.str : '')).join(' ')).toContain('Asha')
  await loading.destroy()
})
