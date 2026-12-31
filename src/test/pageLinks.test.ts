import { describe, expect, it } from 'vitest'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { destTop, findDest, pageLinks, safeHref, wordsIn } from '../lib/pageLinks'
import type { TextItem } from '../lib/pdfView'

const line = (str: string, x: number, y: number, width: number): TextItem =>
  ({ str, transform: [12, 0, 0, 12, x, y], width, height: 12, hasEOL: true }) as TextItem

describe('addresses in a PDF', () => {
  it('opens web, mail and phone addresses only', () => {
    expect(safeHref('https://example.com/a?b=1')).toBe('https://example.com/a?b=1')
    expect(safeHref('mailto:me@example.com')).toBe('mailto:me@example.com')
    expect(safeHref('tel:+4912345')).toBe('tel:+4912345')
    for (const bad of [
      'javascript:alert(1)',
      'JaVaScRiPt:alert(1)',
      'data:text/html,x',
      'file:///etc/passwd',
      'page',
      3,
    ])
      expect(safeHref(bad)).toBeNull()
  })
})

describe('words under a link', () => {
  const items = [line('Read more here', 100, 200, 140), line('Another line', 100, 180, 120)]

  it('takes the words inside the box and leaves the line below', () => {
    expect(wordsIn(items, { x: 98, y: 197, width: 150, height: 14 })).toBe('Read more here')
  })

  it('takes part of a line', () => {
    expect(wordsIn(items, { x: 200, y: 197, width: 60, height: 14 })).toBe('here')
  })

  it('is empty over a picture', () => {
    expect(wordsIn(items, { x: 400, y: 600, width: 50, height: 50 })).toBe('')
  })
})

describe('links on a page', () => {
  const rect = [10, 30, 110, 10]

  it('keeps addresses, places and moves, and drops the rest', () => {
    const links = pageLinks(
      [
        { subtype: 'Link', rect, url: 'https://example.com/' },
        { subtype: 'Link', rect, dest: 'chapter' },
        { subtype: 'Link', rect, action: 'NextPage' },
        { subtype: 'Link', rect, action: 'Print' },
        { subtype: 'Link', rect, url: 'javascript:alert(1)' },
        { subtype: 'Link', rect: [5, 5, 5, 5], dest: 'empty' },
        { subtype: 'Text', rect, url: 'https://example.com/' },
        { subtype: 'Link' },
      ],
      [],
    )
    expect(links.map(({ href, dest, move }) => href ?? dest ?? move)).toEqual([
      'https://example.com/',
      'chapter',
      'NextPage',
    ])
    // The corners can be written in any order.
    expect(links[0].rect).toEqual({ x: 10, y: 10, width: 100, height: 20 })
  })
})

describe('places in the file', () => {
  const doc = {
    numPages: 3,
    getDestination: async (name: string) => (name === 'chapter' ? [{ num: 7 }, { name: 'XYZ' }, 0, 700, null] : null),
    getPageIndex: async ({ num }: { num: number }) => {
      if (num !== 7) throw new Error('not a page')
      return 2
    },
  } as unknown as PDFDocumentProxy

  it('reads the height a place asks for', () => {
    expect(destTop([0, { name: 'XYZ' }, 10, 500, 1])).toBe(500)
    expect(destTop([0, { name: 'XYZ' }, null, null, null])).toBeNull()
    expect(destTop([0, { name: 'FitH' }, 400])).toBe(400)
    expect(destTop([0, { name: 'FitR' }, 1, 2, 3, 4])).toBe(4)
    expect(destTop([0, { name: 'Fit' }])).toBeNull()
  })

  it('finds pages by name, by object and by number, and survives broken ones', async () => {
    expect(await findDest(doc, 'chapter')).toEqual({ page: 2, top: 700 })
    expect(await findDest(doc, [1, { name: 'Fit' }])).toEqual({ page: 1, top: null })
    expect(await findDest(doc, 'nowhere')).toBeNull()
    expect(await findDest(doc, [{ num: 99 }, { name: 'Fit' }])).toBeNull()
    expect(await findDest(doc, [9, { name: 'Fit' }])).toBeNull()
  })
})
