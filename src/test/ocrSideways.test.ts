import type { Block } from 'tesseract.js'
import { describe, expect, it } from 'vitest'
import { wordsIn } from '../lib/ocr'

type Box = [x0: number, y0: number, x1: number, y1: number]
const box = ([x0, y0, x1, y1]: Box) => ({ x0, y0, x1, y1 })
const line = (bbox: Box, words: [string, Box][]) => ({
  bbox: box(bbox),
  words: words.map(([text, own]) => ({ text, confidence: 90, bbox: box(own) })),
})
const page = (...lines: ReturnType<typeof line>[]) => [{ paragraphs: [{ lines }] }] as unknown as Block[]

describe('lines the engine reads', () => {
  it('give the words of an upright line one height', () => {
    const { words, sideways } = wordsIn(
      page(
        line(
          [10, 100, 300, 130],
          [
            ['some', [10, 108, 90, 130]],
            ['Text', [100, 100, 180, 126]],
          ],
        ),
      ),
    )
    expect(sideways).toBe(false)
    expect(words.map(({ y, height }) => [y, height])).toEqual([
      [100, 30],
      [100, 30],
    ])
  })

  it('are known to run down the page, where each word keeps its own place', () => {
    const { words, sideways } = wordsIn(
      page(
        line(
          [500, 40, 530, 400],
          [
            ['some', [500, 40, 530, 120]],
            ['Text', [500, 130, 530, 210]],
          ],
        ),
      ),
    )
    expect(sideways).toBe(true)
    expect(words.map(({ y, height }) => [y, height])).toEqual([
      [40, 80],
      [130, 80],
    ])
  })

  it('do not take a lone digit or an empty page for a sideways one', () => {
    expect(wordsIn(page(line([5, 5, 12, 40], [['1', [5, 5, 12, 40]]]))).sideways).toBe(false)
    expect(wordsIn([]).sideways).toBe(false)
  })
})
