import { act, createElement, type ComponentType } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { packSaved } from '../lib/games/saved'
import BenchTool from '../tools/games/BenchTool'
import FifteenTool from '../tools/games/FifteenTool'
import SlideTool from '../tools/games/SlideTool'
import SudokuTool from '../tools/games/SudokuTool'
import PlayTool from '../tools/play/PlayTool'

/** Asking before a game is thrown away, and stopping a timed test when the page is hidden. */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let host: HTMLDivElement
let root: Root

const open = (Tool: ComponentType, path: string) =>
  act(async () => {
    window.history.replaceState(null, '', path)
    root.render(createElement(MemoryRouter, { initialEntries: [path] }, createElement(Tool)))
  })
const find = (name: RegExp) =>
  [...document.querySelectorAll<HTMLElement>('button, [role="radio"]')].find((el) =>
    name.test((el.getAttribute('aria-label') ?? el.textContent ?? '').trim()),
  )
const click = (name: RegExp) =>
  act(async () => {
    const target = find(name)
    if (!target) throw new Error(`No button ${name}`)
    target.click()
  })
const key = (name: string) =>
  act(async () => {
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }))
    document.body.dispatchEvent(new KeyboardEvent('keyup', { key: name, bubbles: true }))
  })
const wait = (ms: number) => act(async () => void vi.advanceTimersByTime(ms))
const hide = async () => {
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
  await act(async () => void document.dispatchEvent(new Event('visibilitychange')))
  hidden.mockReturnValue(false)
  await act(async () => void document.dispatchEvent(new Event('visibilitychange')))
}
const phase = () => host.querySelector('.game-frame')?.getAttribute('data-phase')
const shown = (selector: string) => host.querySelector(selector)?.textContent ?? ''
const asked = () => /Start a new game\?/.test(document.body.textContent ?? '')
const keep = (name: string, value: unknown) => localStorage.setItem(`bitkit.game.${name}`, JSON.stringify(value))

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  localStorage.setItem('bitkit-language', 'en')
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  vi.spyOn(window, 'scrollBy').mockImplementation(() => {})
  vi.spyOn(document, 'hasFocus').mockReturnValue(true)
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  document.querySelectorAll('.sheet-backdrop').forEach((el) => el.remove())
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('a game under way is not thrown away unasked', () => {
  const tiles = [
    { id: 1, value: 64, row: 0, col: 0 },
    { id: 2, value: 2, row: 3, col: 2 },
  ]
  const slide = { tiles, score: 380, seed: 5, nextId: 3, moves: 41, over: false, won: false, onward: false }

  it('asks at New game in 2048, and keeps the board when told to', async () => {
    keep('slide.saved', packSaved({ run: slide, prev: null }, Date.now()))
    await open(SlideTool, '/2048')
    await click(/^Resume/)
    await click(/^New game$/)
    expect(asked()).toBe(true)
    await click(/^Keep playing$/)
    expect(asked()).toBe(false)
    expect(shown('.game-hud')).toContain('380')
  })

  it('starts at once when nothing was played yet', async () => {
    await open(SlideTool, '/2048')
    await click(/^New game$/)
    expect(asked()).toBe(false)
  })

  it('keeps a Sudoku under its own level when another level is tapped', async () => {
    await open(SudokuTool, '/sudoku')
    const board = () => [...host.querySelectorAll<HTMLElement>('.sd-cell')]
    const cells = () =>
      board()
        .map((el) => el.querySelector('.sd-value')?.textContent ?? '.')
        .join('')
    await act(async () => board()[cells().indexOf('.')].click())
    await key('5')
    const before = cells()
    await click(/^Hard$/)
    expect(cells()).not.toBe(before)
    await click(/^Easy$/)
    expect(asked()).toBe(false)
    if (find(/^Resume/)) await click(/^Resume/)
    expect(cells()).toBe(before)
  })

  it('asks in Sliding Tiles for the board on show, not for another size, which has a save of its own', async () => {
    await open(FifteenTool, '/fifteen')
    await key('ArrowLeft')
    await key('ArrowRight')
    await key('ArrowUp')
    await key('ArrowDown')
    await click(/^New game$/)
    expect(asked()).toBe(true)
    await click(/^Keep playing$/)
    await click(/^3 × 3$/)
    expect(asked()).toBe(false)
    await click(/^4 × 4$/)
    expect(find(/^Resume/)).toBeTruthy()
  })
})

