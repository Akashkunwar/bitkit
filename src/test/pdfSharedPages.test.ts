import { PDFDocument, PDFName, StandardFonts, degrees, type PDFRef } from '@cantoo/pdf-lib'
import { describe, expect, it, vi } from 'vitest'
import { destroyPdfJs, openPdfJs } from '../lib/pdfJs'
import { loadPdf } from '../lib/pdfLoad'
import { protectPdf, ALL_ALLOWED } from '../lib/pdfLock'
import { extractPages, mergePdfs, splitPdf } from '../lib/pdfPages'
import { rotatePages } from '../lib/stamp'

vi.spyOn(console, 'warn').mockImplementation(() => undefined)

/** A file whose list of pages names some of its four pages more than once. */
async function repeating(order: number[], branch = false): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const pages = [1, 2, 3, 4].map((n) => {
    const page = doc.addPage([300, 400])
    page.drawText(`Page ${n}`, { x: 50, y: 300, size: 30, font })
    return page
  })
  await doc.flush()
  const root = doc.catalog.Pages()
  const kids = (refs: PDFRef[]) => doc.context.obj(refs)
  if (branch) {
    // The whole branch is named twice.
    const own = doc.context.obj({ Type: 'Pages', Count: order.length }) as typeof root
    own.set(PDFName.of('Kids'), kids(order.map((i) => pages[i].ref)))
    own.set(PDFName.of('Parent'), doc.catalog.get(PDFName.of('Pages'))!)
    const ref = doc.context.register(own)
    for (const i of order) pages[i].node.set(PDFName.of('Parent'), ref)
    root.set(PDFName.of('Kids'), kids([ref, ref]))
    root.set(PDFName.of('Count'), doc.context.obj(order.length * 2))
  } else {
    root.set(PDFName.of('Kids'), kids(order.map((i) => pages[i].ref)))
    root.set(PDFName.of('Count'), doc.context.obj(order.length))
  }
  return doc.save({ updateFieldAppearances: false })
}

async function wordsIn(bytes: Uint8Array, password?: string): Promise<string[]> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const getDocument = (source: object) => pdfjs.getDocument({ ...source, verbosity: 0 } as never)
  const doc = await openPdfJs({ getDocument } as never, bytes, password)
  try {
    const out: string[] = []
    // From the back, as somebody might jump to a page.
    for (let n = doc.numPages; n >= 1; n -= 1) {
      const { items } = await (await doc.getPage(n)).getTextContent()
      out.unshift(items.map((item) => ('str' in item ? item.str : '')).join(''))
    }
    return out
  } finally {
    await destroyPdfJs(doc)
  }
}

const named = (order: number[]) => order.map((i) => `Page ${i + 1}`)

describe('a PDF that lists a page twice', () => {
  it.each([[[0, 1, 2, 3, 3]], [[0, 0, 1, 2, 2]], [[0, 1, 0, 2]], [[2, 2, 2]]])('opens %j', async (order) => {
    expect(await wordsIn(await repeating(order))).toEqual(named(order))
  })

  it('opens when a whole part of the list is repeated', async () => {
    expect(await wordsIn(await repeating([0, 1], true))).toEqual(named([0, 1, 0, 1]))
  })

  it('opens when it has a password as well', async () => {
    const locked = await protectPdf(await repeating([0, 1, 1]), {
      userPassword: 'open',
      ownerPassword: 'owner',
      permissions: ALL_ALLOWED,
    })
    expect(await wordsIn(locked, 'open')).toEqual(named([0, 1, 1]))
  })

  it('opens without a lock when a password is given all the same', async () => {
    expect(await wordsIn(await repeating([0, 1, 1]), 'open')).toEqual(named([0, 1, 1]))
  })

  it('can be joined, split and turned like any other', async () => {
    const source = await repeating([0, 1, 1])
    expect(await wordsIn(await mergePdfs([source, source]))).toEqual(named([0, 1, 1, 0, 1, 1]))
    expect(await wordsIn(await extractPages(source, [2, 0]))).toEqual(named([1, 0]))
    expect(await splitPdf(source)).toHaveLength(3)
    // Only the one that was asked for turns.
    const turned = (await PDFDocument.load(await rotatePages(source, '3', 1))).getPages()
    expect(turned.map((page) => page.getRotation())).toEqual([0, 0, 90].map(degrees))
  })

  it('leaves the other files as they are', async () => {
    const { doc } = await loadPdf(await repeating([0, 1, 2, 3]))
    expect(doc.getPageCount()).toBe(4)
    expect(new Set(doc.getPages().map((page) => page.ref)).size).toBe(4)
  })
})
