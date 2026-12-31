import { PDFDocument } from '@cantoo/pdf-lib'
import { describe, expect, it } from 'vitest'
import { blocksToPdf, type PdfOptions } from '../lib/docPdf'
import type { DocBlock, TableBlock } from '../lib/docBlocks'
import { cutPages } from '../lib/pagePdf'
import { fitColumns, planSections, SMALLEST, splitColumns } from '../lib/tableFit'

const A4: PdfOptions = { pageSize: 'a4', marginMm: 18 }
const table = (rows: number, columns: number, words = 'word'): TableBlock => ({
  kind: 'table',
  header: true,
  rows: Array.from({ length: rows + 1 }, (_, r) =>
    Array.from({ length: columns }, (_, c) => (r ? `${words} ${r}.${c + 1}` : `Head${c + 1}`)),
  ),
})

/** The words on each page, from what the page draws. */
async function pagesOf(blocks: DocBlock[], options: Partial<PdfOptions> = {}) {
  const blob = await blocksToPdf(blocks, { ...A4, ...options })
  const bytes = await new Promise<Uint8Array>((resolve) => {
    const reader = new FileReader()
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer))
    reader.readAsArrayBuffer(blob)
  })
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const pdf = await getDocument({ data: bytes.slice(), useSystemFonts: true }).promise
  const pages = []
  for (let n = 1; n <= pdf.numPages; n += 1) {
    const page = await pdf.getPage(n)
    const items = (await page.getTextContent()).items as { str: string; transform: number[]; width: number }[]
    const [, , width, height] = page.view
    pages.push({
      width,
      height,
      items,
      text: items.map((item) => item.str).join(' '),
      links: await page.getAnnotations(),
    })
  }
  await PDFDocument.load(bytes)
  return pages
}

describe('tables on pages', () => {
  it('writes the column names again on every page', async () => {
    const pages = await pagesOf([table(120, 3)])
    expect(pages.length).toBeGreaterThan(2)
    for (const page of pages) expect(page.text).toContain('Head1')
    const all = pages.map((page) => page.text).join(' ')
    for (let r = 1; r <= 120; r += 1) expect(all).toContain(`word ${r}.3`)
  })

  it('turns only the pages with the wide table', async () => {
    const pages = await pagesOf([{ kind: 'p', runs: [{ text: 'Hello' }] }, { kind: 'break' }, table(4, 14, 'number')], {
      direction: 'auto',
    })
    expect(pages.map((page) => page.width > page.height)).toEqual([false, true])
  })

  it('keeps every letter between the margins, however wide the table', async () => {
    for (const wide of ['fit', 'split'] as const) {
      const pages = await pagesOf([table(5, 30, 'some words')], { direction: 'auto', wide })
      const all = pages.map((page) => page.text).join(' ')
      for (let c = 1; c <= 30; c += 1) expect(all.replace(/\s+/g, '')).toContain(`somewords5.${c}`)
      for (const page of pages) {
        for (const item of page.items) {
          if (!item.str.trim()) continue
          expect(item.transform[4]).toBeGreaterThan(50)
          expect(item.transform[4] + item.width).toBeLessThan(page.width - 50)
        }
      }
    }
  })

  it('goes on with a row that is taller than a page', async () => {
    const long = Array.from({ length: 1500 }, (_, i) => `w${i}`).join(' ')
    const pages = await pagesOf([
      {
        kind: 'table',
        header: true,
        rows: [
          ['Name', 'Story'],
          ['A', long],
        ],
      },
    ])
    expect(pages.length).toBeGreaterThan(1)
    const all = pages
      .flatMap((page) => page.items.filter((item) => item.transform[5] > 40).map((item) => item.str))
      .join(' ')
    for (const word of ['w0 ', 'w700 ', 'w1499']) expect(all).toContain(word.trim())
  })

  it('puts numbers to the right, and links where they can be pressed', async () => {
    const [page] = await pagesOf([
      {
        kind: 'table',
        header: true,
        rows: [
          ['Item', 'Cost'],
          ['Tea', '5'],
          ['Rent', '12,000'],
        ],
        right: [false, true],
      },
      { kind: 'p', runs: [{ text: 'Go to ' }, { text: 'the shop', href: 'https://example.com/नमस्ते' }] },
    ])
    const ends = ['5', '12,000']
      .map((word) => page.items.find((item) => item.str === word)!)
      .map((item) => item.transform[4] + item.width)
    expect(Math.abs(ends[0] - ends[1])).toBeLessThan(0.5)
    expect(page.links).toHaveLength(1)
    expect(page.links[0].url).toMatch(/^https:\/\/example\.com\/%E0/)
  })
})

describe('planning', () => {
  const need = (natural: number, comfort = natural) => ({ natural, comfort })
  it('fills the page, then shrinks, and never below what can be read', () => {
    expect(fitColumns([need(10), need(30)], 100)).toEqual({ widths: [40, 60], scale: 1 })
    expect(fitColumns([need(10), need(200, 50)], 100)).toEqual({ widths: [10, 90], scale: 1 })
    expect(fitColumns([need(60), need(65)], 100).scale).toBeCloseTo(0.8)
    expect(
      fitColumns(
        Array.from({ length: 50 }, () => need(20)),
        100,
      ).scale,
    ).toBe(SMALLEST)
  })
  it('repeats the first column when the others go on', () => {
    expect(splitColumns([need(10), need(40), need(40), need(40), need(40)], 100)).toEqual([
      [0, 1, 2],
      [0, 3, 4],
    ])
  })
  it('leaves a letter with a wide table standing', () => {
    const words = { kind: 'p' as const, runs: [{ text: 'word '.repeat(600) }] }
    const options = {
      standing: 100,
      lying: 150,
      pad: 1,
      measure: (one: string) => one.length * 2,
      direction: 'auto' as const,
    }
    expect(planSections([words, table(3, 8)], options)[0].landscape).toBe(false)
    expect(planSections([table(3, 8)], options)[0].landscape).toBe(true)
  })
  it('leaves room for the names on the later pages', () => {
    const rows = Array.from({ length: 6 }, (_, i) => ({ top: i * 10, bottom: i * 10 + 10, ...(i ? { head: 10 } : {}) }))
    expect(cutPages(rows, 30)).toEqual([
      { top: 0, bottom: 30 },
      { top: 30, bottom: 50, head: 10 },
      { top: 50, bottom: 60, head: 10 },
    ])
  })
})
