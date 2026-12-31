import { PDFArray, PDFDocument, PDFName, PDFString, degrees } from '@cantoo/pdf-lib'
import { afterEach, describe, expect, it } from 'vitest'
import { grantEngineConsent, revokeEngineConsent } from '../lib/cdnConsent'
import { OCR_ASSETS, OCR_DATA } from '../lib/engineAssets'
import type { OcrWord } from '../lib/ocr'
import { OCR_LANGUAGES, ocrAsks, ocrConsentId, ocrFiles, ocrLanguageOf } from '../lib/ocrLanguages'
import { uprightSize } from '../lib/ocrPage'
import { textBlocks } from '../lib/ocrPages'
import { correctWords } from '../lib/ocrWords'
import { findTilt } from '../lib/pageTilt'
import { addTextToPdf } from '../lib/searchablePdf'

/** Lines of dark words of uneven length on white, leaning clockwise by some degrees. */
function page(lean: number, { width = 700, height = 900, blank = false, seed = 7 } = {}) {
  const data = new Uint8Array(width * height).fill(255)
  if (blank) return { data, width, height }
  let state = seed
  const random = () => (state = (state * 16807) % 2147483647) / 2147483647
  const lines = Array.from({ length: 28 }, () => {
    const line = new Uint8Array(width)
    for (let x = 90; x < width - 90; x += 6 + random() * 4)
      for (const end = Math.min(width - 90, x + 15 + random() * 60); x < end; x += 5 + random() * 4)
        line.fill(1, Math.floor(x), Math.floor(x) + 3)
    return line
  })
  const angle = (-lean * Math.PI) / 180
  const [cx, cy] = [width / 2, height / 2]
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1) {
      const u = Math.floor((x - cx) * Math.cos(angle) - (y - cy) * Math.sin(angle) + cx)
      const v = Math.floor((x - cx) * Math.sin(angle) + (y - cy) * Math.cos(angle) + cy) - 90
      if (v >= 0 && v % 26 < 9 && lines[Math.floor(v / 26)]?.[u]) data[y * width + x] = 20
    }
  return { data, width, height }
}

describe('finding out how a page leans', () => {
  it.each([0, 3, -5, 8])('sees a lean of %s degrees', (lean) => {
    const found = findTilt(page(lean))
    expect(found.degrees).toBeCloseTo(lean, 0)
    expect(found.sideways).toBe(false)
  })
  it('leaves an empty page alone', () => {
    expect(findTilt(page(0, { blank: true }))).toMatchObject({ degrees: 0, sure: false })
  })
})

describe('the languages of OCR', () => {
  afterEach(() => OCR_LANGUAGES.forEach(({ code }) => revokeEngineConsent(ocrConsentId(code))))

  it('reads Hindi with Marathi in front, because the Hindi data has no digit 1', () => {
    expect(ocrFiles(['hin', 'eng'])).toEqual(['mar', 'hin', 'eng'])
    expect(ocrFiles(['mar', 'hin'])).toEqual(['mar', 'hin'])
  })
  it('names everything a first use downloads, and only the language after that', () => {
    const engine = OCR_ASSETS.worker.bytes + OCR_ASSETS.simd.bytes
    expect(ocrAsks(['hin']).bytes).toBe(engine + OCR_DATA.mar.bytes + OCR_DATA.hin.bytes)
    grantEngineConsent('ocr')
    expect(ocrAsks(['eng'])).toEqual({ ids: [], codes: [], bytes: 0 })
    expect(ocrAsks(['tam', 'eng'])).toEqual({ ids: ['ocr-tam'], codes: ['tam'], bytes: OCR_DATA.tam.bytes })
  })
  it('has a yes of its own for every language', () => {
    const ids = OCR_LANGUAGES.map(({ code }) => ocrConsentId(code))
    expect(new Set(ids).size).toBe(ids.length)
    for (const { code } of OCR_LANGUAGES) expect(ocrLanguageOf(ocrConsentId(code))).toBe(code)
  })
})

const words = (text: string): OcrWord[] =>
  text.split(' ').map((word, i) => ({ text: word, x: i * 50, y: 10, width: 40, height: 12, confidence: 90 }))
const said = (list: OcrWord[]) => list.map(({ text }) => text)

