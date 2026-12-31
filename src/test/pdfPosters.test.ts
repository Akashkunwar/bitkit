import { PDFDocument, degrees } from '@cantoo/pdf-lib'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { describe, expect, it } from 'vitest'
import { blankness } from '../lib/pdfBlank'
import { mmToPt } from '../lib/pdfPageTools'
import {
  LONGEST,
  halvePdf,
  halves,
  longPagePdf,
  longPlan,
  overlayPage,
  overlayPdf,
  posterOffset,
  posterPdf,
  posterPlan,
  type PosterOptions,
} from '../lib/pdfPosters'

const A4 = { width: 595.28, height: 841.89 }
const A3 = { width: 1190.55, height: 841.89 }

async function sample(sizes: { width: number; height: number }[], turn = 0): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  sizes.forEach(({ width, height }, i) => {
    const page = doc.addPage([width, height])
    page.drawText(`left${i + 1}`, { x: 40, y: 40, size: 12 })
    page.drawText(`right${i + 1}`, { x: width - 90, y: height - 60, size: 12 })
    page.setRotation(degrees(turn))
  })
  return doc.save()
}

/** The words inside the visible part of every page, in the order they are drawn. */
async function wordsSeen(bytes: Uint8Array): Promise<{ words: string[]; width: number; height: number }[]> {
  const loading = getDocument({ data: bytes.slice(), verbosity: 0 })
  const doc = await loading.promise
  const out = []
  for (let n = 1; n <= doc.numPages; n += 1) {
    const page = await doc.getPage(n)
    const viewport = page.getViewport({ scale: 1 })
    const { width, height } = viewport
    const { items } = await page.getTextContent()
    const words = items.flatMap((item) => {
      if (!('str' in item) || !item.str.trim()) return []
      const [x, y] = viewport.convertToViewportPoint(item.transform[4], item.transform[5])
      return x >= 0 && y >= 0 && x < width && y < height ? [item.str] : []
    })
    out.push({ words, width: Math.round(width), height: Math.round(height) })
  }
  await loading.destroy()
  return out
}

describe('poster', () => {
  const base: PosterOptions = {
    across: 2,
    sheet: 'a4',
    orientation: 'portrait',
    marginMm: 10,
    overlapMm: 10,
    marks: true,
  }

  it('covers the whole page, and neighbours share the overlap', () => {
    const plan = posterPlan(A4, base)
    expect([plan.columns, plan.rows]).toEqual([2, 2])
    const [first, second] = [posterOffset(plan, 0, 0), posterOffset(plan, 1, 0)]
    expect(first.x).toBeCloseTo(plan.area.x)
    expect(first.y + plan.poster.height).toBeCloseTo(plan.area.y + plan.area.height)
    expect(first.x - second.x).toBeCloseTo(plan.area.width - mmToPt(10))
    // The last sheet still reaches the far edge of the poster.
    expect(second.x + plan.poster.width).toBeCloseTo(plan.area.x + plan.area.width)
    expect(posterOffset(plan, 0, plan.rows - 1).y).toBeGreaterThanOrEqual(plan.area.y - 1)
  })

  it('turns the sheets when that takes less paper', () => {
    expect(posterPlan(A3, { ...base, orientation: 'auto', across: 1 }).sheet.width).toBeCloseTo(841.89)
    expect(posterPlan(A4, { ...base, orientation: 'auto' }).sheet.width).toBeCloseTo(595.28)
  })

  it('makes a sheet for each part, of the chosen pages only', async () => {
    const { bytes, sheets } = await posterPdf(await sample([A4, A4]), { ...base, range: '2' })
    expect(sheets).toBe(4)
    const pages = await wordsSeen(bytes)
    expect(pages[1].words).toContain('right2')
    expect(pages[1].words).toContain('1-2')
    expect(pages[2].words).toContain('left2')
    expect(pages.flatMap(({ words }) => words)).not.toContain('left1')
  })

  it('refuses a margin that leaves nothing', () => {
    expect(() => posterPlan(A4, { ...base, marginMm: 100 })).toThrow(/no room/)
  })
})

