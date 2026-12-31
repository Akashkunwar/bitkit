import { describe, expect, it } from 'vitest'
import { keyboardBoard, SCREEN_COLOURS } from '../lib/diagnose'
import {
  buttonChanges,
  cellAt,
  countableKeys,
  EMPTY_LOG,
  KEY_COMBOS,
  missedCells,
  missedRegions,
  pressDown,
  pressUp,
  touchGrid,
  viewCombo,
  type PressLog,
} from '../lib/inputTest'
import { GAMMAS, halfLight, shadeEdges, slideX } from '../lib/screenTest'

/** Each pair is when the press began and when it ended. */
const log = (...pairs: [number, number][]) =>
  pairs.reduce<PressLog>((state, [down, up]) => pressUp(pressDown(state, down), up), EMPTY_LOG)

describe('keys and buttons that fire twice', () => {
  it('leaves slow presses and quick human double clicks alone', () => {
    expect(log([0, 80], [1000, 1080], [2000, 2070]).doubles).toBe(0)
    expect(log([0, 60], [130, 190], [255, 310])).toMatchObject({ presses: 3, doubles: 0, fastest: 125, worst: null })
    // About fourteen clicks a second, as fast as anyone manages with one finger.
    expect(log([0, 38], [70, 108], [140, 178]).doubles).toBe(0)
  })

  it('catches a switch that bounces when pressed', () => {
    expect(log([0, 6], [14, 90], [1000, 1080])).toMatchObject({ presses: 3, doubles: 1, worst: 8, fastest: 14 })
  })

  it('catches a button that lets go for an instant while it is held', () => {
    expect(log([0, 900], [908, 2000])).toMatchObject({ doubles: 1, worst: 8 })
  })

  it('counts a second press even when the release in between never came', () => {
    const twice = pressDown(pressDown(EMPTY_LOG, 0), 12)
    expect(twice).toMatchObject({ presses: 2, doubles: 1, worst: 12 })
  })
})

describe('mouse buttons pressed together', () => {
  it('reads each button from the bits, in the order the browser numbers them', () => {
    expect(buttonChanges(0, 1)).toEqual({ down: [0], up: [] })
    expect(buttonChanges(1, 3)).toEqual({ down: [2], up: [] })
    expect(buttonChanges(3, 4)).toEqual({ down: [1], up: [0, 2] })
    expect(buttonChanges(24, 8)).toEqual({ down: [], up: [4] })
    expect(buttonChanges(5, 5)).toEqual({ down: [], up: [] })
  })
})

describe('keys held together', () => {
  it('asks only for keys that every board shows', () => {
    for (const os of ['mac', 'windows', 'linux'] as const) {
      for (const keyboard of ['us', 'uk', 'fr', 'de'] as const) {
        expect(keyboardBoard(os, keyboard).codes).toEqual(expect.arrayContaining(KEY_COMBOS.flat()))
      }
    }
  })

  it('names the key that did not arrive and any that came uninvited', () => {
    const combo = ['KeyW', 'KeyA', 'Space']
    expect(viewCombo(combo, ['KeyW']).state).toBe('waiting')
    expect(viewCombo(combo, ['KeyW', 'KeyA'])).toEqual({ state: 'partial', missing: ['Space'], extra: [] })
    expect(viewCombo(combo, ['Space', 'KeyA', 'KeyW', 'KeyS'])).toEqual({ state: 'pass', missing: [], extra: ['KeyS'] })
  })

  it('notices a set that loses two keys at once', () => {
    const combo = ['KeyA', 'KeyS', 'KeyD', 'Space']
    expect(viewCombo(combo, ['KeyA', 'KeyS'])).toEqual({ state: 'partial', missing: ['KeyD', 'Space'], extra: [] })
    expect(viewCombo(combo, ['KeyA']).state).toBe('waiting')
  })

  it('does not count keys whose release the system hides', () => {
    expect(countableKeys(['KeyA', 'KeyB', 'MetaLeft'], true)).toEqual([])
    expect(countableKeys(['KeyA', 'KeyB', 'MetaLeft'], false)).toHaveLength(3)
    expect(countableKeys(['CapsLock', 'KeyA'], true)).toEqual(['KeyA'])
  })
})

describe('the touch grid', () => {
  const grid = { cols: 9, rows: 19 }

  it('uses fingertip squares on any size of screen', () => {
    expect(touchGrid(390, 844)).toEqual(grid)
    expect(touchGrid(10, 10)).toEqual({ cols: 1, rows: 1 })
    for (const [width, height] of [
      [320, 640],
      [844, 390],
      [1024, 1366],
    ]) {
      const { cols, rows } = touchGrid(width, height)
      expect(width / cols).toBeGreaterThan(38)
      expect(width / cols).toBeLessThan(50)
      expect(height / rows).toBeGreaterThan(38)
      expect(height / rows).toBeLessThan(50)
    }
  })

  it('finds the square under a finger, including the very edge', () => {
    expect(cellAt(grid, 390, 844, 0, 0)).toBe(0)
    expect(cellAt(grid, 390, 844, 390, 844)).toBe(9 * 19 - 1)
    expect(cellAt(grid, 390, 844, 60, 0)).toBe(1)
    expect(cellAt(grid, 390, 844, -1, 5)).toBeNull()
    expect(cellAt(grid, 390, 844, 5, 900)).toBeNull()
  })

  it('says where the missed squares are, worst first', () => {
    const all = Array.from({ length: 9 * 19 }, (_, cell) => cell)
    // The bottom row, and one square at the top left.
    const dead = new Set([0, ...all.slice(-9)])
    const missed = missedCells(grid, new Set(all.filter((cell) => !dead.has(cell))))
    expect(missed).toEqual([...dead])
    expect(missedRegions(grid, missed)).toEqual(['bottom-left', 'bottom', 'bottom-right', 'top-left'])
    expect(missedRegions(grid, [])).toEqual([])
  })
})

describe('screen test pictures', () => {
  it('lights one kind of dot at a time, so a dead one cannot hide', () => {
    const fill = (id: string) => SCREEN_COLOURS.find((colour) => colour.id === id)?.fill
    expect([fill('red'), fill('green'), fill('blue')]).toEqual(['#ff0000', '#00ff00', '#0000ff'])
  })

  it('works out the grey that matches half the light', () => {
    expect(GAMMAS.map(halfLight)).toEqual([174, 180, 186, 191, 195])
  })

  it('covers the whole width with every shade in order', () => {
    const edges = shadeEdges(1000)
    expect(edges[0]).toBe(0)
    expect(edges[256]).toBe(1000)
    expect(edges.every((edge, i) => i === 0 || edge > edges[i - 1])).toBe(true)
  })

  it('slides from just off the left to just off the right, then starts over', () => {
    expect(slideX(0, 480, 800, 100)).toBe(-100)
    expect(slideX(1000, 480, 800, 100)).toBe(380)
    expect(slideX(1875, 480, 800, 100)).toBe(-100)
  })
})
