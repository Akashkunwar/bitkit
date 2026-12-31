import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { PDFDocument } from '@cantoo/pdf-lib'
import { emptyInvoice, invoicePdf, itemId, type Invoice } from '../lib/invoice'
import { blocksToPdf } from '../lib/docPdf'
import { openPaper } from '../lib/pdfPaper'
import { serveBundledFiles } from './localAssets'

beforeAll(serveBundledFiles)
afterAll(() => vi.unstubAllGlobals())

async function bytesOf(blob: Blob): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer))
    reader.onerror = () => reject(reader.error)
    reader.readAsArrayBuffer(blob)
  })
}

type Placed = { text: string; page: number; x: number; y: number; right: number }

/** Every piece of text and where it stands, in millimetres from the top left. */
async function placed(blob: Blob): Promise<Placed[]> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const doc = await pdfjs.getDocument({ data: await bytesOf(blob), verbosity: 0 }).promise
  const mm = 25.4 / 72
  const out: Placed[] = []
  for (let n = 1; n <= doc.numPages; n += 1) {
    const page = await doc.getPage(n)
    for (const item of (await page.getTextContent()).items) {
      if (!('str' in item) || !item.str.trim()) continue
      const x = item.transform[4] * mm
      out.push({
        text: item.str,
        page: n,
        x,
        y: (page.view[3] - item.transform[5]) * mm,
        right: x + item.width * mm,
      })
    }
  }
  return out
}

const invoice = (change: Partial<Invoice> = {}): Invoice => ({ ...emptyInvoice(), ...change })

describe('the sheet that invoices and documents are drawn on', () => {
  it('puts text where it was asked to, measured from the top left', async () => {
    const paper = await openPaper()
    paper.setSize(12).text('left', 20, 30).text('right', 190, 40, 'right').text('middle', 105, 50, 'center')
    const [left, right, middle] = await placed(await paper.finish())
    expect(left).toMatchObject({ text: 'left', page: 1 })
    expect(left.x).toBeCloseTo(20, 1)
    expect(left.y).toBeCloseTo(30, 1)
    expect(right.right).toBeCloseTo(190, 0)
    expect((middle.x + middle.right) / 2).toBeCloseTo(105, 0)
  })

  it('ends exactly at the right margin, whatever the letters', async () => {
    const paper = await openPaper()
    // Pairs that a kerned width would count as narrower than they are drawn.
    const lines = ['For Your Toy Van', 'AVAVAVAVAV', 'No.: RCPT-001']
    lines.forEach((line, i) => paper.setSize(20).text(line, 190, 30 + i * 10, 'right'))
    const ends = (await placed(await paper.finish())).map(({ right }) => right)
    expect(ends).toHaveLength(3)
    for (const end of ends) expect(Math.abs(end - 190)).toBeLessThan(0.05)
  })

  it('breaks lines at the width and keeps typed line breaks', async () => {
    const paper = await openPaper()
    paper.setSize(10)
    const lines = paper.split(`one two three four five six seven\nnext ${'x'.repeat(90)}`, 40)
    expect(lines.length).toBeGreaterThan(4)
    for (const line of lines) expect(paper.measure(line)).toBeLessThanOrEqual(40.01)
    expect(lines.join('').replace(/\s/g, '')).toBe(`onetwothreefourfivesixsevennext${'x'.repeat(90)}`)
  })

  it('skips a picture it cannot read', async () => {
    const paper = await openPaper()
    expect(await paper.readPicture('data:image/png;base64,AAAA')).toBeNull()
    expect(await paper.readPicture('data:image/webp;base64,AAAA')).toBeNull()
    expect(await paper.readPicture('')).toBeNull()
  })
})

describe('invoice PDF', () => {
  it('prints every line, with amounts that add up, and stays small', async () => {
    const blob = await invoicePdf(invoice({ discount: 10 }))
    expect(blob.type).toBe('application/pdf')
    expect(blob.size).toBeLessThan(6000)
    const items = await placed(blob)
    const text = items.map((item) => item.text)
    expect(text).toEqual(expect.arrayContaining(['Design work', 'Revisions', 'Rs. 16,800.00', '-Rs. 1,680.00']))
    // (16,800 - 1,680) + 18% of 15,120
    expect(text).toContain('Rs. 17,841.60')
    const amounts = items.filter((item) => /\.\d\d$/.test(item.text) && item.right > 180)
    for (const item of amounts) expect(item.right).toBeCloseTo(192, 0)
  })

  it('names the file inside, so a reader shows a title', async () => {
    const pdf = await PDFDocument.load(await bytesOf(await invoicePdf(invoice({ number: 'INV-7' }))))
    expect(pdf.getTitle()).toBe('Invoice INV-7')
  })

  it('writes Hindi names and the real rupee sign', async () => {
    const blob = await invoicePdf(invoice({ billTo: 'अनीता शर्मा\nदिल्ली' }))
    const text = (await placed(blob)).map((item) => item.text).join('\n')
    expect(text).toContain('अनीता शर्मा')
    expect(text).toContain('दिल्ली')
    expect(text).toContain('₹16,800.00')
    expect(text).not.toContain('Rs.')
    expect(text).toContain('Bill to')
  })

  it('carries long lists and long notes over to more pages without running off the paper', async () => {
    const items = Array.from({ length: 60 }, (_, i) => ({
      id: itemId(),
      description: `Item number ${i + 1}`,
      quantity: 1,
      rate: 10,
    }))
    const notes = Array.from({ length: 90 }, (_, i) => `Note line ${i + 1}`).join('\n')
    const all = await placed(await invoicePdf(invoice({ items, notes })))
    for (const item of all) expect(item.y, item.text).toBeLessThan(297 - 15)
    expect(new Set(all.map((item) => item.page)).size).toBeGreaterThan(3)
    expect(all.filter((item) => item.text.startsWith('Item number'))).toHaveLength(60)
    expect(all.filter((item) => item.text.startsWith('Note line'))).toHaveLength(90)
  })
})

describe('document PDF', () => {
  const opts = { pageSize: 'a4' as const, marginMm: 20, title: 'Notes' }

  it('breaks a word longer than the line instead of losing it off the page', async () => {
    const long = 'x'.repeat(400)
    const all = await placed(await blocksToPdf([{ kind: 'p', runs: [{ text: `Start ${long} end` }] }], opts))
    const body = all.filter((item) => !/^\d|Page/.test(item.text))
    expect(
      body
        .map((item) => item.text)
        .join('')
        .match(/x/g),
    ).toHaveLength(400)
    for (const item of body) expect(item.right).toBeLessThan(210 - 19)
  })
})
