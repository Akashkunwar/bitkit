import { PDFDocument, PDFName, PDFRawStream, PDFString, StandardFonts } from '@cantoo/pdf-lib'
import { describe, expect, it, vi } from 'vitest'
import { pictureScale, safeScale } from '../lib/pdfPictureShrink'
import { compactPdf, fitUnder, repackPdf, stripPdfMetadata, type CompactOptions } from '../lib/pdfShrink'

const XMP = '<x:xmpmeta xmlns:x="adobe:ns:meta/"><dc:creator>Hidden Person</dc:creator></x:xmpmeta>'
const text = (bytes: Uint8Array) => new TextDecoder('latin1').decode(bytes)

async function report({ streams = true } = {}): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  const page = doc.addPage([300, 400])
  page.drawText('Words that stay words', { font: await doc.embedFont(StandardFonts.Helvetica), x: 20, y: 200 })
  doc.setAuthor('Hidden Person')
  const block = PDFRawStream.of(
    doc.context.obj({ Type: 'Metadata', Subtype: 'XML', Length: XMP.length }),
    new TextEncoder().encode(XMP),
  )
  doc.catalog.set(PDFName.of('Metadata'), doc.context.register(block))
  return doc.save({ useObjectStreams: streams })
}

const options = (over: Partial<CompactOptions> = {}): CompactOptions => ({
  way: 'keep',
  preset: 'ebook',
  strip: true,
  open: vi.fn(() => Promise.reject(new Error('not needed'))),
  close: () => Promise.resolve(),
  ...over,
})

describe('taking hidden details out', () => {
  it('removes the XMP block and not only the plain list', async () => {
    const source = await report()
    expect(text(source)).toContain('Hidden Person')
    const clean = await stripPdfMetadata(source)
    expect(text(clean)).not.toContain('Hidden Person')
    const doc = await PDFDocument.load(clean, { updateMetadata: false })
    expect(doc.catalog.has(PDFName.of('Metadata'))).toBe(false)
    expect(doc.getAuthor()).toBeUndefined()
  })

  it('does so in every way of shrinking, and leaves them when asked to', async () => {
    const source = await report()
    expect(text((await compactPdf(source, options({ way: 'lossless' }))).bytes)).not.toContain('Hidden Person')
    expect(text((await compactPdf(source, options())).bytes)).not.toContain('Hidden Person')
    expect(text((await compactPdf(source, options({ strip: false }))).bytes)).toContain('Hidden Person')
  })
})

describe('links and form fields', () => {
  it('still work in the smaller file', async () => {
    const doc = await PDFDocument.create()
    const page = doc.addPage([300, 400])
    doc.getForm().createTextField('name').addToPage(page, { x: 20, y: 300, width: 100, height: 20 })
    const link = doc.context.obj({
      Type: 'Annot',
      Subtype: 'Link',
      Rect: [10, 10, 60, 30],
      A: { S: 'URI', URI: PDFString.of('https://example.org') },
    })
    page.node.addAnnot(doc.context.register(link))
    const made = await compactPdf(await doc.save({ useObjectStreams: false }), options())
    const after = await PDFDocument.load(made.bytes)
    after.getForm().getTextField('name').setText('Asha')
    expect(after.getPage(0).node.Annots()?.size()).toBe(2)
    expect(after.getForm().getTextField('name').getText()).toBe('Asha')
  })
})

describe('never larger than before', () => {
  it('gives the original back when nothing can be saved', async () => {
    const small = await repackPdf(await stripPdfMetadata(await report()))
    for (const way of ['keep', 'lossless'] as const) {
      const made = await compactPdf(small, options({ way }))
      expect(made.bytes.length).toBeLessThanOrEqual(small.length)
      if (made.did === 'original') expect(made.bytes).toBe(small)
    }
  })

  it('does not open a file for drawing when there are no pictures in it', async () => {
    const plan = options({ maxBytes: 10 })
    const made = await compactPdf(await report({ streams: false }), plan)
    expect(plan.open).not.toHaveBeenCalled()
    expect(made.did).toBe('rewritten')
    expect(made.withinLimit).toBe(false)
  })

  it('packs a stream that was left unpacked', async () => {
    const doc = await PDFDocument.create()
    const page = doc.addPage([300, 400])
    const words = 'BT ET '.repeat(4000)
    const loose = PDFRawStream.of(doc.context.obj({ Length: words.length }), new TextEncoder().encode(words))
    page.node.set(PDFName.of('Contents'), doc.context.register(loose))
    const source = await doc.save()
    expect((await repackPdf(source)).length).toBeLessThan(source.length / 5)
  })
})

describe('looking for the best quality under a limit', () => {
  // A stand-in for a file whose size follows quality and sharpness.
  const make = (full: number) => (look: { quality: number; size: number }) =>
    Promise.resolve(new Uint8Array(Math.round(full * look.size ** 1.7 * (0.2 + look.quality))))

  it('keeps the first try when it fits', async () => {
    const tries = vi.fn(make(1000))
    expect((await fitUnder(5000, 0, tries)).fits).toBe(true)
    expect(tries).toHaveBeenCalledTimes(1)
  })

  it('comes close to the limit and never over it', async () => {
    for (const limit of [90_000, 60_000, 40_000, 20_000]) {
      const found = await fitUnder(limit, 0, make(100_000))
      expect(found.fits, `${limit}`).toBe(true)
      expect(found.bytes.length).toBeLessThanOrEqual(limit)
      expect(found.bytes.length, `${limit}`).toBeGreaterThan(limit * 0.6)
    }
  })

  it('gives the smallest there is when none fits', async () => {
    const found = await fitUnder(10, 0, make(100_000))
    expect(found.fits).toBe(false)
    expect(found.look.size).toBeCloseTo(0.4)
  })
})

describe('pages as large as a poster', () => {
  it('get smaller under a limit, although they have few dots for each inch', () => {
    const photo = { width: 4000, height: 3000, shown: { width: 4000, height: 3000 } }
    expect(pictureScale(photo, { dpi: 150, size: 1 })).toBe(1)
    expect(pictureScale(photo, { dpi: 150, size: 0.4 })).toBeCloseTo(0.4)
    expect(pictureScale({ ...photo, shown: null }, { dpi: 150, size: 0.5 })).toBe(0.5)
    expect(pictureScale({ ...photo, shown: { width: 480, height: 360 } }, { dpi: 150, size: 1 })).toBeCloseTo(0.25)
  })

  it('stay within what a phone can draw', () => {
    for (const [w, h] of [
      [5000, 7000],
      [14400, 14400],
      [595, 14400],
    ]) {
      const scale = safeScale(w, h, 220 / 72)
      expect(Math.max(w, h) * scale).toBeLessThanOrEqual(8192.01)
      expect(w * h * scale * scale).toBeLessThanOrEqual(16_000_001)
    }
    expect(safeScale(595, 842, 2)).toBe(2)
  })
})
