import { describe, expect, it } from 'vitest'
import { addSaved, dateStamp, MOST_SAVED, readSaved, type SavedSignature } from '../lib/savedSignatures'
import { clearPaper, hasClearParts, inkBox } from '../lib/signatureInk'

/** A photo of paper that gets darker to the right, with a line of ink across its middle. */
function photo(ink: boolean) {
  const [width, height] = [240, 120]
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const paper = 235 - (x / width) * 110 + ((x * 7 + y * 13) % 5)
      const stroke = ink && x > 40 && x < 200 && Math.abs(y - 60) < 3
      const at = (y * width + x) * 4
      data[at] = stroke ? 20 : paper
      data[at + 1] = stroke ? 30 : paper
      data[at + 2] = stroke ? 90 : paper - 8
      data[at + 3] = 255
    }
  }
  return { data, width, height }
}

describe('a photo of a signature', () => {
  it('keeps the ink and clears the paper, also under a shadow', () => {
    const picture = photo(true)
    expect(hasClearParts(picture)).toBe(false)
    expect(clearPaper(picture)).toBe(true)
    const box = inkBox(picture)!
    expect(box.x).toBeGreaterThan(36)
    expect(box.x + box.w).toBeLessThan(204)
    expect(box.y).toBeGreaterThan(54)
    expect(box.y + box.h).toBeLessThan(66)
    expect(picture.data[(60 * 240 + 180) * 4 + 3]).toBeGreaterThan(200)
    expect(picture.data[(20 * 240 + 230) * 4 + 3]).toBe(0)
  })

  it('says so when there is no signature', () => {
    expect(clearPaper(photo(false))).toBe(false)
    expect(inkBox({ data: new Uint8ClampedArray(16), width: 2, height: 2 })).toBeNull()
  })
})

describe('kept signatures', () => {
  const one = (id: string, kind: SavedSignature['kind'] = 'signature'): SavedSignature => ({
    id,
    kind,
    dataUrl: `data:image/png;base64,${id}`,
    width: 10,
    height: 5,
    made: 1,
  })

  it('keeps the newest of each kind and no doubles', () => {
    let list = [one('i', 'initials')]
    for (let i = 0; i < MOST_SAVED + 3; i += 1) list = addSaved(list, one(String(i)))
    expect(list.filter((item) => item.kind === 'signature')).toHaveLength(MOST_SAVED)
    expect(list.some((item) => item.id === 'i')).toBe(true)
    expect(addSaved(list, { ...list[2], id: 'again' })).toHaveLength(list.length)
  })

  it('leaves out anything damaged', () => {
    expect(readSaved('no')).toEqual([])
    expect(readSaved([null, 3, {}, { ...one('a'), dataUrl: 'https://example.com/a.png' }, one('b')])).toEqual([
      one('b'),
    ])
  })
})

describe('date stamps', () => {
  it('writes the chosen day in every style', () => {
    expect(dateStamp('2026-12-03', 'long', 'en')).toBe('3 December 2026')
    expect(dateStamp('2026-12-03', 'long', 'hi')).toBe('3 दिसंबर 2026')
    expect(dateStamp('2026-12-03', 'day', 'en')).toBe('03/12/2026')
    expect(dateStamp('2026-12-03', 'month', 'en')).toBe('12/03/2026')
    expect(dateStamp('2026-12-03', 'iso', 'en')).toBe('2026-12-03')
    expect(dateStamp('', 'long', 'en')).toBe('')
  })
})
