import { describe, expect, it } from 'vitest'
import {
  boxBetween,
  cropToShape,
  fitCrop,
  mirror,
  NO_EDIT,
  photoLayout,
  PHOTO_SIZES,
  toneSteps,
  turnRight,
  wrapLines,
} from '../lib/photoEdit'
import { filterWord, LOOKS } from '../lib/photoFilterNames'
import { FILTERS } from '../lib/photoFilters'

const full = { width: 400, height: 200 }

describe('photo editor', () => {
  it('turns the crop with the picture, and four turns bring it back', () => {
    const start = { ...NO_EDIT, crop: { x: 10, y: 20, width: 100, height: 50 }, flipX: true }
    const once = turnRight(start, full)
    // The left of the crop is now its top, and its bottom is 130 from the old bottom edge.
    expect(once).toMatchObject({ turn: 90, crop: { x: 130, y: 10, width: 50, height: 100 }, flipX: false, flipY: true })
    expect(turnRight(turnRight(turnRight(once, full), full), full)).toEqual(start)
  })

  it('mirrors the crop along with the picture', () => {
    const start = { ...NO_EDIT, crop: { x: 10, y: 20, width: 100, height: 50 } }
    expect(mirror(start, full, 'x').crop).toEqual({ x: 290, y: 20, width: 100, height: 50 })
    expect(mirror(start, full, 'y').crop).toEqual({ x: 10, y: 130, width: 100, height: 50 })
    expect(mirror(turnRight(start, full), full, 'y').crop).toEqual({ x: 130, y: 290, width: 50, height: 100 })
  })

  it('keeps a crop inside the picture', () => {
    expect(fitCrop({ x: 390, y: -5, width: 50, height: 0 }, full)).toEqual({ x: 350, y: 0, width: 50, height: 1 })
    expect(fitCrop({ x: 0, y: 0, width: 900, height: 900 }, full)).toBeNull()
  })

  it('makes the largest crop of a shape', () => {
    expect(cropToShape(null, full, 1)).toEqual({ x: 100, y: 0, width: 200, height: 200 })
    expect(cropToShape(null, full, 2)).toBeNull()
    expect(cropToShape({ x: 300, y: 0, width: 100, height: 100 }, full, 1)!.x).toBe(200)
  })

  it('draws a box in any direction and holds its shape at the edge', () => {
    expect(boxBetween({ x: 100, y: 100 }, { x: 60, y: 70 }, full)).toEqual({ x: 60, y: 70, width: 40, height: 30 })
    const square = boxBetween({ x: 300, y: 150 }, { x: 400, y: 200 }, full, 1)
    expect(square).toEqual({ x: 300, y: 150, width: 50, height: 50 })
    expect(boxBetween({ x: 100, y: 100 }, { x: 40, y: 90 }, full, 1)).toEqual({ x: 40, y: 40, width: 60, height: 60 })
  })

  it('puts the border around the photo without covering it', () => {
    const { out, photo } = photoLayout({ ...NO_EDIT, border: 10 }, full)
    expect(photo).toEqual({ x: 25, y: 25, width: 400, height: 200 })
    expect(out).toEqual({ width: 450, height: 250 })
  })

  it('cuts a circle from the middle, in a square', () => {
    const { out, photo, cut } = photoLayout({ ...NO_EDIT, circle: true }, full)
    expect(out).toEqual({ width: 200, height: 200 })
    expect(photo).toEqual({ x: 0, y: 0, width: 200, height: 200 })
    expect(cut).toEqual({ x: 100, y: 0, width: 200, height: 200 })
  })

  it('keeps the chosen size exact, border and circle included', () => {
    for (const { id, width, height } of PHOTO_SIZES) {
      const { out, photo } = photoLayout({ ...NO_EDIT, size: id, border: 5, circle: true }, full)
      expect(out).toEqual({ width, height })
      expect(photo.width).toBe(photo.height)
      expect(photo.x + photo.width).toBeLessThan(width)
    }
  })

  it('does nothing to the pixels until something is changed', () => {
    expect(toneSteps(NO_EDIT)).toEqual([])
    expect(toneSteps({ ...NO_EDIT, contrast: 10, filter: { kind: 'sepia', params: {} } })).toHaveLength(2)
  })

  it('wraps text between words, and a very long word between whole letters', () => {
    const wide = (line: string) => [...line].length
    expect(wrapLines('one two three', 7, wide)).toEqual(['one two', 'three'])
    expect(wrapLines('one\n\ntwo', 9, wide)).toEqual(['one', '', 'two'])
    expect(wrapLines('abcdefgh', 3, wide)).toEqual(['abc', 'def', 'gh'])
    // "कि" is one letter made of two parts.
    expect(wrapLines('किकिकि', 3, wide).join('|')).toBe('कि|कि|कि')
  })

  it('names every filter and every setting in Hindi', () => {
    for (const { label, params } of FILTERS)
      for (const word of [label, ...params.map((spec) => spec.label)])
        expect(filterWord(word, 'hi'), word).toMatch(/[ऀ-ॿ]/)
    const own = ['brightness', 'saturation']
    expect([...LOOKS, ...own].sort()).toEqual(FILTERS.map((filter) => filter.kind).sort())
  })
})
