import { describe, expect, it } from 'vitest'
import { blocksToHtml, type DocBlock } from '../lib/docBlocks'
import { blocksFromHtml } from '../lib/pdf'

const li = (text: string, marker: string, depth = 0): DocBlock => ({ kind: 'li', runs: [{ text }], depth, marker })

describe('lists in the preview of a document', () => {
  it('starts a new list where bullets follow numbers', () => {
    expect(blocksToHtml([li('a', '1.'), li('b', '2.'), li('c', '•')])).toBe(
      '<ol><li>a</li><li>b</li></ol><ul><li>c</li></ul>',
    )
    expect(blocksToHtml([li('a', '1.'), li('x', '•', 1), li('y', '1.', 1), li('b', '2.')])).toBe(
      '<ol><li>a<ul><li>x</li></ul><ol><li>y</li></ol></li><li>b</li></ol>',
    )
  })

  it('keeps the numbers the document has', () => {
    const words: DocBlock = { kind: 'p', runs: [{ text: 'between' }] }
    expect(blocksToHtml([li('a', '1.'), words, li('b', '2.'), li('c', '3.')])).toBe(
      '<ol><li>a</li></ol><p>between</p><ol><li value="2">b</li><li>c</li></ol>',
    )
    expect(blocksToHtml([li('a', 'b)'), li('b', "'><script>")])).toBe(
      `<ol><li style="list-style-type: 'b) '">a</li><li>b</li></ol>`,
    )
  })
})

describe('lists read from a web page or a book', () => {
  it('keep letters, Roman numerals and set numbers', () => {
    const marks = (html: string) => blocksFromHtml(html).map((block) => (block.kind === 'li' ? block.marker : ''))
    expect(marks('<ol type="a"><li>x</li><li>y</li></ol>')).toEqual(['a.', 'b.'])
    expect(marks('<ol type="I" start="4"><li>x</li><li value="9">y</li></ol>')).toEqual(['IV.', 'IX.'])
    expect(marks('<ol><li>x</li></ol><ul><li>y</li></ul>')).toEqual(['1.', '•'])
  })
})
