import { describe, expect, it } from 'vitest'
import { addPoint, discordStamp, lineShares, nextPair, SCREENS, unfollowers } from '../lib/socialScreens'

describe('social screens', () => {
  it('keeps ten screens and four helpers, none named after a game', () => {
    expect(SCREENS).toHaveLength(14)
    expect(new Set(SCREENS.map((item) => item.kind)).size).toBe(14)
    expect(SCREENS.map((item) => item.feature).join(' ')).not.toMatch(/minecraft|xbox|playstation|steam|gta|one piece/i)
  })

  it('lists people who do not follow back', () => {
    expect(unfollowers(['Asha', 'Dev', 'Mina'], ['asha', 'Mina'])).toEqual(['Dev'])
  })

  it('writes nine Discord timestamp forms', () => {
    const stamps = discordStamp(new Date('2026-11-23T12:00:00Z'))
    expect(stamps).toHaveLength(9)
    expect(stamps[0]).toBe('<t:1795435200>')
    expect(stamps).toContain('<t:1795435200:R>')
  })

  it('shares lines and picks a bias pair', () => {
    expect(lineShares({ Asha: 1, Dev: 1 }).map((row) => row.share)).toEqual([0.5, 0.5])
    expect(nextPair(['Asha', 'Dev'], 0)).toEqual(['Asha', 'Dev'])
    expect(addPoint({}, 'Asha').Asha).toBe(1)
  })
})
