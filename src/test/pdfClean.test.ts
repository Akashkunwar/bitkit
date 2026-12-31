import { PDFDocument, PDFName, PDFString, type PDFDict } from '@cantoo/pdf-lib'
import { describe, expect, it } from 'vitest'
import { cleanPdf, findHidden, HIDDEN_KINDS, olderVersions, type HiddenKind } from '../lib/pdfClean'

const N = (value: string) => PDFName.of(value)

/** A file with one of everything. */
async function loaded(): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  const { context } = doc
  const page = doc.addPage([400, 400])
  page.drawText('Shown words', { x: 40, y: 340, size: 16 })
  doc.addPage([400, 400])
  doc.setAuthor('Asha Verma')
  doc.setTitle('Offer')
  doc.addJavaScript('start', 'app.alert(1)')
  await doc.attach(new TextEncoder().encode('secret'), 'notes.txt', { mimeType: 'text/plain' })
  const add = (note: object) => page.node.addAnnot(context.register(context.obj(note as never)))
  add({ Subtype: 'Text', Rect: [1, 1, 9, 9], Contents: PDFString.of('Too expensive?') })
  add({ Subtype: 'Link', Rect: [1, 1, 9, 9], A: { S: 'URI', URI: PDFString.of('https://example.com/track?id=7') } })
  add({ Subtype: 'Link', Rect: [1, 1, 9, 9], A: { S: 'GoTo', D: [doc.getPage(1).ref, 'Fit'] } })
  add({ Subtype: 'Link', Rect: [1, 1, 9, 9], A: { S: 'Launch', F: PDFString.of('calc.exe') } })
  doc.catalog.set(N('OpenAction'), context.obj({ S: 'JavaScript', JS: PDFString.of('app.alert(2)') }))
  page.node.set(N('AA'), context.obj({ O: { S: 'JavaScript', JS: PDFString.of('app.alert(3)') } }))
  page.node.set(N('PieceInfo'), context.obj({ Editor: { Private: PDFString.of('old text') } }))
  doc.catalog.set(N('Metadata'), context.register(context.stream('<x:xmpmeta>Asha Verma</x:xmpmeta>')))

  const layer = context.register(context.obj({ Type: 'OCG', Name: PDFString.of('Internal remarks') }))
  doc.catalog.set(N('OCProperties'), context.obj({ OCGs: [layer], D: { OFF: [layer] } }))
  ;(page.node.Resources() as PDFDict).set(N('Properties'), context.obj({ L1: layer }))
  const [font] = (page.node.Resources()!.lookup(N('Font')) as PDFDict).keys()
  page.node.addContentStream(
    context.register(
      context.stream(`/OC /L1 BDC BT ${font} 12 Tf 40 100 Td (Hidden margin 42%) Tj ET 1 1 9 9 re f EMC`),
    ),
  )
  return doc.save({ useObjectStreams: false })
}

const all = new Set<HiddenKind>(HIDDEN_KINDS)
const raw = async (bytes: Uint8Array) => {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false })
  return new TextDecoder('latin1').decode(await doc.save({ useObjectStreams: false }))
}

describe('cleaning a PDF', () => {
  it('finds what the pages do not show', async () => {
    const { pages, found } = await findHidden(await loaded())
    expect(pages).toBe(2)
    expect(found.scripts.count).toBe(4)
    expect(found.scripts.samples).toContain('calc.exe')
    expect(found.files).toMatchObject({ samples: ['notes.txt'] })
    expect(found.comments).toEqual({ count: 1, samples: ['Too expensive?'] })
    expect(found.links).toEqual({ count: 1, samples: ['https://example.com/track?id=7'] })
    expect(found.details.samples).toContain('Author: Asha Verma')
    expect(found.layers).toEqual({ count: 1, samples: ['Internal remarks'] })
  })

  it('takes all of it out and leaves the pages', async () => {
    const { bytes, note } = await cleanPdf(await loaded(), all)
    for (const kind of HIDDEN_KINDS) expect(note.left[kind], kind).toEqual({ count: 0, samples: [] })
    const text = await raw(bytes)
    expect(text).not.toMatch(/Asha|notes\.txt|expensive|track|calc|alert|Internal|PieceInfo/)
    const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs')
    const loading = getDocument({ data: bytes.slice(), verbosity: 0 })
    const doc = await loading.promise
    const page = await doc.getPage(1)
    const { items } = await page.getTextContent()
    expect(items.map((item) => ('str' in item ? item.str : '')).join('')).toBe('Shown words')
    // The link to the second page is harmless and stays.
    expect((await page.getAnnotations()).map((mark: { dest?: unknown }) => Boolean(mark.dest))).toEqual([true])
    await loading.destroy()
  })

  it('leaves alone what was not ticked', async () => {
    const { bytes, note } = await cleanPdf(await loaded(), new Set<HiddenKind>(['comments']))
    expect(note.removed.comments.count).toBe(1)
    expect(note.removed.links.count).toBe(0)
    expect(note.left.links.count).toBe(1)
    expect(note.left.files.count).toBe(1)
    expect((await PDFDocument.load(bytes, { updateMetadata: false })).getAuthor()).toBe('Asha Verma')
  })

  it('counts earlier versions kept at the end of the file', () => {
    const file = (text: string) => new TextEncoder().encode(text)
    const end = 'startxref\n12\n%%EOF\n'
    expect(olderVersions(file(`%PDF-1.7\n${end}`))).toBe(0)
    expect(olderVersions(file(`%PDF-1.7\n${end}more\n${end}`))).toBe(1)
    expect(olderVersions(file(`%PDF-1.7\n1 0 obj<</Linearized 1>>\n${end}more\n${end}`))).toBe(0)
  })
})
