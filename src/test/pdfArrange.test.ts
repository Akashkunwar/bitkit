import { PDFDocument, StandardFonts, degrees } from '@cantoo/pdf-lib'
import { describe, expect, it } from 'vitest'
import { arrangeFile, joinPages } from '../lib/pdfArrange'
import type { Bookmark } from '../lib/pdfOutline'
import { cropPdf } from '../lib/pdfPages'
import { placeOfPage } from '../lib/pdfPagePlace'
import { chapterParts, chaptersOf, splitBySize, splitInto, titleForFile, usefulLevel } from '../lib/pdfSplit'
import { around, printedArea } from '../lib/pdfTrim'

/** Pages that can be told apart by their width: 201, 202 and so on. */
async function file(count: number, first = 201): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  for (let i = 0; i < count; i += 1) doc.addPage([first + i, 400]).drawText(`Page ${i + 1}`, { font, x: 20, y: 200 })
  return doc.save()
}
const widths = async (bytes: Uint8Array) => (await PDFDocument.load(bytes)).getPages().map((page) => page.getWidth())

describe('pages in any order', () => {
  it('takes, orders and turns the pages of one file', async () => {
    const made = await PDFDocument.load(await arrangeFile(await file(4), [{ page: 3, turn: 1 }, { page: 0 }]))
    expect(made.getPages().map((page) => page.getWidth())).toEqual([204, 201])
    expect(made.getPages().map((page) => page.getRotation().angle)).toEqual([90, 0])
  })

  it('mixes the pages of several files', async () => {
    const bytes = await joinPages(
      [{ bytes: await file(3) }, { bytes: await file(2, 301) }],
      [
        { file: 0, page: 2 },
        { file: 1, page: 1 },
        { file: 0, page: 0, turn: -1 },
      ],
    )
    expect(await widths(bytes)).toEqual([203, 302, 201])
    expect((await PDFDocument.load(bytes)).getPage(2).getRotation().angle).toBe(270)
  })

  it('refuses to write a file without pages', async () => {
    await expect(arrangeFile(await file(1), [])).rejects.toThrow()
  })
})

describe('cropping what is on the screen', () => {
  it('cuts the top as it is shown when the page is turned', async () => {
    for (const [angle, box] of [
      [0, { x: 0, y: 0, width: 300, height: 300 }],
      [90, { x: 200, y: 0, width: 100, height: 500 }],
      [180, { x: 0, y: 200, width: 300, height: 300 }],
      [270, { x: 0, y: 0, width: 100, height: 500 }],
    ] as const) {
      const doc = await PDFDocument.create()
      doc.addPage([300, 500]).setRotation(degrees(angle))
      const made = await PDFDocument.load(await cropPdf(await doc.save(), { top: 200, right: 0, bottom: 0, left: 0 }))
      expect(made.getPage(0).getCropBox(), `turned by ${angle}`).toEqual(box)
    }
  })

  it('starts from the part that an earlier crop left in view', async () => {
    const doc = await PDFDocument.create()
    doc.addPage([300, 500]).setCropBox(50, 100, 200, 300)
    const made = await PDFDocument.load(await cropPdf(await doc.save(), { top: 10, right: 20, bottom: 30, left: 40 }))
    expect(made.getPage(0).getCropBox()).toEqual({ x: 90, y: 130, width: 140, height: 260 })
  })

  it('crops after the turn, by shares of the shown page', async () => {
    const made = await PDFDocument.load(
      await arrangeFile(await file(1), [{ page: 0, turn: 1, crop: { x: 0, y: 0, w: 0.5, h: 1 } }]),
    )
    const place = placeOfPage(made.getPage(0))
    expect([place.width, place.height]).toEqual([200, 201])
  })
})

