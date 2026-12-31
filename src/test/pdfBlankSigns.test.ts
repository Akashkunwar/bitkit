import { describe, expect, it } from 'vitest'
import { blankness } from '../lib/pdfBlank'

const [width, height] = [595, 842]

/** White paper with thin strokes on it, as small print looks at the size the pages are read at. */
function paper(strokes: { x: number; y: number; w: number; h: number; shade: number }[]) {
  const data = new Uint8ClampedArray(width * height * 4).fill(250)
  for (const { x, y, w, h, shade } of strokes)
    for (let row = y; row < y + h; row += 1)
      for (let at = x; at < x + w; at += 1) data.fill(shade, (row * width + at) * 4, (row * width + at) * 4 + 3)
  return { data, width, height }
}

describe('a thin sign on a page that is empty otherwise', () => {
  it('is seen wherever it stands, so the page is not offered as empty', () => {
    // The old squares lost a "1" that lay across two of them.
    for (let shift = 0; shift < 8; shift += 1)
      expect(blankness(paper([{ x: 290 + shift, y: 780 + shift, w: 1, h: 6, shade: 90 }]))).toBe('marks')
    expect(blankness(paper([{ x: 300, y: 790, w: 6, h: 1, shade: 60 }]))).toBe('marks')
  })

  it('is not dust, however much of it there is', () => {
    const dust = Array.from({ length: 200 }, (_, i) => ({
      x: 30 + ((i * 97) % 530),
      y: 40 + ((i * 193) % 760),
      w: 2,
      h: 2,
      shade: 60,
    }))
    expect(blankness(paper(dust))).toBe('clean')
  })

  it('is not pale print from the other side of the sheet', () => {
    expect(blankness(paper([{ x: 100, y: 100, w: 300, h: 9, shade: 190 }]))).toBe('faint')
  })
})
