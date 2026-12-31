import { describe, expect, it } from 'vitest'
import { contrastRatio, parseHex, ratioText, rgbToHex, suggestForeground } from '../lib/contrast'
import { plainError } from '../lib/plainError'

describe('advice from the contrast checker', () => {
  it('suggests a colour whose hex code really reaches the goal', () => {
    for (let at = 0; at < 0xffffff; at += 40_009) {
      const back = parseHex(`#${at.toString(16).padStart(6, '0')}`)!
      for (const goal of [4.5, 7]) {
        const better = suggestForeground(back, goal)
        if (better) expect(contrastRatio(back, parseHex(rgbToHex(better))!)).toBeGreaterThanOrEqual(goal)
      }
    }
  })

  it('never rounds a failing ratio up to a passing one', () => {
    expect(ratioText(4.499)).toBe('4.49')
    expect(ratioText(21)).toBe('21.00')
  })
})

it('says in both languages that a GIF cannot be opened', () => {
  for (const raw of ['This is not a GIF file.', 'This file is too short to be a GIF.', 'This GIF has no frames.']) {
    expect(plainError(raw, 'en')).toMatch(/could not be opened/)
    expect(plainError(raw, 'hi')).toMatch(/GIF नहीं खुल सका/)
  }
})
