import { PDFDocument, degrees } from '@cantoo/pdf-lib'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { describe, expect, it } from 'vitest'
import { contentOf } from '../lib/pdfObjects'
import {
  DEFAULT_NUMBERS,
  DEFAULT_WATERMARK,
  markCentre,
  numberRuns,
  stampPdf,
  tileCentres,
  type StampOptions,
} from '../lib/stamp'

async function blank(turn: number, crop?: [number, number, number, number]): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  const page = doc.addPage([400, 600])
  page.setRotation(degrees(turn))
  if (crop) page.setCropBox(...crop)
  return doc.save()
}

/** Every text of page one, measured on the page as a reader shows it, from its top left. */
async function seen(bytes: Uint8Array) {
  const doc = await getDocument({ data: bytes.slice(), useSystemFonts: false }).promise
  const page = await doc.getPage(1)
  const viewport = page.getViewport({ scale: 1 })
  const { items } = await page.getTextContent()
  const out = items.flatMap((item) => {
    if (!('str' in item) || !item.str.trim()) return []
    const [a, b, c, d, e, f] = item.transform as number[]
    const [x, y] = viewport.convertToViewportPoint(e, f)
    const [x1, y1] = viewport.convertToViewportPoint(e + a, f + b)
    void [c, d]
    return [{ text: item.str, x, y, slope: Math.round((Math.atan2(y - y1, x1 - x) * 180) / Math.PI), w: item.width }]
  })
  const size = { width: viewport.width, height: viewport.height }
  await doc.loadingTask.destroy()
  return { items: out, size }
}

const only = (options: Partial<StampOptions>): StampOptions => ({
  watermark: null,
  numbers: null,
  margin: 20,
  ...options,
})

describe('marks on turned pages', () => {
  it.each([0, 90, 180, 270])('are upright and in the asked corner at %i degrees', async (turn) => {
    const bytes = await blank(turn)
    const { items, size } = await seen(
      await stampPdf(
        bytes,
        only({
          header: 'Top',
          numbers: { ...DEFAULT_NUMBERS, format: 'page-n', placement: 'bottom-right' },
          watermark: { ...DEFAULT_WATERMARK, angle: 0 },
        }),
      ),
    )
    const find = (text: string) => items.find((item) => item.text === text)!
    for (const item of items) expect(item.slope).toBe(0)
    expect(find('Top').x).toBeCloseTo(20, 0)
    expect(find('Top').y).toBeLessThan(40)
    expect(find('Page 1').x + find('Page 1').w).toBeCloseTo(size.width - 20, 0)
    expect(find('Page 1').y).toBeCloseTo(size.height - 20, 0)
    expect(find('DRAFT').x + find('DRAFT').w / 2).toBeCloseTo(size.width / 2, 0)
  })

  it('stand inside the part that is shown when the edges are trimmed', async () => {
    const { items, size } = await seen(
      await stampPdf(
        await blank(90, [50, 100, 200, 300]),
        only({ numbers: { ...DEFAULT_NUMBERS, format: 'n', placement: 'bottom-left' } }),
      ),
    )
    expect(size).toEqual({ width: 300, height: 200 })
    expect(items[0].x).toBeCloseTo(20, 0)
    expect(items[0].y).toBeCloseTo(180, 0)
  })
})

