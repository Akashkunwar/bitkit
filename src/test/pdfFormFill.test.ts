import { PDFDocument, PDFHexString, PDFName, PDFString, degrees } from '@cantoo/pdf-lib'
import { describe, expect, it } from 'vitest'
import { fitField, makeProblem, newField, type MadeField, type MadeKind } from '../lib/formMake'
import { copyName, readValues, valuesToCsv, valuesToJson } from '../lib/formValues'
import { fillForm, listFormFields, type RefusedValue } from '../lib/pdfForm'
import { inReadingOrder, readableName, refusedValues, type FormFieldView } from '../lib/pdfFormField'
import { makeForm } from '../lib/pdfFormMake'
import { rectToShare, shareToRect } from '../lib/pdfPagePlace'

async function sample(): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  const page = doc.addPage([400, 600])
  const form = doc.getForm()
  const name = form.createTextField('applicant.fullName')
  name.addToPage(page, { x: 40, y: 500, width: 200, height: 20 })
  name.acroField.dict.set(PDFName.of('TU'), PDFHexString.fromText('आपका पूरा नाम'))
  const pin = form.createTextField('pin_code[0]')
  pin.addToPage(page, { x: 40, y: 450, width: 80, height: 20 })
  pin.setMaxLength(6)
  const id = form.createTextField('office_id')
  id.setText('A-17')
  id.addToPage(page, { x: 40, y: 400, width: 80, height: 20 })
  id.enableReadOnly()
  const total = form.createTextField('total')
  total.addToPage(page, { x: 40, y: 350, width: 80, height: 20 })
  total.enableReadOnly()
  total.acroField.dict.set(
    PDFName.of('AA'),
    doc.context.obj({ C: { S: 'JavaScript', JS: PDFString.of('event.value = 1') } }),
  )
  const langs = form.createOptionList('languages')
  langs.setOptions(['Hindi', 'Tamil', 'English'])
  langs.enableMultiselect()
  langs.addToPage(page, { x: 40, y: 250, width: 100, height: 60 })
  const city = form.createDropdown('city')
  city.setOptions(['Delhi', 'Pune'])
  city.addToPage(page, { x: 200, y: 450, width: 100, height: 20 })
  form.createCheckBox('agree').addToPage(page, { x: 40, y: 200, width: 14, height: 14 })
  const secret = form.createTextField('portal_password')
  secret.enablePassword()
  secret.addToPage(page, { x: 40, y: 150, width: 100, height: 20 })
  return doc.save()
}

const by = (fields: FormFieldView[], name: string) => fields.find((field) => field.name === name)!

describe('the fields of a form', () => {
  it('have the words of the author, or a readable name', async () => {
    const fields = await listFormFields(await sample())
    expect(by(fields, 'applicant.fullName').label).toBe('आपका पूरा नाम')
    expect(by(fields, 'pin_code[0]').label).toBe('Pin code')
    expect(readableName('form1[0].page1[0].dateOfBirth[0]')).toBe('Date of birth')
    expect(readableName('PAN')).toBe('PAN')
    expect(readableName('Text12')).toBe('Text 12')
  })

  it('say what they accept', async () => {
    const fields = await listFormFields(await sample())
    expect(by(fields, 'pin_code[0]').longest).toBe(6)
    expect(by(fields, 'office_id').locked).toBe(true)
    // Nothing here works out a total, so people have to be able to type it.
    expect(by(fields, 'total')).toMatchObject({ locked: false, sums: true })
    expect(by(fields, 'languages').several).toBe(true)
    expect(by(fields, 'portal_password').secret).toBe(true)
  })

  it('come in the order of the page', async () => {
    const fields = await listFormFields(await sample())
    expect(
      inReadingOrder(fields)
        .map(({ name }) => name)
        .slice(0, 4),
    ).toEqual(['applicant.fullName', 'pin_code[0]', 'city', 'office_id'])
  })
})

describe('values that cannot be written', () => {
  it('are named with the reason, before and while filling', async () => {
    const bytes = await sample()
    const values = {
      'applicant.fullName': 'आशा राव',
      'pin_code[0]': '4110011',
      office_id: 'B-1',
      city: 'Mumbai',
      agree: 'maybe',
    }
    const refused: RefusedValue[] = []
    const after = await listFormFields(await fillForm(bytes, values, { refused }))
    const reasons = (list: RefusedValue[]) => Object.fromEntries(list.map(({ name, why }) => [name, why]))
    const expected = { 'pin_code[0]': 'long', office_id: 'locked', city: 'option', agree: 'option' }
    expect(reasons(refused)).toEqual(expected)
    expect(reasons(refusedValues(await listFormFields(bytes), values))).toEqual(expected)
    // The rest is written all the same, and the list did not gain an entry.
    expect(by(after, 'applicant.fullName').value).toBe('आशा राव')
    expect(by(after, 'city')).toMatchObject({ value: '', options: ['Delhi', 'Pune'] })
  })

  it('keeps every choice of a list with several', async () => {
    const filled = await fillForm(await sample(), { languages: 'Hindi\nEnglish' })
    expect(by(await listFormFields(filled), 'languages').value).toBe('Hindi\nEnglish')
  })
})

