import { describe, expect, it } from 'vitest'
import {
  PDFDocument,
  PDFName,
  PDFRawStream,
  PDFString,
  StandardFonts,
  decodePDFRawStream,
  type PDFRef,
} from '@cantoo/pdf-lib'
import { scanContent } from '../lib/pdfContent'
import type { CarryNotes } from '../lib/pdfCarry'
import { fillForm, listFormFields } from '../lib/pdfForm'
import { flattenDocument } from '../lib/pdfFlatten'
import { contentOf, countSignatures, sealContent } from '../lib/pdfObjects'
import { saveBookmarks } from '../lib/pdfOutline'
import { cropPdf, parsePageRange } from '../lib/pdfPages'
import { replaceWithPicture } from '../lib/pdfPagePicture'
import { DEFAULT_WATERMARK, rotatePages, stampPdf } from '../lib/stamp'

const N = (name: string) => PDFName.of(name)

/** A page whose drawing shrinks everything to a third and never undoes it. */
async function leaking(content: string): Promise<PDFDocument> {
  const doc = await PDFDocument.create()
  const page = doc.addPage([300, 300])
  page.node.set(N('Contents'), doc.context.register(doc.context.stream(content)))
  return doc
}

/** The size things are drawn at after the last `q` that is still open. */
function scaleAtEnd(content: string): number {
  const stack: number[] = []
  let scale = 1
  for (const line of content.split('\n')) {
    for (const [, matrix, word] of line.matchAll(/(?:([\d.]+) 0 0 [\d.]+ [\d.]+ [\d.]+ )?\b(cm|q|Q)\b/g)) {
      if (word === 'q') stack.push(scale)
      else if (word === 'Q') scale = stack.pop() ?? scale
      else scale *= Number(matrix ?? 1)
    }
  }
  return scale
}

const text = (bytes: Uint8Array) => new TextDecoder('latin1').decode(bytes)

describe('drawing over a page', () => {
  it.each(['q 0.3 0 0 0.3 0 0 cm\nq\n', 'Q\nQ\nq 0.3 0 0 0.3 0 0 cm\n', '1 0 0 RG\n'])(
    'puts the page back as it was first: %j',
    async (content) => {
      const doc = await leaking(content)
      const page = doc.getPage(0)
      sealContent(page)
      const sealed = contentOf(page)
      expect(scanContent(sealed)).toMatchObject({ open: 0, deficit: 0 })
      expect(scaleAtEnd(text(sealed))).toBe(1)
    },
  )

  it('stamps a page that leaves its shrinking open at full size', async () => {
    const doc = await leaking('q 0.3 0 0 0.3 0 0 cm\nq\n')
    const out = await PDFDocument.load(
      await stampPdf(await doc.save(), {
        margin: 20,
        watermark: { ...DEFAULT_WATERMARK, text: 'DRAFT' },
        numbers: null,
      }),
    )
    const drawn = text(contentOf(out.getPage(0)))
    expect(scaleAtEnd(drawn.slice(0, drawn.indexOf('BT')).replace(/q\s*$/, ''))).toBe(1)
  })
})

describe('turning a page into a picture', () => {
  it('works on a page something was drawn on before', async () => {
    const doc = await PDFDocument.create()
    const page = doc.addPage([200, 200])
    const field = doc.getForm().createTextField('name')
    field.setText('Asha')
    field.addToPage(page, { x: 10, y: 10, width: 100, height: 20 })
    await flattenDocument(doc, { fields: true, marks: true })
    // Only the head of a JPG is read here: one grey dot.
    const jpeg = Uint8Array.of(0xff, 0xd8, 0xff, 0xc0, 0, 11, 8, 0, 1, 0, 1, 1, 1, 0x11, 0, 0xff, 0xd9)
    const layer = { draw: () => undefined } as unknown as Parameters<typeof replaceWithPicture>[1]
    await replaceWithPicture(page, layer, { jpeg, width: 1, height: 1, words: [] })
    expect(text(contentOf((await PDFDocument.load(await doc.save())).getPage(0)))).toContain('Do')
  })
})

