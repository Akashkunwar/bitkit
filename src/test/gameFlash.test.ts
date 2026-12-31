import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/** Loads the module afresh with the given answer to "does this person want less motion?". */
async function load(reduced: boolean) {
  vi.resetModules()
  vi.stubGlobal('window', { matchMedia: () => ({ matches: reduced }) })
  vi.stubGlobal('document', { documentElement: { dataset: {} } })
  return import('../tools/games/engine/canvas')
}

const brush = () => {
  const drawn: string[] = []
  return { drawn, ctx: { set fillStyle(value: string) {}, fillRect: () => drawn.push('rect') } as never }
}

describe('flashes and sparks', () => {
  beforeEach(() => vi.unstubAllGlobals())
  afterEach(() => vi.unstubAllGlobals())

  it('flashes once, then not again for most of a second', async () => {
    const { StageFlash } = await load(false)
    const flash = new StageFlash()
    let lit = 0
    let begun = 0
    let was = 0
    for (let frame = 0; frame < 180; frame++) {
      // Something explodes every other frame for three seconds.
      if (frame % 2 === 0) flash.add(6)
      if (flash.left > was) begun++
      was = flash.left
      if (flash.left) lit++
      flash.step()
    }
    // Never more than three flashes in any second; here well under two.
    expect(begun).toBeLessThanOrEqual(4)
    expect(begun).toBeGreaterThan(1)
    expect(lit).toBeLessThan(40)
  })

  it('never flashes and throws no sparks when less motion is asked for', async () => {
    const { StageFlash, Particles, Popups } = await load(true)
    const flash = new StageFlash()
    flash.add(10)
    const { ctx, drawn } = brush()
    flash.draw(ctx, 10, 10, '255,0,0', 1)
    expect(drawn).toEqual([])
    const sparks = new Particles()
    sparks.burst(5, 5, { count: 20 })
    expect(sparks.list).toEqual([])
    // The words stay, because they carry the score, but hold still.
    const words = new Popups()
    words.add(5, 50, '+10', '#fff')
    const y = words.list[0].y
    words.step()
    expect(words.list[0].y).toBe(y)
  })

  it('throws sparks and lets words rise otherwise', async () => {
    const { Particles, Popups } = await load(false)
    const sparks = new Particles()
    sparks.burst(5, 5, { count: 20 })
    expect(sparks.list.length).toBeGreaterThan(0)
    const words = new Popups()
    words.add(5, 50, '+10', '#fff')
    words.step()
    expect(words.list[0].y).toBeLessThan(50)
  })
})
