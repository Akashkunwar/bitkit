import { PDFArray, type PDFDict, PDFDocument, PDFName, PDFPageLeaf, PDFString, type PDFPage } from '@cantoo/pdf-lib'
import { describe, expect, it } from 'vitest'
import { linkAddress } from '../lib/linkAddress'
import { brokenLink, exportPdf, type Annotation, type PageState } from '../lib/pdfEdit'
import { appendPages, pageForPicture } from '../lib/pdfInsert'
import { fitExactly } from '../lib/pdfFit'

const PIXEL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

async function letter(count: number, make?: (doc: PDFDocument) => void): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  for (let i = 0; i < count; i += 1) doc.addPage([300 + i, 400]).drawText(`PAGE${i}`, { x: 20, y: 300 })
  make?.(doc)
  return doc.save()
}
const page = (id: string, sourceIndex: number, annotations: Annotation[] = [], more: Partial<PageState> = {}) => ({
  id,
  sourceIndex,
  rotation: 0 as const,
  annotations,
  ...more,
})
const link = (more: Partial<Extract<Annotation, { kind: 'link' }>>): Annotation => ({
  id: 'l',
  kind: 'link',
  x: 10,
  y: 20,
  w: 100,
  h: 30,
  url: '',
  ...more,
})
const annots = (target: PDFPage): PDFDict[] => {
  const list = target.doc.context.lookup(target.node.get(PDFName.of('Annots')))
  return list instanceof PDFArray ? list.asArray().map((ref) => target.doc.context.lookup(ref) as PDFDict) : []
}
const goal = (note: PDFDict) => (note.lookup(PDFName.of('Dest')) as PDFArray).get(0)
const pageObjects = (doc: PDFDocument) =>
  doc.context.enumerateIndirectObjects().filter(([, object]) => object instanceof PDFPageLeaf).length

describe('addresses typed for a link', () => {
  it('fills in what people leave out', () => {
    expect(linkAddress(' example.com/a b ')).toBe('https://example.com/a%20b')
    expect(linkAddress('example.com:8080')).toBe('https://example.com:8080/')
    expect(linkAddress('http://localhost:3000/x')).toBe('http://localhost:3000/x')
    expect(linkAddress('me@example.com')).toBe('mailto:me@example.com')
    expect(linkAddress('+९१ 98765-43210')).toBe('tel:+919876543210')
    expect(linkAddress('mailto:me@example.com?subject=Hi')).toBe('mailto:me@example.com?subject=Hi')
    expect(linkAddress('mailto: me@example.com?subject=Hi there')).toBe('mailto:me@example.com?subject=Hi%20there')
    expect(linkAddress('192.168.1.5/x')).toBe('https://192.168.1.5/x')
    expect(linkAddress('https://उदाहरण.भारत/')).toMatch(/^https:\/\/xn--/)
  })
  it('refuses what is not an address, or not safe to open', () => {
    for (const text of [
      '',
      'hello',
      'two words',
      'javascript:alert(1)',
      'file:///etc/x',
      'data:text/html,x',
      'https://',
      '12345',
      '1.5',
    ])
      expect(linkAddress(text)).toBeNull()
  })
})

describe('links and comments in the saved file', () => {
  it('writes a web link where it was drawn, with brackets that do not end the address', async () => {
    const bytes = await exportPdf(await letter(1), [page('a', 0, [link({ url: 'example.com/x_(y)' })])])
    const [note] = annots((await PDFDocument.load(bytes)).getPage(0))
    expect(note.get(PDFName.of('Subtype'))).toBe(PDFName.of('Link'))
    const action = note.lookup(PDFName.of('A')) as PDFDict
    expect((action.lookup(PDFName.of('URI')) as PDFString).decodeText()).toBe('https://example.com/x_%28y%29')
    expect(note.lookup(PDFName.of('Rect'))!.toString()).toBe('[ 10 350 110 380 ]')
  })

  it('leads to the chosen page after pages change places, and stays with one copy of a page', async () => {
    const copy = page('c', 0)
    const bytes = await exportPdf(await letter(3), [page('b', 2), copy, page('a', 0, [link({ page: 'b' })])])
    const doc = await PDFDocument.load(bytes)
    const [first, second, third] = doc.getPages()
    expect(annots(second)).toHaveLength(0)
    expect(goal(annots(third)[0])).toBe(first.ref)
    expect(pageObjects(doc)).toBe(3)
  })

  it('does not share a link between copies of a page that already had links', async () => {
    const source = await letter(1, (doc) => {
      const old = doc.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [0, 0, 5, 5] })
      doc.getPage(0).node.addAnnot(doc.context.register(old))
    })
    const bytes = await exportPdf(source, [page('a', 0, [link({ url: 'example.com' })]), page('b', 0)])
    const [first, second] = (await PDFDocument.load(bytes)).getPages()
    expect([annots(first).length, annots(second).length]).toEqual([2, 1])
  })

  it('keeps a comment in any language and turns its sign with the page', async () => {
    const note: Annotation = { id: 'n', kind: 'note', x: 5, y: 5, text: 'जाँच करें', color: '#ffe066' }
    const bytes = await exportPdf(await letter(1), [page('a', 0, [note], { rotation: 90 })])
    const [sign, popup] = annots((await PDFDocument.load(bytes)).getPage(0))
    expect((sign.lookup(PDFName.of('Contents')) as PDFString).decodeText()).toBe('जाँच करें')
    expect(sign.lookup(PDFName.of('Rect'))!.toString()).toBe('[ 5 5 25 25 ]')
    expect(popup.get(PDFName.of('Subtype'))).toBe(PDFName.of('Popup'))
  })

  it('stays on a page that became a picture, but not under a black box', async () => {
    const box: Annotation = { id: 'r', kind: 'redact', x: 0, y: 200, w: 200, h: 100, color: '#111111', opacity: 1 }
    const marks = [link({ url: 'example.com' }), box, link({ url: 'secret.example.com', y: 220 })]
    const picture = {
      bytes: Uint8Array.from(atob(PIXEL.split(',')[1]), (c) => c.charCodeAt(0)),
      width: 300,
      height: 400,
    }
    const bytes = await exportPdf(await letter(1), [page('a', 0, marks)], async () => ({ ...picture, type: 'png' }))
    const notes = annots((await PDFDocument.load(bytes)).getPage(0))
    expect(notes).toHaveLength(1)
    expect(notes[0].lookup(PDFName.of('A'))!.toString()).toContain('https://example.com/')
  })

  it('finds a link that leads nowhere', () => {
    expect(brokenLink([page('a', 0, [link({ url: 'example.com' })])])).toBeNull()
    expect(brokenLink([page('a', 0, [link({})])])).toMatchObject({ gone: false })
    expect(brokenLink([page('a', 0, [link({ page: 'z', url: 'example.com' })])])).toMatchObject({ gone: true })
  })
})