describe('watermarks', () => {
  it('keep their distance from the edge they stand at', () => {
    const page = { width: 400, height: 600 }
    const box = { width: 100, height: 40 }
    expect(markCentre('top-left', page, box, 20)).toEqual({ x: 70, y: 560 })
    expect(markCentre('middle-center', page, box, 20)).toEqual({ x: 200, y: 300 })
    expect(markCentre('bottom-right', page, box, 20)).toEqual({ x: 330, y: 40 })
  })

  it('get smaller rather than run off the page', async () => {
    const { items } = await seen(
      await stampPdf(
        await blank(0),
        only({ watermark: { ...DEFAULT_WATERMARK, text: 'STRICTLY CONFIDENTIAL COPY', angle: 0, size: 120 } }),
      ),
    )
    expect(items[0].x).toBeGreaterThanOrEqual(-0.5)
    expect(items[0].x + items[0].w).toBeLessThanOrEqual(400.5)
  })

  it.each([0, 45, 90, -30])('never lie over each other when repeated at %i degrees', (angle) => {
    const mark = { width: 300, height: 50 }
    const spots = tileCentres({ width: 595, height: 842 }, mark, angle)
    expect(spots.length).toBeGreaterThan(3)
    const rad = (angle * Math.PI) / 180
    for (const a of spots)
      for (const b of spots) {
        if (a === b) continue
        const [dx, dy] = [b.x - a.x, b.y - a.y]
        const along = Math.abs(dx * Math.cos(rad) + dy * Math.sin(rad))
        const across = Math.abs(dy * Math.cos(rad) - dx * Math.sin(rad))
        expect(along >= mark.width || across >= mark.height).toBe(true)
      }
  })

  it('stay few enough on a very large page', () => {
    expect(tileCentres({ width: 14400, height: 14400 }, { width: 20, height: 5 }, 45).length).toBeLessThan(2500)
  })

  it('can go under what is on the page', async () => {
    const doc = await PDFDocument.create()
    doc.addPage([400, 600]).drawText('Body')
    const source = await doc.save()
    const order = async (behind: boolean) => {
      const out = await PDFDocument.load(
        await stampPdf(source, only({ watermark: { ...DEFAULT_WATERMARK, behind }, footer: 'foot' })),
      )
      const { items } = await seen(await out.save())
      expect(contentOf(out.getPage(0)).length).toBeGreaterThan(0)
      return items.map((item) => item.text)
    }
    expect(await order(true)).toEqual(['DRAFT', 'Body', 'foot'])
    expect(await order(false)).toEqual(['Body', 'DRAFT', 'foot'])
  })
})

describe('numbers over several files', () => {
  const bates = { ...DEFAULT_NUMBERS, format: 'bates' as const, prefix: 'ABC', digits: 4, suffix: '-X' }

  it('go on where the file before stopped', () => {
    expect(numberRuns(bates, [2, 3], true).map(({ first, last }) => [first, last])).toEqual([
      ['ABC0001-X', 'ABC0002-X'],
      ['ABC0003-X', 'ABC0005-X'],
    ])
    expect(numberRuns(bates, [2, 3], false)[1]).toMatchObject({ startAt: 1, countTo: 3 })
  })

  it('leave out the covers, and a file that is only a cover', () => {
    const runs = numberRuns({ ...bates, skipFirst: true, startAt: 10 }, [3, 1, 2], true)
    expect(runs.map(({ startAt }) => startAt)).toEqual([10, 12, 12])
    expect(runs[1].first).toBeNull()
    expect(runs[2].last).toBe('ABC0012-X')
    expect(runs[2].countTo).toBe(12)
  })

  it('counts the whole set in "of 5"', async () => {
    const [, second] = numberRuns(DEFAULT_NUMBERS, [4, 1], true)
    const { items } = await seen(
      await stampPdf(
        await blank(0),
        only({ numbers: { ...DEFAULT_NUMBERS, startAt: second.startAt }, countTo: second.countTo }),
      ),
    )
    expect(items[0].text).toBe('Page 5 of 5')
  })

  it('writes words of your own, and knows the page of a longer file', async () => {
    const { items } = await seen(
      await stampPdf(
        await blank(0),
        only({
          numbers: { ...DEFAULT_NUMBERS, format: 'custom', words: 'Sheet {n}/{total}' },
          part: { index: 6, total: 9 },
          range: '7',
        }),
      ),
    )
    expect(items[0].text).toBe('Sheet 7/9')
  })
})
