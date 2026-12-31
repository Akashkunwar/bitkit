import { PDFDocument, PDFDict, PDFHexString, PDFName, PDFRawStream, decodePDFRawStream } from '@cantoo/pdf-lib'
import { describe, expect, it } from 'vitest'
import { fillForm, listFormFields, type RefusedValue } from '../lib/pdfForm'

const N = PDFName.of.bind(PDFName)

/** Tick boxes with one name and an answer each, as Acrobat makes them. */
async function gender(written?: string[]): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  const page = doc.addPage([400, 600])
  const field = doc.getForm().createCheckBox('gender')
  const answers = ['Male', 'Female', 'Other']
  answers.forEach((_, i) => field.addToPage(page, { x: 40 + i * 60, y: 500, width: 14, height: 14 }))
  field.acroField.getWidgets().forEach((widget, i) => {
    const looks = widget.dict.lookup(N('AP'), PDFDict)
    for (const key of ['N', 'D']) {
      const set = looks.lookup(N(key), PDFDict)
      const yes = set.get(N('Yes'))!
      set.delete(N('Yes'))
      set.set(N(written ? String(i) : answers[i]), yes)
    }
  })
  if (written) field.acroField.dict.set(N('Opt'), doc.context.obj(written.map((text) => PDFHexString.fromText(text))))
  return doc.save()
}

async function states(bytes: Uint8Array): Promise<string[]> {
  const field = (await PDFDocument.load(bytes)).getForm().getCheckBox('gender')
  return [
    String(field.acroField.dict.get(N('V'))),
    ...field.acroField.getWidgets().map((widget) => String(widget.getAppearanceState())),
  ]
}

describe('tick boxes that share a name', () => {
  it('are one choice, and the box somebody ticks is the one that is saved', async () => {
    const [field] = await listFormFields(await gender())
    expect(field).toMatchObject({ type: 'radio', ticks: true, value: '', options: ['Male', 'Female', 'Other'] })
    expect(field.spots.map(({ option }) => option)).toEqual(['Male', 'Female', 'Other'])

    const filled = await fillForm(await gender(), { gender: 'Female' })
    expect(await states(filled)).toEqual(['/Female', '/Off', '/Female', '/Off'])
    expect((await listFormFields(filled))[0].value).toBe('Female')
    expect(await states(await fillForm(filled, { gender: '' }))).toEqual(['/Off', '/Off', '/Off', '/Off'])

    const refused: RefusedValue[] = []
    await fillForm(await gender(), { gender: 'Robot' }, { refused })
    expect(refused).toMatchObject([{ name: 'gender', why: 'option' }])
  })

  it('go by the answers the author wrote', async () => {
    const bytes = await gender(['पुरुष', 'महिला', 'अन्य'])
    expect((await listFormFields(bytes))[0].options).toEqual(['पुरुष', 'महिला', 'अन्य'])
    expect(await states(await fillForm(bytes, { gender: 'अन्य' }))).toEqual(['/2', '/Off', '/Off', '/2'])
  })

  it('stay a usual tick box when all of them mean the same', async () => {
    const doc = await PDFDocument.create()
    const field = doc.getForm().createCheckBox('gender')
    for (const x of [40, 80]) field.addToPage(doc.getPages()[0] ?? doc.addPage(), { x, y: 500, width: 14, height: 14 })
    const bytes = await doc.save()
    expect((await listFormFields(bytes))[0]).toMatchObject({ type: 'checkbox', ticks: false })
    expect(await states(await fillForm(bytes, { gender: 'true' }))).toEqual(['/Yes', '/Yes', '/Yes'])
  })
})

it('keeps a password for the reader of the form, but does not print it', async () => {
  const doc = await PDFDocument.create()
  const field = doc.getForm().createTextField('pin')
  field.enablePassword()
  field.addToPage(doc.addPage(), { x: 40, y: 500, width: 100, height: 20 })
  const out = await PDFDocument.load(await fillForm(await doc.save(), { pin: 'Zebra' }))
  const saved = out.getForm().getTextField('pin')
  expect(saved.getText()).toBe('Zebra')
  const look = saved.acroField.getWidgets()[0].dict.lookup(N('AP'), PDFDict).lookup(N('N'))
  expect(look).toBeInstanceOf(PDFRawStream)
  const drawn = new TextDecoder().decode(decodePDFRawStream(look as PDFRawStream).decode())
  expect(drawn).toContain('<2A2A2A2A2A>')
})