describe('links that came with the file', () => {
  /** Page 0 links to page 2 directly, to page 1 by a name, and to page 2 with an action. */
  const linked = () =>
    letter(3, (doc) => {
      const [first, second, third] = doc.getPages()
      const { context } = doc
      const add = (more: object) =>
        first.node.addAnnot(
          context.register(context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [0, 0, 9, 9], P: first.ref, ...more })),
        )
      add({ Dest: [third.ref, 'XYZ', 0, 100, null] })
      add({ Dest: PDFString.of('chapter') })
      add({ A: { S: 'GoTo', D: [third.ref, 'Fit'] } })
      const names = context.obj({ Names: [PDFString.of('chapter'), [second.ref, 'Fit']] })
      doc.catalog.set(PDFName.of('Names'), context.obj({ Dests: { Kids: [context.register(names)] } }))
    })

  it('still lead to the right pages, and bring no hidden pages along', async () => {
    const doc = await PDFDocument.load(await exportPdf(await linked(), [page('c', 2), page('b', 1), page('a', 0)]))
    const [third, second, first] = doc.getPages()
    expect(annots(first).map(goal)).toEqual([third.ref, second.ref, third.ref])
    expect((annots(first)[0].lookup(PDFName.of('Dest')) as PDFArray).toString()).toContain('/XYZ 0 100')
    expect(pageObjects(doc)).toBe(3)
  })

  it('go when their page is deleted', async () => {
    const doc = await PDFDocument.load(await exportPdf(await linked(), [page('a', 0), page('b', 1)]))
    expect(annots(doc.getPage(0)).map(goal)).toEqual([doc.getPage(1).ref])
    expect(pageObjects(doc)).toBe(2)
  })

  it('work between pages taken from another PDF', async () => {
    const made = await appendPages(await letter(1), [{ kind: 'pdf', bytes: await linked(), pages: [0, 1] }])
    const doc = await PDFDocument.load(made.bytes)
    expect(annots(doc.getPage(1)).map(goal)).toEqual([doc.getPage(2).ref])
    expect(pageObjects(doc)).toBe(3)
  })
})

describe('new pages', () => {
  it('go to the end of the file, so the others keep their numbers', async () => {
    const picture = { dataUrl: PIXEL, width: 200, height: 100 }
    const { bytes, added } = await appendPages(await letter(2), [
      { kind: 'blank', page: { w: 200, h: 500 } },
      { kind: 'picture', page: { w: 300, h: 400 }, picture },
      { kind: 'pdf', bytes: await letter(4), pages: [3, 1] },
    ])
    expect(added).toBe(4)
    const sizes = (await PDFDocument.load(bytes)).getPages().map((made) => made.getSize())
    expect(sizes.map(({ width }) => width)).toEqual([300, 301, 200, 400, 303, 301])
    expect(sizes[3].height).toBe(300)
  })

  it('fits a picture to the paper, the wide ones on a wide page', () => {
    expect(pageForPicture({ w: 300, h: 400 }, { width: 200, height: 100 })).toEqual({
      w: 400,
      h: 300,
      x: 0,
      y: 50,
      width: 400,
      height: 200,
    })
    expect(pageForPicture({ w: 400, h: 300 }, { width: 30, height: 40 })).toMatchObject({ w: 300, h: 400, width: 300 })
  })
})

it('breaks a long line at the edge of the page, and keeps the breaks someone typed', async () => {
  expect(await fitExactly('one two three\n\nfour', 10, 40)).toBe('one two\nthree\n\nfour')
  expect(await fitExactly('see example.com/a-very-long-address', 10, 60)).toMatch(/^see\nexample/)
  expect((await fitExactly('see example.com/averylongaddress', 10, 60)).split('\n').length).toBeGreaterThan(2)
  expect(await fitExactly('short', 10, 60)).toBe('short')
})
