import { describe, expect, it } from 'vitest'
import {
  PDFDocument,
  PDFName,
  PDFRawStream,
  PDFString,
  StandardFonts,
  decodePDFRawStream,
  type PDFPage,
} from '@cantoo/pdf-lib'
import { imposeBooklet } from '../lib/docgap'
import { extractPages, mergePdfs, splitPdf } from '../lib/pdfPages'
import { interleavePdfs, selectPages } from '../lib/pdfPageTools'
import { deletePages } from '../lib/stamp'

const addNote = (doc: PDFDocument, page: PDFPage, note: Record<string, unknown>) =>
  page.node.addAnnot(doc.context.register(doc.context.obj({ Type: 'Annot', Rect: [50, 50, 90, 70], ...note } as never)))

/** Every page links to every other one, and one form field has a box on each page, as in government forms. */
async function tangled(count: number, prefix = 'SECRET'): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const field = doc.getForm().createTextField(`${prefix}field`)
  const pages = Array.from({ length: count }, (_, i) => {
    const page = doc.addPage([595, 842])
    page.drawText(`${prefix}${i + 1}.`, { x: 60, y: 780, size: 20, font })
    field.addToPage(page, { x: 60, y: 600, width: 120, height: 20 })
    return page
  })
  pages.forEach((page, i) => {
    addNote(doc, page, { Subtype: 'Text', Contents: PDFString.of(`${prefix}NOTE${i + 1}.`), P: page.ref })
    pages.forEach((target, j) => {
      if (i === j) return
      addNote(doc, page, { Subtype: 'Link', Dest: [target.ref, PDFName.of('Fit')] })
      addNote(doc, page, { Subtype: 'Link', A: { S: 'GoTo', D: [target.ref, PDFName.of('Fit')] } })
    })
  })
  return doc.save()
}

/** Which of the page texts and notes can be read anywhere in the file, shown or not. */
async function readable(bytes: Uint8Array, prefix = 'SECRET'): Promise<string[]> {
  const doc = await PDFDocument.load(bytes)
  const parts: string[] = []
  for (const [, object] of doc.context.enumerateIndirectObjects()) {
    parts.push(object instanceof PDFRawStream ? object.dict.toString() : object.toString())
    if (object instanceof PDFRawStream) {
      parts.push(new TextDecoder('latin1').decode(decodePDFRawStream(object).decode()))
    }
  }
  const all = parts
    .join('\n')
    .replace(/<([0-9A-Fa-f]{2,})>/g, (_, hex: string) =>
      hex.replace(/../g, (pair) => String.fromCharCode(parseInt(pair, 16))),
    )
  const found = all.match(new RegExp(`${prefix}(NOTE)?\\d+(?=\\.)`, 'g')) ?? []
  return [...new Set(found)].map((word) => word.slice(prefix.length)).sort()
}

describe('a page left out of a PDF is not left inside it', () => {
  it('when pages are deleted', async () => {
    const out = await deletePages(await tangled(4), '2-3')
    expect(await readable(out)).toEqual(['1', '4', 'NOTE1', 'NOTE4'])
    expect((await PDFDocument.load(out)).getPageCount()).toBe(2)
  })

  it('when pages are taken out', async () => {
    expect(await readable(await extractPages(await tangled(4), [2]))).toEqual(['3', 'NOTE3'])
    expect(await readable(await extractPages(await tangled(4), [3, 0]))).toEqual(['1', '4', 'NOTE1', 'NOTE4'])
  })

  it('when odd, even or every Nth page is kept, also when one is kept twice', async () => {
    expect(await readable(await selectPages(await tangled(4), [1, 3]))).toEqual(['2', '4', 'NOTE2', 'NOTE4'])
    const twice = await selectPages(await tangled(3), [2, 2])
    expect(await readable(twice)).toEqual(['3', 'NOTE3'])
    expect((await PDFDocument.load(twice)).getPageCount()).toBe(2)
  })

  it('when a PDF is split into single pages, which stay in order', async () => {
    const parts = await splitPdf(await tangled(5))
    expect(parts.map((part) => part.index)).toEqual([0, 1, 2, 3, 4])
    for (const { index, bytes } of parts) {
      expect(await readable(bytes)).toEqual([`${index + 1}`, `NOTE${index + 1}`])
      expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1)
    }
  })

  // Copying a page with a link used to leave a second, hidden copy of the page it points to.
  it('when the file was merged, shuffled or folded into a booklet here first', async () => {
    const merged = await mergePdfs([await tangled(3), await tangled(2, 'OTHER')])
    const trimmed = await deletePages(merged, '2,5')
    expect(await readable(trimmed)).toEqual(['1', '3', 'NOTE1', 'NOTE3'])
    expect(await readable(trimmed, 'OTHER')).toEqual(['1', 'NOTE1'])

    const shuffled = await interleavePdfs(await tangled(2), await tangled(2, 'OTHER'), false)
    expect(await readable(await extractPages(shuffled, [0]))).toEqual(['1', 'NOTE1'])
    expect(await readable(await extractPages(shuffled, [0]), 'OTHER')).toEqual([])

    // Four pages fold as 4, 1, 2, 3.
    const booklet = await imposeBooklet(await tangled(4))
    expect(await readable(await deletePages(booklet, '1'))).toEqual(['1', '2', '3', 'NOTE1', 'NOTE2', 'NOTE3'])
  })
})

