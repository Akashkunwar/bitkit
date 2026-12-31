import { readFile } from 'node:fs/promises'
import { PDFDocument, PDFName, PDFString, StandardFonts, type PDFDict } from '@cantoo/pdf-lib'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { describe, expect, it } from 'vitest'
import { checkPdfa, convertToPdfa, type Level } from '../lib/pdfa'
import { knownFont } from '../lib/pdfStandardFonts'

const N = (value: string) => PDFName.of(value)
const loadFont = async (file: string) =>
  new Uint8Array(await readFile(`node_modules/pdfjs-dist/standard_fonts/${file}`))
const never = async () => {
  throw new Error('No page should need a picture here.')
}
const convert = (bytes: Uint8Array, level: Level) =>
  convertToPdfa(bytes, { level, loadFont, open: never, close: async () => undefined })
const kinds = async (bytes: Uint8Array, level: Level) =>
  (await checkPdfa(bytes, level)).issues.map(({ kind }) => kind).sort()

async function ordinary(): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  doc.setTitle('Yearly report')
  const { context } = doc
  const page = doc.addPage([400, 420])
  let y = 390
  for (const name of Object.values(StandardFonts)) {
    const font = await doc.embedFont(name)
    const sign = name === 'Symbol' ? 'αβγ ∑' : name === 'ZapfDingbats' ? '✔✘✈' : `${name}: “Käse” 12 €`
    page.drawText(sign, { x: 20, y, size: 14, font })
    y -= 27
  }
  page.node.addAnnot(
    context.register(
      context.obj({
        Type: 'Annot',
        Subtype: 'Link',
        Rect: [1, 1, 9, 9],
        A: { S: 'URI', URI: PDFString.of('https://example.com') },
      }),
    ),
  )
  page.node.set(N('Group'), context.obj({ S: 'Transparency', CS: 'DeviceRGB' }))
  doc.addJavaScript('start', 'app.alert(1)')
  const box = doc.getForm().createTextField('name')
  box.setText('Asha')
  box.addToPage(page, { x: 200, y: 20, width: 100, height: 20 })
  return doc.save()
}

describe('PDF/A', () => {
  it('lists why an ordinary file is not one', async () => {
    const check = await checkPdfa(await ordinary(), '2b')
    expect(check.claims).toBeNull()
    expect(check.issues.map(({ kind }) => kind).sort()).toEqual(['fonts', 'id', 'label', 'marks', 'profile', 'scripts'])
    expect(check.issues.find(({ kind }) => kind === 'fonts')).toMatchObject({ count: 15, pages: [1] })
  })

  it.each(['2b', '1b'] as const)('makes one of it (%s)', async (level) => {
    const { bytes, note } = await convert(await ordinary(), level)
    expect(note.after.issues).toEqual([])
    expect(note.after.claims).toBe(level.toUpperCase())
    expect(note).toMatchObject({ drawn: [], fonts: 15 })
    const doc = await PDFDocument.load(bytes, { updateMetadata: false })
    expect(doc.getTitle()).toBe('Yearly report')
    const fonts = doc.getPage(0).node.Resources()!.lookup(N('Font')) as PDFDict
    expect(fonts.values().length).toBeGreaterThan(13)
    const loading = getDocument({ data: bytes.slice(), verbosity: 0 })
    const page = await (await loading.promise).getPage(1)
    const { items } = await page.getTextContent()
    const words = items.map((item) => ('str' in item ? item.str : '')).join('')
    expect(words).toContain('Times-Italic: “Käse” 12 €')
    expect(words).toContain('Asha')
    expect(await page.getAnnotations()).toMatchObject([{ url: 'https://example.com/' }])
    await loading.destroy()
  })

  it('sees inks and see-through parts, which need a picture', async () => {
    const doc = await PDFDocument.create()
    const page = doc.addPage([200, 200])
    const { cmyk } = await import('@cantoo/pdf-lib')
    page.drawRectangle({ x: 10, y: 10, width: 50, height: 50, color: cmyk(0, 1, 1, 0) })
    doc.addPage([200, 200]).drawRectangle({ x: 10, y: 10, width: 50, height: 50, opacity: 0.4 })
    const bytes = await doc.save()
    expect((await checkPdfa(bytes, '2b')).issues.find(({ kind }) => kind === 'cmyk')?.pages).toEqual([1])
    expect(await kinds(bytes, '2b')).not.toContain('transparency')
    expect((await checkPdfa(bytes, '1b')).issues.find(({ kind }) => kind === 'transparency')?.pages).toEqual([2])
    await expect(convert(bytes, '2b')).rejects.toThrow('picture')
  })

  it('knows fonts by the names programs give them', () => {
    expect(knownFont('ABCDEF+Arial,Bold')).toEqual({ family: 'sans', style: 1 })
    expect(knownFont('TimesNewRomanPS-BoldItalicMT')).toEqual({ family: 'serif', style: 3 })
    expect(knownFont('CourierNewPSMT')).toEqual({ family: 'fixed', style: 0 })
    for (const name of ['ArialNarrow', 'Arial-Black', 'ArialUnicodeMS', 'Calibri', 'SymbolMT-Extra'])
      expect(knownFont(name)).toBeNull()
  })
})
