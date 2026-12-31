import { describe, expect, it } from 'vitest'
import { layoutFor, padHelp, padKeys, padLayout, readPad, type PadName, type PadState } from '../lib/games/gamepad'
import { GAME_ROSTER } from '../lib/games/roster'

const pad = (axes: number[], down: number[] = [], mapping = 'standard'): PadState => ({
  mapping,
  axes,
  buttons: Array.from({ length: 17 }, (_, index) => ({ pressed: down.includes(index), value: 0 })),
})
const none = new Set<PadName>()
const names = (state: PadState, held: Set<PadName> = none, oneWay = false) => [...readPad(state, held, oneWay)].sort()
const keys = (id: string, state: PadState, slot = 0, pads = 1) => {
  const layout = layoutFor(id)
  return [...padKeys(layout, readPad(state, none, !!layout.oneWay), slot, pads)].sort()
}

describe('reading a controller', () => {
  it('ignores a stick that is nearly at rest, and does not flutter at the edge', () => {
    expect(names(pad([0.3, -0.2]))).toEqual([])
    expect(names(pad([0.6, 0]))).toEqual(['right'])
    expect(names(pad([0.4, 0]))).toEqual([])
    expect(names(pad([0.4, 0]), new Set<PadName>(['right']))).toEqual(['right'])
  })

  it('takes two directions at once, or the stronger one for games that turn', () => {
    expect(names(pad([0.7, -0.7]))).toEqual(['right', 'up'])
    expect(names(pad([0.9, -0.6]), none, true)).toEqual(['right'])
    expect(names(pad([0.6, -0.65]), new Set<PadName>(['right']), true)).toEqual(['right'])
  })

  it('reads the d-pad, triggers and Start', () => {
    expect(names(pad([0, 0], [14, 0, 7, 9]))).toEqual(['a', 'left', 'r', 'start'])
  })

  it('reads the d-pad of a controller without a standard layout, and survives one with nothing', () => {
    const hat = (value: number) => pad([0, 0, 0, 0, 0, 0, 0, 0, 0, value], [], '')
    expect(names(hat(-1))).toEqual(['up'])
    expect(names(hat(-3 / 7))).toEqual(['right'])
    expect(names(hat(1.28))).toEqual([])
    expect(names({ mapping: '', axes: [], buttons: [] })).toEqual([])
  })
})

describe('what a controller does in a game', () => {
  it('presses the keys the game already knows', () => {
    expect(keys('snake', pad([0, -1]))).toEqual(['ArrowUp'])
    expect(keys('asteroids', pad([1, 0], [0]))).toEqual([' ', 'ArrowRight'])
    expect(keys('blocks', pad([0, 0], [0, 3]))).toEqual([' ', 'x'])
  })

  it('shares one controller between two players, or gives each their own', () => {
    expect(keys('pong.2p', pad([0, -1, 0, 1]))).toEqual(['ArrowDown', 'w'])
    expect(keys('pong.2p', pad([0, 1]), 0, 2)).toEqual(['s'])
    expect(keys('pong.2p', pad([0, 1]), 1, 2)).toEqual(['ArrowDown'])
    expect(keys('pong.1p', pad([0, 1]))).toEqual(['ArrowDown'])
  })

  it('knows a layout for real games only, with help in both languages', () => {
    const known = Object.keys(GAME_ROSTER).filter((id) => padLayout(id))
    expect(known.length).toBeGreaterThan(35)
    for (const id of known) {
      const [en, hi] = [padHelp(id, false), padHelp(id, true)]
      expect(hi, id).toHaveLength(en.length)
      for (const [, does] of hi) expect(does, id).toMatch(/[\u0900-\u097f]/)
    }
    expect(padHelp('yacht', false)).toEqual([])
  })
})