/** A file with a signature field that holds something, which is all these tools look at. */
async function signed(): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  const page = doc.addPage([200, 200])
  doc.addPage([200, 200])
  page.drawText('Contract', { x: 20, y: 150, font: await doc.embedFont(StandardFonts.Helvetica) })
  const name = doc.getForm().createTextField('name')
  name.enableMultiline()
  name.setText('two\nlines')
  name.addToPage(page, { x: 10, y: 60, width: 100, height: 40 })
  const { context } = doc
  const value = context.register(context.obj({ Type: 'Sig', Filter: 'Adobe.PPKLite', Reason: PDFString.of('yes') }))
  const box = context.register(
    context.obj({
      Type: 'Annot',
      Subtype: 'Widget',
      FT: 'Sig',
      T: PDFString.of('Buyer'),
      V: value,
      Rect: [0, 0, 0, 0],
    }),
  )
  page.node.Annots()?.push(box)
  doc.getForm().acroForm.addField(box)
  return doc.save()
}

describe('changing a signed file', () => {
  const change: [string, (bytes: Uint8Array, notes: CarryNotes) => Promise<Uint8Array>][] = [
    ['stamp', (b, n) => stampPdf(b, { margin: 20, header: 'x', watermark: null, numbers: null }, n)],
    ['rotate', (b, n) => rotatePages(b, '', 1, n)],
    ['crop', (b, n) => cropPdf(b, { top: 5, right: 5, bottom: 5, left: 5 }, n)],
    ['fill', (b, notes) => fillForm(b, { name: 'Ravi' }, { notes })],
    ['bookmarks', (b, n) => saveBookmarks(b, [{ title: 'One', page: 0, children: [] } as never], false, n)],
  ]
  it.each(change)('says so and leaves no broken signature: %s', async (_name, run) => {
    const bytes = await signed()
    expect(countSignatures(await PDFDocument.load(bytes))).toBe(1)
    const notes: CarryNotes = { signatures: 0, xfa: false }
    const out = await PDFDocument.load(await run(bytes, notes))
    expect(notes.signatures).toBe(1)
    expect(countSignatures(out)).toBe(0)
    expect(out.getPageCount()).toBe(2)
    expect(out.getForm().getTextField('name').getText()).toBeTruthy()
  })

  it('knows which answers have more than one line', async () => {
    const [field] = await listFormFields(await signed())
    expect(field).toMatchObject({ name: 'name', value: 'two\nlines', lines: true })
  })
})

describe('answers in taller letters', () => {
  it('makes two Hindi lines small enough for their box', async () => {
    const doc = await PDFDocument.create()
    const field = doc.getForm().createTextField('note')
    field.enableMultiline()
    field.addToPage(doc.addPage([300, 300]), { x: 10, y: 10, width: 250, height: 60 })
    field.setFontSize(25)
    const out = await PDFDocument.load(await fillForm(await doc.save(), { note: 'पहली पंक्ति\nदूसरी' }))
    const [widget] = out.getForm().getTextField('note').acroField.getWidgets()
    const look = out.context.lookup(widget.getAppearances()?.normal as PDFRef, PDFRawStream)
    const heights = [...text(decodePDFRawStream(look).decode()).matchAll(/1 0 0 1 \S+ (\S+) Tm/g)].map(([, y]) =>
      Number(y),
    )
    expect(heights).toHaveLength(2)
    expect(Math.min(...heights)).toBeGreaterThan(2)
  })
})

describe('page ranges', () => {
  it('reads Hindi digits and long dashes', () => {
    expect(parsePageRange('२–३, 5', 6)).toEqual([1, 2, 4])
  })
  it('answers in the language of the page', () => {
    document.documentElement.lang = 'hi'
    expect(() => parsePageRange('abc', 6)).toThrow(/कोई पेज नहीं/)
    document.documentElement.lang = 'en'
    expect(() => parsePageRange('abc', 6)).toThrow(/is not a page/)
  })
})
