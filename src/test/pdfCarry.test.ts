import { describe, expect, it } from 'vitest'
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFString, type PDFForm, type PDFPage } from '@cantoo/pdf-lib'
import { extractPages, mergePdfs } from '../lib/pdfPages'
import { annotationId, exportPdf, type PageState } from '../lib/pdfEdit'
import { appendPages } from '../lib/pdfInsert'
import { readOutline, writeOutline, type Bookmark } from '../lib/pdfOutline'
import { resizePdf, selectPages } from '../lib/pdfPageTools'

const N = (value: string) => PDFName.of(value)
const mark = (title: string, page: number | null, children: Bookmark[] = [], more = {}): Bookmark => ({
  title,
  page,
  open: false,
  children,
  ...more,
})

type Extra = (doc: PDFDocument, form: PDFForm, pages: PDFPage[]) => void

/** Three pages with a chapter each, a name to fill in on the first and a choice that runs over the first two. */
async function book(title: string, extra?: Extra): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  const pages = [0, 1, 2].map(() => doc.addPage([300, 400]))
  const form = doc.getForm()
  const name = form.createTextField('person.name')
  name.setText(`${title} name`)
  name.addToPage(pages[0], { x: 20, y: 300, width: 100, height: 20 })
  const colour = form.createRadioGroup('colour')
  colour.addOptionToPage('red', pages[0], { x: 20, y: 200 })
  colour.addOptionToPage('blue', pages[1], { x: 20, y: 200 })
  colour.select('blue')
  const agree = form.createCheckBox('agree')
  agree.addToPage(pages[2], { x: 20, y: 200 })
  agree.check()
  writeOutline(doc, [
    mark('One', 0, [mark('One and a half', 1, [], { view: ['XYZ', 0, 200, null] })], { open: true, bold: true }),
    mark('Three', 2),
    mark('Site', null, [], { url: 'https://example.com/a_(b)' }),
  ])
  doc.setTitle(title)
  doc.setAuthor('Asha')
  extra?.(doc, form, pages)
  return doc.save({ updateFieldAppearances: !extra })
}

const shape = (list: Bookmark[]): unknown[] =>
  list.map(({ title, page, children }) => (children.length ? [title, page, shape(children)] : [title, page]))
const values = (doc: PDFDocument) =>
  Object.fromEntries(
    doc
      .getForm()
      .getFields()
      .map((field) => {
        const kind = field as unknown as {
          getText?: () => string
          isChecked?: () => boolean
          getSelected?: () => string
        }
        return [field.getName(), kind.getText?.() ?? kind.isChecked?.() ?? kind.getSelected?.()]
      }),
  )
/** Every page object in the file, listed or not. */
const pageObjects = (doc: PDFDocument) =>
  doc.context
    .enumerateIndirectObjects()
    .filter(([, object]) => object instanceof PDFDict && object.get(N('Type')) === N('Page')).length

describe('bookmarks', () => {
  it('are read back as they were written, web address, style and place included', async () => {
    const list = readOutline(await PDFDocument.load(await book('A')))
    expect(shape(list)).toEqual([
      ['One', 0, [['One and a half', 1]]],
      ['Three', 2],
      ['Site', null],
    ])
    expect(list[0]).toMatchObject({ bold: true, open: true })
    expect(list[0].children[0].view).toEqual(['XYZ', 0, 200, null])
    expect(list[2].url).toBe('https://example.com/a_%28b%29')
  })

  it('do not hang on a list that leads back to itself', async () => {
    const doc = await PDFDocument.load(await book('A'))
    const root = doc.catalog.lookup(N('Outlines'), PDFDict)
    const first = root.lookup(N('First'), PDFDict)
    first.set(N('Next'), root.get(N('First'))!)
    first.set(N('First'), root.get(N('First'))!)
    expect(readOutline(doc)).toHaveLength(1)
  })
})