describe('corrections typed by hand', () => {
  const read = words('Total Rs. ,25,000 paid in fu11')
  it('puts a corrected word where the wrong one stood', () => {
    const fixed = correctWords(read, 'Total Rs. 1,25,000\npaid in full')
    expect(said(fixed)).toEqual(['Total', 'Rs.', '1,25,000', 'paid', 'in', 'full'])
    expect(fixed[2].x).toBe(100)
  })
  it('keeps the other words in place when some are added or taken out', () => {
    const fixed = correctWords(read, 'Grand Total 1,25,000 was paid in full')
    expect(said(fixed).join(' ')).toBe('Grand Total 1,25,000 was paid in full')
    expect(fixed.find(({ text }) => text === 'paid')?.x).toBe(150)
  })
  it('changes nothing it was given, and copes with an emptied box', () => {
    const before = structuredClone(read)
    expect(correctWords(read, read.map(({ text }) => text).join('  '))).toBe(read)
    correctWords(read, 'Total Rs. more ,25,000 paid in fu11')
    expect(read).toEqual(before)
    expect(correctWords(read, '')).toEqual([])
  })
})

describe('text for Word', () => {
  it('joins the lines of a paragraph and mends split words', () => {
    expect(textBlocks(['One para-\ngraph here\nand on.\n\nTwo'], 'columns')).toEqual([
      { kind: 'p', runs: [{ text: 'One paragraph here and on.' }] },
      { kind: 'p', runs: [{ text: 'Two' }] },
    ])
  })
  it('keeps the lines of a bill, and starts each page on a new one', () => {
    expect(textBlocks(['Tea 40\nBread 35', 'Total 75'], 'rows').map(({ kind }) => kind)).toEqual([
      'p',
      'p',
      'break',
      'p',
    ])
  })
})

describe('a PDF with the words behind its pages', () => {
  const word: OcrWord = { text: 'hello', x: 100, y: 200, width: 80, height: 20, confidence: 95 }
  const reading = { words: [word], scale: 1, turn: 0, tilt: 0 }

  async function scan(rotate = 0) {
    const doc = await PDFDocument.create()
    const sheet = doc.addPage([400, 600])
    sheet.setRotation(degrees(rotate))
    sheet.drawRectangle({ x: 10, y: 10, width: 50, height: 50 })
    sheet.node.set(
      PDFName.of('Annots'),
      doc.context.obj([
        doc.context.obj({
          Type: 'Annot',
          Subtype: 'Link',
          Rect: [190, 290, 210, 310],
          A: { S: 'URI', URI: PDFString.of('https://example.org') },
        }),
      ]),
    )
    doc.addPage([400, 600])
    return doc.save()
  }
  const open = async (bytes: Uint8Array) => (await PDFDocument.load(bytes)).getPages()

  it('turns a page that lay on its side, and leaves the others alone', async () => {
    const { bytes, notes } = await addTextToPdf(await scan(90), new Map([[0, { ...reading, turn: 3 }]]), 'eng')
    const [first, second] = await open(bytes)
    expect(first.getRotation().angle).toBe(0)
    expect(second.getRotation().angle).toBe(0)
    expect(second.getSize()).toEqual({ width: 400, height: 600 })
    expect(notes).toEqual({ signatures: 0, xfa: false })
  })

  it('makes a straightened page large enough for its corners and takes the links along', async () => {
    const { bytes } = await addTextToPdf(await scan(), new Map([[0, { ...reading, tilt: 5 }]]), 'hin')
    const [first] = await open(bytes)
    const size = uprightSize(400, 600, { turn: 0, tilt: 5 })
    expect(first.getWidth()).toBeCloseTo(size.width, 1)
    expect(first.getHeight()).toBeCloseTo(size.height, 1)
    // The link lay in the middle, around which the page turns.
    const link = first.node.Annots()!.lookup(0) as unknown as {
      lookup: (key: PDFName, type: typeof PDFArray) => PDFArray
    }
    const rect = link.lookup(PDFName.of('Rect'), PDFArray)
    expect(rect.asRectangle()).toMatchObject({ x: expect.closeTo(190, 1), y: expect.closeTo(290, 1) })
    expect(first.doc.catalog.get(PDFName.of('Lang'))?.toString()).toContain('hi')
  })
})
