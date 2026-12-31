import { describe, expect, it } from 'vitest'
import { fitsAsItIs } from '../lib/picturePage'
import { groupBy, isMixed, moveBefore, orderPages, partName, turnSheets, type Sheet } from '../tools/pages/sheets'

const cards = (...ids: string[]): Sheet[] =>
  ids.map((id) => ({ id, source: id[0], page: Number(id.slice(1)), turn: 0 }))
const ids = (sheets: Sheet[]) => sheets.map((sheet) => sheet.id).join(' ')

describe('the cards of the page grid', () => {
  const list = cards('a0', 'a1', 'b0', 'b1')

  it('moves a page into another file, and to the end', () => {
    expect(ids(moveBefore(list, 'b1', 'a1'))).toBe('a0 b1 a1 b0')
    expect(ids(moveBefore(list, 'a0', null))).toBe('a1 b0 b1 a0')
    expect(ids(moveBefore(list, 'a0', 'a0'))).toBe('a0 a1 b0 b1')
    expect(ids(moveBefore(list, 'gone', 'a0'))).toBe('a0 a1 b0 b1')
  })

  it('knows when files are mixed, and sorts them out', () => {
    const mixed = moveBefore(list, 'b1', 'a1')
    expect(isMixed(list)).toBe(false)
    expect(isMixed(mixed)).toBe(true)
    expect(ids(groupBy(mixed, [{ id: 'b' }, { id: 'a' }]))).toBe('b1 b0 a0 a1')
  })

  it('takes the order that was typed', () => {
    const five = cards('a0', 'a1', 'a2', 'a3', 'a4')
    expect(ids(orderPages(five, 'a', [4, 0, 1]))).toBe('a4 a0 a2 a3 a1')
    expect(ids(orderPages(five, 'a', [0, 1]))).toBe(ids(five))
  })

  it('turns a page together with its own frame', () => {
    const [card] = turnSheets([{ ...list[0], crop: { x: 0, y: 0, w: 0.5, h: 0.25 } }], new Set(['a0']), 1)
    expect(card.turn).toBe(1)
    expect(card.crop).toEqual({ x: 0.75, y: 0, w: 0.25, h: 0.5 })
    expect(turnSheets([card], new Set(['a0']), -1)[0].crop).toEqual({ x: 0, y: 0, w: 0.5, h: 0.25 })
  })

  it('names files after the one they come from', () => {
    expect(partName('report', [6], 120)).toBe('report-page-007')
    expect(partName('report', [0, 1, 2, 4], 9)).toBe('report-pages-1-3,5')
    expect(partName('report', [0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20], 30)).toBe('report-pages')
  })
})

describe('a photo inside a PDF', () => {
  const jpeg = (parts: number, orientation?: number) => {
    const exif = orientation
      ? [
          0xff,
          0xe1,
          0,
          34,
          ...[...'Exif'].map((c) => c.charCodeAt(0)),
          0,
          0,
          ...[0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 1, 18, 0, 3, 0, 0, 0, 1, 0, orientation, 0, 0, 0, 0, 0, 0],
        ]
      : []
    const frame = [0xff, 0xc0, 0, 8 + 3 * parts, 8, 0, 1, 0, 1, parts, ...Array<number>(3 * parts).fill(1)]
    return Uint8Array.from([0xff, 0xd8, ...exif, ...frame, 0xff, 0xda, 0, 2, 1, 2, 0xff, 0xd9])
  }

  it('goes in as it is only when it is upright and in screen colours', () => {
    expect(fitsAsItIs(jpeg(3))).toBe(true)
    expect(fitsAsItIs(jpeg(1))).toBe(true)
    expect(fitsAsItIs(jpeg(3, 1))).toBe(true)
    expect(fitsAsItIs(jpeg(3, 6))).toBe(false)
    expect(fitsAsItIs(jpeg(4))).toBe(false)
    expect(fitsAsItIs(new Uint8Array([1, 2, 3]))).toBe(false)
  })
})