describe('cutting pages in two', () => {
  const opts = { cut: 'auto', at: 0.5, secondFirst: false, keepFirst: false } as const

  it('cuts through the longer side', () => {
    expect(halves(A3, opts)[1]).toEqual({ x: 0.5, y: 0, w: 0.5, h: 1 })
    expect(halves(A4, opts)[1]).toEqual({ x: 0, y: 0.5, w: 1, h: 0.5 })
    expect(halves(A3, { ...opts, secondFirst: true })[0].x).toBe(0.5)
  })

  it('makes two A4 pages of an A3 scan and leaves the cover whole', async () => {
    const pages = await wordsSeen(await halvePdf(await sample([A4, A3]), { ...opts, keepFirst: true }))
    expect(pages.map(({ width }) => width)).toEqual([595, 595, 595])
    expect(pages.slice(1).map(({ words }) => words)).toEqual([['left2'], ['right2']])
  })

  it('goes by the page as it is shown when it is turned', async () => {
    const [first, second] = await wordsSeen(await halvePdf(await sample([A4], 90), opts))
    expect([first.width, first.height]).toEqual([421, 595])
    // Turned to the right, the lower left corner is at the top left.
    expect(first.words).toEqual(['left1'])
    expect(second.words).toEqual(['right1'])
  })
})

describe('one long page', () => {
  it('stacks the pages from the top', async () => {
    const { bytes, pages } = await longPagePdf(await sample([A4, { width: 300, height: 400 }]), {
      gapMm: 10,
      sameWidth: false,
    })
    expect(pages).toBe(1)
    const [page] = await wordsSeen(bytes)
    expect(page.height).toBe(Math.round(841.89 + 400 + mmToPt(10)))
    expect(page.words).toEqual(['left1', 'right1', 'left2', 'right2'])
  })

  it('starts another page before readers give up', () => {
    const plan = longPlan(
      Array.from({ length: 40 }, () => A4),
      0,
      true,
    )
    expect(plan.pages).toHaveLength(3)
    for (const { height } of plan.pages) expect(height).toBeLessThanOrEqual(LONGEST)
    expect(plan.pages.flatMap(({ items }) => items.map(({ index }) => index))).toEqual([...Array(40).keys()])
  })
})

describe('letterhead', () => {
  it('chooses the right page of it', () => {
    expect([0, 1, 2, 3].map((i) => overlayPage(i, 2, 'last-repeats'))).toEqual([0, 1, 1, 1])
    expect([0, 1, 2, 3].map((i) => overlayPage(i, 2, 'loop'))).toEqual([0, 1, 0, 1])
    expect(overlayPage(3, 2, 'first')).toBe(0)
  })

  it.each([
    [true, ['HEAD', 'left1', 'right1']],
    [false, ['left1', 'right1', 'HEAD']],
  ])('lies under or over the text, upright on turned pages (behind: %s)', async (behind, order) => {
    const head = await PDFDocument.create()
    head.addPage([841.89, 595.28]).drawText('HEAD', { x: 30, y: 560, size: 14 })
    const bytes = await overlayPdf(await sample([A4], 90), await head.save(), { behind, pages: 'first' })
    const [page] = await wordsSeen(bytes)
    expect(page.words).toEqual(order)
  })
})

describe('empty pages', () => {
  const [width, height] = [595, 842]
  const paper = (shade = 245) => {
    const data = new Uint8ClampedArray(width * height * 4).fill(shade)
    const block = (x: number, y: number, w: number, h: number, ink: number) => {
      for (let j = y; j < y + h; j += 1)
        for (let i = x; i < x + w; i += 1) data.set([ink, ink, ink, 255], (j * width + i) * 4)
      return page
    }
    const page = { data, width, height, block }
    return page
  }

  it('sees white, yellowed and dusty paper as empty', () => {
    expect(blankness(paper(255))).toBe('clean')
    const dusty = paper(225)
    for (let i = 0; i < 300; i += 1) dusty.block((i * 97) % width, (i * 193) % height, 1, 1, 30)
    expect(blankness(dusty)).toBe('clean')
  })

  it('leaves out the dark edge of a scan', () => {
    expect(blankness(paper().block(0, 0, 14, height, 20))).toBe('clean')
  })

  it('tells print that shines through from a page number', () => {
    expect(blankness(paper().block(100, 100, 400, 300, 205))).toBe('faint')
    expect(blankness(paper().block(296, 780, 6, 9, 20))).toBe('marks')
  })

  it('never takes a page of text or a dark cover for empty', () => {
    const text = paper()
    for (let line = 0; line < 12; line += 1) text.block(80, 80 + line * 20, 400, 5, 40)
    expect(blankness(text)).toBeNull()
    expect(blankness(paper(20))).toBeNull()
  })
})