// The field owns the names of all its buttons, wherever they stand.
it('leaves out the choices of round buttons that stood on a removed page', async () => {
  const doc = await PDFDocument.create()
  const choice = doc.getForm().createRadioGroup('answer')
  const spot = { x: 60, y: 600, width: 20, height: 20 }
  for (let i = 1; i <= 3; i += 1) choice.addOptionToPage(`SECRET${i}.`, doc.addPage(), spot)
  choice.select('SECRET3.')
  const source = await doc.save()
  // Fields without a list keep the chosen name itself as their value.
  const plain = await PDFDocument.load(source)
  const field = plain.getForm().getRadioGroup('answer').acroField.dict
  field.delete(PDFName.of('Opt'))
  field.set(PDFName.of('V'), PDFName.of('SECRET3.'))
  for (const bytes of [source, await plain.save()]) {
    expect(await readable(await deletePages(bytes, '2-3'))).toEqual([])
    expect(await readable(await extractPages(bytes, [2]))).toEqual([])
  }

  const [last] = (await PDFDocument.load(await extractPages(source, [2]))).getPage(0).node.Annots()!.asArray()
  const kept = await PDFDocument.load(await extractPages(source, [2]))
  expect(kept.context.lookup(last)!.toString()).not.toMatch(/\/AS \/Off/)
  // The choice itself is on the page that stays.
  expect(kept.getForm().getRadioGroup('answer').getSelected()).toBe('SECRET3.')
})

describe('what stays', () => {
  it('keeps everything when no page is left out', async () => {
    const all = ['1', '2', '3', 'NOTE1', 'NOTE2', 'NOTE3']
    expect(await readable(await mergePdfs([await tangled(3)]))).toEqual(all)
    expect(await readable(await selectPages(await tangled(3), [2, 1, 0]))).toEqual(all)
  })

  it('keeps web links and what was typed into the form', async () => {
    const doc = await PDFDocument.create()
    const field = doc.getForm().createTextField('name')
    for (let i = 0; i < 2; i += 1) field.addToPage(doc.addPage(), { x: 60, y: 600, width: 120, height: 20 })
    field.setText('Asha')
    addNote(doc, doc.getPage(0), { Subtype: 'Link', A: { S: 'URI', URI: PDFString.of('https://example.com/') } })
    const [first] = await splitPdf(await doc.save())
    const notes = (await PDFDocument.load(first.bytes)).getPage(0).node.Annots()!.toString()
    const kept = (await PDFDocument.load(first.bytes)).context.enumerateIndirectObjects().join('\n')
    expect(notes.match(/ R/g)).toHaveLength(2)
    expect(kept).toContain('https://example.com/')
    expect(kept).toContain('/V <FEFF0041007300680061>')
  })
  it('keeps a page that the file lists twice when only one of them is removed', async () => {
    const doc = await PDFDocument.load(await tangled(2))
    const kids = doc.catalog.Pages().Kids()
    kids.push(kids.get(0))
    doc.catalog.Pages().set(PDFName.of('Count'), doc.context.obj(3))
    expect(await readable(await deletePages(await doc.save(), '2-3'))).toEqual(['1', 'NOTE1'])
  })
})