describe('answers as a file', () => {
  it('go out and come back, without the password', async () => {
    const fields = await listFormFields(await sample())
    const values = {
      'applicant.fullName': 'राव, आशा "जी"',
      'pin_code[0]': '011001',
      languages: 'Hindi\nTamil',
      city: 'Pune',
      agree: 'true',
      portal_password: 'hidden',
    }
    for (const file of [valuesToJson(fields, values), valuesToCsv(fields, values)]) {
      expect(file).not.toContain('hidden')
      const { rows, unknown } = readValues(file, fields)
      const { portal_password: _left, ...rest } = values
      expect(rows).toHaveLength(1)
      expect(rows[0]).toMatchObject(rest)
      expect(unknown).toEqual([])
    }
  })

  it('reads a sheet with one copy to a line, by label or by name', async () => {
    const fields = await listFormFields(await sample())
    const sheet = 'आपका पूरा नाम;CITY;agree;Shoe size\nआशा;pune;हाँ;7\n;;;\nRavi;;no;8'
    const { rows, unknown } = readValues(sheet, fields)
    expect(rows).toEqual([
      { 'applicant.fullName': 'आशा', city: 'Pune', agree: 'true' },
      { 'applicant.fullName': 'Ravi', agree: 'false' },
    ])
    expect(unknown).toEqual(['Shoe size'])
  })

  it('says so when a file has nothing to do with the form', async () => {
    const fields = await listFormFields(await sample())
    expect(() => readValues('a,b\n1,2', fields)).toThrow('unknown')
    expect(() => readValues('{"a":', fields)).toThrow('json')
    expect(() => readValues('  ', fields)).toThrow('empty')
  })

  it('makes safe file names', () => {
    expect(copyName('Rao / Asha: 2026?', 'copy')).toBe('Rao Asha 2026.pdf')
    expect(copyName('..', 'copy 3')).toBe('copy 3.pdf')
  })
})

describe('making a form', () => {
  const size = { width: 595, height: 842 }
  const all: MadeKind[] = ['words', 'text', 'lines', 'tick', 'list', 'choice', 'signature']
  const lay = (print: boolean): MadeField[] =>
    all.reduce<MadeField[]>((fields, kind, i) => {
      const options = kind === 'list' || kind === 'choice' ? ['हाँ', 'नहीं', 'Maybe'] : []
      return [...fields, newField({ id: String(i), kind, page: 0, label: `${kind} नाम`, options, print }, size, fields)]
    }, [])

  it('puts every kind of field on a blank page, one below the other', async () => {
    const plan = lay(true)
    for (const [i, field] of plan.slice(1).entries()) expect(field.y).toBeGreaterThan(plan[i].y + plan[i].h)
    const fields = await listFormFields(await makeForm({ source: null, blank: [size], fields: plan }))
    expect(fields.map(({ type }) => type).sort()).toEqual(
      ['text', 'text', 'checkbox', 'dropdown', 'radio', 'signature'].sort(),
    )
    expect(by(fields, 'choice नाम').options).toEqual(['हाँ', 'नहीं', 'Maybe'])
    expect(by(fields, 'lines नाम').lines).toBe(true)
  })

  it.each([0, 90, 180, 270])('places fields where they were put on a page turned by %s', async (turn) => {
    const doc = await PDFDocument.create()
    const page = doc.addPage([500, 700])
    page.setCropBox(20, 30, 400, 600)
    page.setRotation(degrees(turn))
    const field = {
      ...newField({ id: 'a', kind: 'text', page: 0, label: 'City', print: true }, size, []),
      x: 0.2,
      y: 0.3,
    }
    const made = await makeForm({ source: await doc.save(), blank: [], fields: [field] })
    const [found] = await listFormFields(made)
    expect(found.spots).toHaveLength(1)
    for (const key of ['x', 'y', 'w', 'h'] as const) expect(found.spots[0][key]).toBeCloseTo(field[key], 3)
    const [again] = await listFormFields(await fillForm(made, { City: 'पुणे' }))
    expect(again.value).toBe('पुणे')
  })

  it('gives fields with one label names of their own, and never the name of an old field', async () => {
    const twice = [0, 1].map((i) =>
      newField({ id: String(i), kind: 'text', page: 0, label: 'city', print: false }, size, []),
    )
    const made = await makeForm({ source: await sample(), blank: [], fields: twice })
    const names = (await listFormFields(made)).map(({ name }) => name)
    expect(names).toEqual(expect.arrayContaining(['city', 'city 2', 'city 3']))
    expect(new Set(names).size).toBe(names.length)
  })

  it('knows what is missing', () => {
    const [words, text] = lay(true)
    expect(makeProblem([words])?.problem).toBe('none')
    expect(makeProblem([{ ...text, label: ' ' }])).toEqual({ problem: 'label', id: text.id })
    expect(makeProblem([{ ...text, kind: 'list' }])?.problem).toBe('options')
    expect(makeProblem([text])).toBeNull()
  })

  it('keeps a field on its page and a tick box square', () => {
    const tick = fitField({ ...lay(false)[3], x: 2, y: -1, w: 0.1, h: 0.02 }, size)
    expect(tick.x + tick.w).toBeCloseTo(1)
    expect(tick.y).toBe(0)
    expect(tick.w * size.width).toBeCloseTo(tick.h * size.height)
  })
})

it('goes from the page to the screen and back', () => {
  const rect = { x: 60, y: 90, width: 120, height: 30 }
  for (const turn of [0, 1, 2, 3]) {
    const place = { box: { x: 20, y: 30, width: 400, height: 600 }, turn, width: 0, height: 0 }
    const back = shareToRect(rectToShare(rect, place), place)
    for (const key of ['x', 'y', 'width', 'height'] as const) expect(back[key]).toBeCloseTo(rect[key])
  }
})
