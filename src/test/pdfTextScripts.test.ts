import { PDFDocument } from '@cantoo/pdf-lib'
import { describe, expect, it } from 'vitest'
import { DEFAULT_NUMBERS, DEFAULT_WATERMARK, stampPdf } from '../lib/stamp'
import { buildTextPdf, previewText, type TextPdfOptions } from '../lib/textPdf'

/** The words on each page, and where each piece starts. */
async function read(bytes: Uint8Array) {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const loading = getDocument({ data: bytes.slice(), verbosity: 0 })
  const doc = await loading.promise
  const pages: { text: string; x: number }[][] = []
  for (let n = 1; n <= doc.numPages; n += 1) {
    const { items } = await (await doc.getPage(n)).getTextContent()
    pages.push(
      items.flatMap((item) =>
        'str' in item && item.str.trim() ? [{ text: item.str, x: item.transform[4] as number }] : [],
      ),
    )
  }
  await loading.destroy()
  return pages
}

const options: TextPdfOptions = {
  paper: 'a4',
  landscape: false,
  marginMm: 20,
  font: 'helvetica',
  fontSize: 12,
  lineHeight: 1.4,
  tabSize: 4,
  header: 'मासिक रिपोर्ट',
  pageNumbers: true,
}

describe('marks on a PDF in any script', () => {
  it('writes a Hindi watermark, header, footer and Bates prefix as text', async () => {
    const doc = await PDFDocument.create()
    doc.addPage([595, 842])
    const bytes = await stampPdf(await doc.save(), {
      watermark: { ...DEFAULT_WATERMARK, text: 'मसौदा', angle: 0 },
      numbers: { ...DEFAULT_NUMBERS, format: 'bates', prefix: 'फ़ाइल-', digits: 4 },
      header: '{file}',
      footer: 'गोपनीय {n}',
      margin: 28,
      filename: 'रिपोर्ट.pdf',
    })
    const texts = (await read(bytes))[0].map(({ text }) => text.normalize('NFC'))
    expect(texts).toEqual(['मसौदा', 'रिपोर्ट.pdf', 'गोपनीय 1', 'फ़ाइल-0001'].map((text) => text.normalize('NFC')))
  })

  it('takes a watermark pasted with a line break', async () => {
    const doc = await PDFDocument.create()
    doc.addPage([595, 842])
    const mark = { ...DEFAULT_WATERMARK, text: 'TOP\nSECRET', angle: 0 }
    const [page] = await read(await stampPdf(await doc.save(), { watermark: mark, margin: 28 }))
    expect(page.map(({ text }) => text).join('')).toBe('TOP SECRET')
  })
})

describe('text to PDF in any script', () => {
  it('keeps Hindi as text, on as many pages as the preview shows', async () => {
    const text = Array.from(
      { length: 80 },
      (_, i) =>
        `पंक्ति ${i + 1}: यह एक लंबा वाक्य है जो पन्ने की चौड़ाई से आगे जाता है, इसलिए इसे दो हिस्सों में बाँटना पड़ता है।`,
    ).join('\n')
    const { bytes, pages } = await buildTextPdf(text, options)
    const layout = await previewText(text, options)
    expect(layout.pages).toHaveLength(pages)
    expect(pages).toBeGreaterThan(1)
    const [first] = await read(bytes)
    expect(first.some((piece) => piece.text.startsWith('पंक्ति 1: यह एक लंबा वाक्य'))).toBe(true)
    expect(first.some((piece) => piece.text === 'मासिक रिपोर्ट')).toBe(true)
  })

  it('starts Urdu lines from the right', async () => {
    const { bytes } = await buildTextPdf('سلام دنیا\nHello', { ...options, header: '', pageNumbers: false })
    const [page] = await read(bytes)
    expect(Math.max(...page.filter((piece) => /[ا-ی]/.test(piece.text)).map((piece) => piece.x))).toBeGreaterThan(300)
    expect(page.find((piece) => piece.text === 'Hello')?.x).toBeLessThan(60)
  })
})
