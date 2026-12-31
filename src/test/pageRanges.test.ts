import { describe, expect, it } from 'vitest'
import { chunk, readParts, readRange, startsPart, toggleCut, writeParts, writeRange } from '../lib/pageRanges'

describe('page numbers as people write them', () => {
  it('writes runs short and reads them back', () => {
    expect(writeRange([0, 1, 2, 4])).toBe('1-3, 5')
    expect(writeRange([4, 0, 1])).toBe('5, 1-2')
    expect(readRange('1-3, 5', 9)).toEqual([0, 1, 2, 4])
    expect(writeRange([])).toBe('')
  })

  it('reads open ends, digits of other scripts and each page once', () => {
    expect(readRange('5-', 7)).toEqual([4, 5, 6])
    expect(readRange('-3', 7)).toEqual([0, 1, 2])
    expect(readRange('२-४', 7)).toEqual([1, 2, 3])
    expect(readRange('2, 1-3', 7)).toEqual([1, 0, 2])
  })

  it('says so when a page does not exist', () => {
    expect(() => readRange('9', 3)).toThrow()
    expect(() => readRange('abc', 3)).toThrow()
  })
})

describe('where a file is cut', () => {
  it('makes a file of every piece between commas', () => {
    expect(readParts('1-2, 3-', 5)).toEqual([
      [0, 1],
      [2, 3, 4],
    ])
    expect(writeParts([[0, 1], [4]])).toBe('1-2, 5')
  })

  it('puts a cut before a page and takes it away again', () => {
    const cut = toggleCut([[0, 1, 2, 3]], 2)
    expect(cut).toEqual([
      [0, 1],
      [2, 3],
    ])
    expect(startsPart(cut, 2)).toBe(true)
    expect(toggleCut(cut, 2)).toEqual([[0, 1, 2, 3]])
    expect(toggleCut(cut, 0)).toEqual(cut)
  })

  it('gives a page that was left out a file of its own', () => {
    expect(toggleCut([[0], [3]], 1)).toEqual([[0], [1], [3]])
  })

  it('cuts every so many pages', () => {
    expect(chunk([0, 1, 2, 3, 4], 2)).toEqual([[0, 1], [2, 3], [4]])
    expect(chunk([0, 1], 0)).toEqual([[0], [1]])
  })
})