describe('joining PDFs', () => {
  it('keeps bookmarks, a form that can be filled in, and the title', async () => {
    const out = await PDFDocument.load(await mergePdfs([await book('A'), await book('B')]))
    expect(shape(readOutline(out))).toEqual([
      ['One', 0, [['One and a half', 1]]],
      ['Three', 2],
      ['Site', null],
      ['One', 3, [['One and a half', 4]]],
      ['Three', 5],
      ['Site', null],
    ])
    expect(values(out)).toEqual({
      'person.name': 'A name',
      colour: 'blue',
      agree: true,
      'person_2.name': 'B name',
      colour_2: 'blue',
      agree_2: true,
    })
    expect([out.getTitle(), out.getAuthor()]).toEqual(['A', 'Asha'])
    expect(pageObjects(out)).toBe(6)

    // Typing in one file's box must not change the other's, and the result has to survive another save.
    out.getForm().getTextField('person_2.name').setText('Changed')
    out.getForm().getRadioGroup('colour').select('red')
    const again = values(await PDFDocument.load(await out.save()))
    expect(again).toMatchObject({
      'person.name': 'A name',
      'person_2.name': 'Changed',
      colour: 'red',
      colour_2: 'blue',
    })
  })

  it('puts the bookmarks of each file under its name when asked', async () => {
    const out = await mergePdfs([await book('A'), await book('B')], { headings: ['First', 'Second'] })
    const list = readOutline(await PDFDocument.load(out))
    expect(list.map(({ title, page }) => [title, page])).toEqual([
      ['First', 0],
      ['Second', 3],
    ])
    expect(list[1].children).toHaveLength(3)
  })

  it('gives the boxes of the second file their own font when the names clash', async () => {
    const withFont =
      (font: 'Courier' | 'Times-Roman'): Extra =>
      (doc, form) => {
        const dict = doc.context.obj({ Type: 'Font', Subtype: 'Type1', BaseFont: font })
        form.acroForm.dict.set(N('DR'), doc.context.obj({ Font: { Same: dict } }))
        form.getTextField('person.name').acroField.dict.set(N('DA'), PDFString.of('/Same 9 Tf 0 g'))
      }
    const out = await PDFDocument.load(
      await mergePdfs([await book('A', withFont('Courier')), await book('B', withFont('Times-Roman'))]),
    )
    const fonts = out.getForm().acroForm.dict.lookup(N('DR'), PDFDict).lookup(N('Font'), PDFDict)
    const fontOf = (field: string) => {
      const look = out.getForm().getTextField(field).acroField.getDefaultAppearance()!
      return String(fonts.lookup(N(/\/(\S+)/.exec(look)![1]), PDFDict).get(N('BaseFont')))
    }
    expect([fontOf('person.name'), fontOf('person_2.name')]).toEqual(['/Courier', '/Times-Roman'])
  })

  it('keeps hidden layers hidden and attached files attached', async () => {
    const extra: Extra = (doc) => {
      const layer = doc.context.register(doc.context.obj({ Type: 'OCG', Name: PDFString.of('Draft') }))
      doc.catalog.set(N('OCProperties'), doc.context.obj({ OCGs: [layer], D: { OFF: [layer] } }))
      void doc.attach(new Uint8Array([1, 2, 3]), 'data.bin')
    }
    const out = await PDFDocument.load(await mergePdfs([await book('A', extra), await book('B', extra)]))
    expect(out.getOptionalContentGroups().map((group) => group.visible)).toEqual([false, false])
    expect(
      out
        .getAttachments()
        .map((file) => file.name)
        .sort(),
    ).toEqual(['data.bin', 'data.bin_2'])
  })

  it('keeps only the picture of a digital signature, and says so', async () => {
    const extra: Extra = (doc, _form, pages) => {
      const field = (rect: number[]) => {
        const look = doc.context.register(doc.context.stream('0 0 9 9 re f', { Subtype: 'Form', BBox: [0, 0, 9, 9] }))
        const box = doc.context.obj({ Subtype: 'Widget', FT: 'Sig', T: PDFString.of(`s${rect[2]}`), Rect: rect })
        box.set(N('AP'), doc.context.obj({ N: look }))
        box.set(N('V'), doc.context.obj({ Type: 'Sig', Contents: PDFString.of('SEALED') }))
        pages[0].node.addAnnot(doc.context.register(box))
      }
      field([10, 10, 60, 30])
      field([0, 0, 0, 0])
    }
    const notes = { signatures: 0, xfa: false }
    const out = await PDFDocument.load(await mergePdfs([await book('A', extra)], { notes }))
    expect(notes.signatures).toBe(2)
    const stamps = out
      .getPage(0)
      .node.lookup(N('Annots'), PDFArray)
      .asArray()
      .map((ref) => out.context.lookup(ref, PDFDict))
      .filter((note) => note.get(N('Subtype')) === N('Stamp'))
    expect(stamps).toHaveLength(1)
    expect(stamps[0].has(N('V'))).toBe(false)
  })
})

