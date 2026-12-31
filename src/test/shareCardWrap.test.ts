import { describe, expect, it } from 'vitest'
import { wrap, type Pen } from '../prerender/shareCard'

/** Every letter is half as wide as the text is high. */
const pen: Pen = (text) => ({ d: '', width: text.length * 500 })

describe('lines on a link preview picture', () => {
  it('keep a number together with its unit', () => {
    expect(wrap('Compress image to 50 KB', 95, 700, pen)).toEqual(['Compress image to', '50 KB'])
  })

  it('keep every word, in order', () => {
    const text = 'Under 100 KB, or 1 MB  for 3 files, जैसे 20 KB में'
    expect(wrap(text, 150, 400, pen).join(' ')).toBe(text.replace(/\s+/g, ' '))
  })
})
