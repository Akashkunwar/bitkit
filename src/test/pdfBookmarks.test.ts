import { describe, expect, it } from 'vitest'
import {
  endOf,
  move,
  pageOf,
  rowsFromText,
  rowsOf,
  shift,
  takeOut,
  textOfRows,
  treeOf,
  type Row,
} from '../lib/bookmarkRows'
import { findHeadings, type TextLine } from '../lib/pdfHeadings'
import { countBookmarks, type Bookmark } from '../lib/pdfOutline'

const shape = (rows: Row[]) => rows.map(({ title, depth }) => `${'>'.repeat(depth)}${title}`).join(' ')
const list = () => rowsFromText('A\t1\n    A1\t2\n    A2\t3\nB\t4\nC\t5')
const line = (text: string, y: number, size = 10): TextLine => ({ text, x: 50, y, size })
const titles = (marks: Bookmark[], depth = 0): string[] =>
  marks.flatMap((mark) => [`${'>'.repeat(depth)}${mark.title}@${mark.page}`, ...titles(mark.children, depth + 1)])

describe('editing bookmarks', () => {
  it('reads a pasted list of contents', () => {
    expect(shape(list())).toBe('A >A1 >A2 B C')
    const dotted = rowsFromText('1 Start ........ 3\n1.1 Why . . . . 4\n2 Results 12\nIndex')
    expect(shape(dotted)).toBe('1 Start >1.1 Why 2 Results Index')
    expect(dotted.map((row) => row.page)).toEqual(['3', '4', '12', ''])
    expect(rowsFromText('अध्याय एक १२')[0]).toMatchObject({ title: 'अध्याय एक', page: '12' })
  })

  it('moves a row together with those under it', () => {
    const rows = list()
    expect(endOf(rows, 0)).toBe(3)
    expect(shape(move(rows, 0, 1))).toBe('B A >A1 >A2 C')
    expect(shape(move(rows, 3, -1))).toBe('B A >A1 >A2 C')
    expect(move(rows, 1, -1)).toBe(rows)
    expect(move(rows, 4, 1)).toBe(rows)
    expect(shape(shift(rows, 3, 1))).toBe('A >A1 >A2 >B C')
    expect(shape(shift(shift(rows, 3, 1), 3, 1))).toBe('A >A1 >A2 >>B C')
    expect(shift(rows, 0, 1)).toBe(rows)
    expect(shape(takeOut(rows, 0))).toBe('A1 A2 B C')
  })

  it('goes from tree to rows and back without losing anything', () => {
    const tree: Bookmark[] = [
      {
        title: 'One',
        page: 0,
        view: ['XYZ', 0, 700, null],
        bold: true,
        open: true,
        children: [{ title: 'Site', page: null, url: 'https://example.com', open: false, children: [] }],
      },
    ]
    const back = treeOf(rowsOf(tree), 5, 'Untitled')
    expect(back).toMatchObject(tree)
    const changed = rowsOf(tree)
    changed[0].page = '3'
    // The old height belongs to the old page.
    expect(treeOf(changed, 5, 'Untitled')[0]).toMatchObject({ page: 2, view: undefined })
    expect(textOfRows(rowsOf(tree))).toBe('One\t1\n    Site')
    expect(pageOf({ ...changed[0], page: '9' }, 5)).toBeUndefined()
    expect(pageOf({ ...changed[0], page: '५' }, 5)).toBe(4)
  })
})

describe('finding headings', () => {
  const page = (...heads: TextLine[]) => [
    line('Company handbook', 820, 9),
    ...heads,
    ...Array.from({ length: 12 }, (_, i) => line('Ordinary words that fill the page and mean little.', 500 - i * 14)),
  ]

  it('uses bigger letters, joins wrapped lines and leaves headers out', () => {
    const found = findHeadings([
      page(line('Working', 780, 24), line('together', 752, 24), line('Hours', 700, 15)),
      page(line('Leave', 780, 15)),
      page(line('Money', 780, 24), line('Pay day', 700, 15.2)),
      page(),
    ])
    expect(titles(found)).toEqual(['Working together@0', '>Hours@0', '>Leave@1', 'Money@2', '>Pay day@2'])
    expect(found[0].view).toEqual(['XYZ', null, 804, null])
    expect(countBookmarks(found)).toBe(5)
  })

  it('uses numbers when all letters are the same size', () => {
    const found = findHeadings([
      page(line('1. Scope', 780), line('1.1 Who it is for', 700)),
      page(line('2 Terms', 780), line('अध्याय 3', 700)),
      page(),
    ])
    expect(titles(found)).toEqual(['1. Scope@0', '>1.1 Who it is for@0', '2 Terms@1', 'अध्याय 3@1'])
  })

  it('finds nothing in plain pages or scans', () => {
    expect(findHeadings([page(), page(), page(), page()])).toEqual([])
    expect(findHeadings([[], []])).toEqual([])
  })
})