describe('taking pages out', () => {
  it('keeps what belongs to them and nothing of the others', async () => {
    const bytes = await extractPages(await book('A'), [1, 2])
    const out = await PDFDocument.load(bytes)
    expect(shape(readOutline(out))).toEqual([
      ['One and a half', 0],
      ['Three', 1],
      ['Site', null],
    ])
    expect(values(out)).toEqual({ colour: 'blue', agree: true })
    expect(pageObjects(out)).toBe(2)
  })

  it('does not tell which button was chosen on a page that is left out', async () => {
    const out = await PDFDocument.load(await extractPages(await book('A'), [0]))
    expect(out.getForm().getRadioGroup('colour').getSelected()).toBeUndefined()
    expect(out.context.enumerateIndirectObjects().some(([, object]) => String(object).includes('blue'))).toBe(false)
  })

  it('shows one field in two places when a page is kept twice', async () => {
    const out = await PDFDocument.load(await selectPages(await book('A'), [0, 2, 0]))
    expect(Object.keys(values(out)).sort()).toEqual(['agree', 'colour', 'person.name'])
    const field = out.getForm().getTextField('person.name')
    expect(field.acroField.getWidgets()).toHaveLength(2)
    const placed = [0, 2].map((page) => out.getPage(page).node.lookup(N('Annots'), PDFArray).get(0))
    expect(placed[0]).not.toBe(placed[1])
    field.setText('Both')
    expect(values(await PDFDocument.load(await out.save()))['person.name']).toBe('Both')
  })

  it('follows the page numbers of the file', async () => {
    const extra: Extra = (doc) =>
      doc.catalog.set(N('PageLabels'), doc.context.obj({ Nums: [0, { S: 'r' }, 1, { S: 'D', P: PDFString.of('A-') }] }))
    const out = await PDFDocument.load(await extractPages(await book('A', extra), [0, 2]))
    expect(String(out.catalog.lookup(N('PageLabels'))).replace(/\s+/g, ' ')).toMatch(/0 << \/S \/r >> 1 << .*\/St 2/)
  })
})

describe('the PDF editor', () => {
  const page = (sourceIndex: number, annotations: PageState['annotations'] = []): PageState => ({
    id: `p${sourceIndex}`,
    sourceIndex,
    rotation: 0,
    annotations,
  })

  it('saves a form that can still be filled in, with its bookmarks in the new order', async () => {
    const out = await PDFDocument.load(await exportPdf(await book('A'), [page(2), page(0)]))
    expect(values(out)).toMatchObject({ agree: true, 'person.name': 'A name' })
    expect(shape(readOutline(out))).toEqual([
      ['One', 1],
      ['Three', 0],
      ['Site', null],
    ])
    expect(out.getTitle()).toBe('A')
  })

  it('leaves no title or bookmark that repeats blacked out words', async () => {
    const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
    const picture = { bytes: Uint8Array.from(atob(png), (ch) => ch.charCodeAt(0)), type: 'png' as const }
    const box = { id: annotationId(), kind: 'redact' as const, x: 0, y: 0, w: 50, h: 50, color: '#000000', opacity: 1 }
    const bytes = await exportPdf(await book('Secret'), [page(0, [box]), page(1), page(2)], async () => ({
      ...picture,
      width: 300,
      height: 400,
    }))
    const out = await PDFDocument.load(bytes)
    expect(shape(readOutline(out))).toEqual([
      ['One and a half', 1],
      ['Three', 2],
      ['Site', null],
    ])
    expect(out.getTitle()).toBeUndefined()
  })

  it('takes in the form and bookmarks of pages added from another PDF', async () => {
    const { bytes } = await appendPages(await book('A'), [{ kind: 'pdf', bytes: await book('B'), pages: [0] }])
    const out = await PDFDocument.load(bytes)
    expect(values(out)).toMatchObject({ 'person.name': 'A name', 'person_2.name': 'B name' })
    expect(shape(readOutline(out)).slice(3)).toEqual([
      ['One', 3],
      ['Site', null],
    ])
    expect(out.getTitle()).toBe('A')
  })
})

it('keeps the bookmarks of pages that move to another paper size', async () => {
  const size = { width: 595, height: 842 }
  const out = await resizePdf(await book('A'), { size, orientation: 'match', mode: 'fit' })
  expect(shape(readOutline(await PDFDocument.load(out)))[0]).toEqual(['One', 0, [['One and a half', 1]]])
})
