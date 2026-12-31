import { describe, expect, it } from 'vitest'
import { PDFDict, PDFDocument, PDFHexString, PDFName, PDFString } from '@cantoo/pdf-lib'
import { ALL_ALLOWED, protectPdf, removePdfPassword } from '../lib/pdfLock'

const TITLE = 'Path C:\\new (draft'
const N = (name: string) => PDFName.of(name)

async function sample(): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  const page = doc.addPage([200, 200])
  // One text in the first object, one in a page, one in the head of a stream, one in a packed part.
  doc.catalog.set(N('PageLabels'), doc.context.obj({ Nums: [0, { S: 'D', P: PDFString.of('SECRETLABEL') }] }))
  page.node.set(N('Note'), PDFHexString.fromText('पेज (एक'))
  const stream = doc.context.flateStream('hello', { Desc: PDFString.of('SECRETHEAD') })
  page.node.set(N('Extra'), doc.context.register(stream))
  page.node.set(N('Link'), doc.context.register(doc.context.obj({ T: PDFString.of('Path C:\\\\new \\(draft') })))
  return doc.save()
}

const options = { userPassword: 'river', ownerPassword: 'boss', permissions: ALL_ALLOWED }
const raw = (bytes: Uint8Array) => new TextDecoder('latin1').decode(bytes)

describe('texts of a locked PDF', () => {
  it('leaves no text readable without the password', async () => {
    const locked = raw(await protectPdf(await sample(), options))
    expect(locked).not.toContain('SECRETLABEL')
    expect(locked).not.toContain('SECRETHEAD')
  })

  it('gives every text back once unlocked, brackets and backslashes too', async () => {
    const plain = await removePdfPassword(await protectPdf(await sample(), options), 'river')
    // Read again from the saved file, where a stray bracket would break it.
    const doc = await PDFDocument.load(plain, { updateMetadata: false, throwOnInvalidObject: true })
    const page = doc.getPage(0).node
    expect(String(doc.catalog.lookup(N('PageLabels')))).toContain('SECRETLABEL')
    expect(page.lookup(N('Note'), PDFHexString).decodeText()).toBe('पेज (एक')
    expect(page.lookup(N('Link'), PDFDict).lookup(N('T'), PDFString).decodeText()).toBe(TITLE)
  })
})