describe('a timed test stops when the page is hidden', () => {
  beforeEach(() =>
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'] }),
  )

  it('throws out a reaction try in Reflex tests, and keeps the ones before it', async () => {
    await open(PlayTool, '/play')
    await click(/^Play$/)
    await wait(5000)
    expect(shown('.reflex-pad')).toMatch(/Now/)
    await key(' ')
    expect(shown('.game-hud')).toContain('2/5')
    await key(' ')
    await hide()
    expect(phase()).toBe('paused')
    // Nothing turns green behind the pause screen, so the time away is in no average.
    await wait(60_000)
    expect(phase()).toBe('paused')
    await click(/^Resume/)
    expect(phase()).toBe('playing')
    expect(shown('.reflex-pad')).toMatch(/Wait for green/)
    expect(shown('.game-hud')).toContain('2/5')
    await wait(5000)
    expect(shown('.reflex-pad')).toMatch(/Now/)
  })

  it('starts the five lights again', async () => {
    await open(PlayTool, '/play?mode=lights')
    await click(/^Play$/)
    await wait(3100)
    expect(shown('.game-hud')).toContain('3/5')
    await hide()
    await wait(60_000)
    expect(phase()).toBe('paused')
    await click(/^Resume/)
    expect(shown('.game-hud')).toContain('0/5')
    await wait(1100)
    expect(shown('.game-hud')).toContain('1/5')
  })

  it('gives a fresh clock to the click test', async () => {
    await open(PlayTool, '/play?mode=cps')
    await click(/^Play$/)
    await key(' ')
    await key(' ')
    await wait(1000)
    await hide()
    await wait(60_000)
    expect(phase()).toBe('paused')
    await click(/^Resume/)
    expect(shown('.game-hud')).toContain('5.0 s')
    expect(shown('.reflex-cps')).toMatch(/to start/)
  })

  it('asks before another test throws away the tries done, and not before the first', async () => {
    await open(PlayTool, '/play')
    await click(/^Play$/)
    await click(/^Lights$/)
    expect(asked()).toBe(false)
    await click(/^Reaction$/)
    await click(/^Play$/)
    await wait(5000)
    await key(' ')
    await click(/^Lights$/)
    expect(asked()).toBe(true)
    await click(/^Keep playing$/)
    expect(phase()).toBe('paused')
    expect(shown('.game-hud')).toContain('2/5')
  })

  const drill = async (name: RegExp) => {
    await open(BenchTool, '/bench')
    await click(name)
    await click(/^Play$/)
  }

  it('pauses each Skill Tests drill, and none moves on by itself', async () => {
    for (const name of [
      /^Reaction$/,
      /^Sequence$/,
      /^Aim$/,
      /^Numbers$/,
      /^Words$/,
      /^Chimp$/,
      /^Squares$/,
      /^Typing$/,
    ]) {
      await drill(name)
      await wait(100)
      expect(phase(), String(name)).toBe('playing')
      await hide()
      expect(phase(), String(name)).toBe('paused')
      await wait(60_000)
      expect(phase(), String(name)).toBe('paused')
      expect(find(/^Resume/), String(name)).toBeTruthy()
      await act(async () => root.unmount())
      root = createRoot(host)
    }
  })

  it('shows another number of the same length after a pause', async () => {
    await drill(/^Numbers$/)
    const first = shown('.bench-number')
    expect(first).toMatch(/^\d$/)
    await hide()
    expect(shown('.bench-number')).toBe('…')
    await click(/^Resume/)
    expect(shown('.bench-number')).toMatch(/^\d$/)
    await wait(1600)
    expect(host.querySelector('.bench-input')).toBeTruthy()
  })
})