describe('one file into several', () => {
  it('writes every group, also when a page is in two of them', async () => {
    const parts = await splitInto(await file(6), [
      [{ page: 0 }, { page: 1 }],
      [{ page: 1 }, { page: 5, turn: 1 }],
      [{ page: 3 }],
    ])
    expect(await Promise.all(parts.map((part) => widths(part.bytes)))).toEqual([[201, 202], [202, 206], [204]])
    expect((await PDFDocument.load(parts[1].bytes)).getPage(1).getRotation().angle).toBe(90)
  })

  it('keeps every piece under the size, and names the page that alone is too large', async () => {
    const doc = await PDFDocument.create()
    // Deflate cannot shrink these, so a page weighs what is put on it.
    const weights = [30, 30, 30, 200, 30, 30]
    let seed = 7
    for (const [i, kilo] of weights.entries()) {
      const page = doc.addPage([201 + i, 400])
      const noise = new Uint8Array(kilo * 1024).map(() => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) >> 16)
      const picture = doc.context.stream(noise, {
        Type: 'XObject',
        Subtype: 'Image',
        Width: 32,
        Height: kilo * 32,
        BitsPerComponent: 8,
        ColorSpace: 'DeviceGray',
      })
      page.node.newXObject('Im', doc.context.register(picture))
    }
    const limit = 75 * 1024
    const parts = await splitBySize(
      await doc.save(),
      weights.map((_, page) => ({ page })),
      limit,
    )
    expect(parts.map((part) => part.pages.map(({ page }) => page))).toEqual([[0, 1], [2], [3], [4, 5]])
    expect(parts.map((part) => part.over)).toEqual([false, false, true, false])
    for (const part of parts) expect(part.bytes.length <= limit).toBe(!part.over)
  }, 20_000)

  it('stops when it is told to', async () => {
    const control = new AbortController()
    control.abort()
    await expect(splitInto(await file(3), [[{ page: 0 }]], { signal: control.signal })).rejects.toThrow()
  })
})

describe('cutting at bookmarks', () => {
  const mark = (title: string, page: number | null, children: Bookmark[] = []) =>
    ({ title, page, children }) as unknown as Bookmark

  it('goes one level down when everything is under one entry', () => {
    const list = [mark('Book', 0, [mark('One', 1), mark('Two', 4)])]
    expect(usefulLevel(list)).toBe(2)
    expect(chapterParts(chaptersOf(list, 2), 6)).toEqual([
      { title: 'Book', pages: [0] },
      { title: 'One', pages: [1, 2, 3] },
      { title: 'Two', pages: [4, 5] },
    ])
  })

  it('keeps the pages before the first bookmark, and sorts bookmarks that jump about', () => {
    expect(chapterParts(chaptersOf([mark('B', 3), mark('A', 2), mark('A again', 2)], 1), 5)).toEqual([
      { title: '', pages: [0, 1] },
      { title: 'A', pages: [2] },
      { title: 'B', pages: [3, 4] },
    ])
  })

  it('makes a file name of a title', () => {
    expect(titleForFile('Part 1: Start/End?')).toBe('Part 1 Start End')
    expect(titleForFile('अध्याय २')).toBe('अध्याय २')
    expect(titleForFile('...')).toBe('')
  })
})

describe('the empty margins', () => {
  const paper = (width: number, height: number, shade = 250) => {
    const data = new Uint8ClampedArray(width * height * 4).fill(255)
    for (let i = 0; i < width * height; i += 1) data.fill(shade, i * 4, i * 4 + 3)
    const ink = (x: number, y: number, w: number, h: number) => {
      for (let j = y; j < y + h; j += 1)
        for (let i = x; i < x + w; i += 1) data.fill(20, (j * width + i) * 4, (j * width + i) * 4 + 3)
    }
    return { pixels: { data, width, height }, ink }
  }

  it('finds the print on grey paper and passes over specks of dust', () => {
    const { pixels, ink } = paper(100, 200, 225)
    ink(20, 40, 50, 100)
    ink(2, 2, 1, 1)
    const area = printedArea(pixels, 0)!
    expect(area.x).toBeCloseTo(0.2)
    expect(area.y).toBeCloseTo(0.2)
    expect(area.w).toBeCloseTo(0.5)
    expect(area.h).toBeCloseTo(0.5)
  })

  it('has nothing to say about an empty page', () => {
    expect(printedArea(paper(50, 50).pixels)).toBeNull()
  })

  it('puts one frame around several', () => {
    const frame = around([
      { x: 0.1, y: 0.2, w: 0.5, h: 0.5 },
      { x: 0.3, y: 0.1, w: 0.5, h: 0.2 },
    ])!
    expect(frame.w).toBeCloseTo(0.7)
    expect(frame.h).toBeCloseTo(0.6)
  })
})
