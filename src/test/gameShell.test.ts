import { act, createElement, useState, type ComponentType } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { dealBlackjack, freshBlackjack } from '../lib/games/blackjack'
import { dayNumber } from '../lib/games/daily'
import { packSaved } from '../lib/games/saved'
import BlackjackTool from '../tools/games/BlackjackTool'
import { GameShell, type Phase } from '../tools/games/engine'
import GameStatsTool from '../tools/games/GameStatsTool'
import MazeTool from '../tools/games/MazeTool'
import ShipsTool from '../tools/games/ShipsTool'
import SlideTool from '../tools/games/SlideTool'
import SudokuTool from '../tools/games/SudokuTool'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let host: HTMLDivElement
let root: Root

const open = async (Tool: ComponentType, path: string) => {
  await act(async () => {
    root.render(createElement(MemoryRouter, { initialEntries: [path] }, createElement(Tool)))
  })
}
const leave = async () => {
  await act(async () => root.unmount())
  root = createRoot(host)
}
const press = async (key: string) => {
  await act(async () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
    window.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true }))
  })
}
const button = (name: RegExp, within: ParentNode = document) =>
  [...within.querySelectorAll('button')].find((el) =>
    name.test((el.getAttribute('aria-label') ?? el.textContent ?? '').trim()),
  )
const click = async (name: RegExp, within?: ParentNode) => {
  const target = button(name, within)
  if (!target) throw new Error(`No button ${name}`)
  await act(async () => target.click())
}
/** New game, and yes to the question whether the one under way may go. */
const startAgain = async () => {
  await click(/New game|Restart/)
  const question = document.querySelector('[role="dialog"]')
  if (!question) throw new Error('Nothing was asked')
  await click(/^New game$/, question)
}
const stored = (key: string): unknown => JSON.parse(localStorage.getItem(`bitkit.game.${key}`) ?? 'null')
const keep = (key: string, value: unknown) => localStorage.setItem(`bitkit.game.${key}`, JSON.stringify(value))
const hud = (label: string) =>
  [...host.querySelectorAll('.game-hud *')].find((el) => el.children.length === 0 && el.textContent === label)
    ?.parentElement?.textContent
const card = () => host.querySelector('.game-overlay.is-resume')

const slideRun = {
  tiles: [
    { id: 1, value: 64, row: 0, col: 0 },
    { id: 2, value: 2, row: 3, col: 2 },
  ],
  score: 380,
  seed: 5,
  nextId: 3,
  moves: 41,
  over: false,
  won: false,
  onward: false,
}

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('bitkit-language', 'en')
  // jsdom has no canvas, media queries or resize observer; the games only need them to exist.
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  vi.spyOn(window, 'scrollBy').mockImplementation(() => {})
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  document.querySelectorAll('.sheet-backdrop').forEach((el) => el.remove())
  vi.restoreAllMocks()
})

describe('best score of a run that is given up', () => {
  it('is kept when 2048 is started again half way', async () => {
    keep('slide.saved', packSaved({ run: slideRun, prev: null }, Date.now()))
    await open(SlideTool, '/2048')
    await click(/^Resume/)
    expect(stored('slide.best')).toBeNull()
    await startAgain()
    expect(stored('slide.best')).toBe(380)
    expect(stored('slide.stats')).toMatchObject({ played: 1, lost: 1 })
  })

  function Arcade({ score }: { score: number }) {
    const [phase, setPhase] = useState<Phase>('ready')
    return createElement(GameShell, {
      id: 'snake',
      title: 'Snake',
      lede: '',
      phase,
      score,
      hud: [],
      onStart: () => setPhase('playing'),
      onRestart: () => setPhase('playing'),
      children: createElement('div'),
    })
  }

  it('is kept when an arcade run is restarted, and when the page is left', async () => {
    await open(() => createElement(Arcade, { score: 24 }), '/snake')
    await click(/^Play$|^Start/)
    expect(stored('snake.best')).toBeNull()
    await startAgain()
    expect(stored('snake.best')).toBe(24)
    await leave()

    await open(() => createElement(Arcade, { score: 31 }), '/snake')
    await click(/^Play$|^Start/)
    await leave()
    expect(stored('snake.best')).toBe(31)
  })

  it('is kept when a settings change ends the run, under the level it was played on', async () => {
    let change = () => {}
    let tick = (_: number) => {}
    // Like Short Fuse (solo to pass and play) and Quick Clues (clues to a rival).
    function Modes() {
      const [phase, setPhase] = useState<Phase>('ready')
      const [rival, setRival] = useState(false)
      const [score, setScore] = useState(0)
      tick = setScore
      change = () => {
        setRival(true)
        setScore(0)
        setPhase('ready')
      }
      return createElement(GameShell, {
        id: rival ? 'show.rival' : 'show',
        title: 'Quick Clues',
        lede: '',
        phase,
        score: rival ? undefined : score,
        bestMode: rival ? 'none' : 'high',
        onStart: () => setPhase('playing'),
        onRestart: () => setPhase('playing'),
        children: createElement('div'),
      })
    }
    vi.useFakeTimers()
    try {
      await open(Modes, '/show')
      await click(/^Play$/)
      await act(async () => tick(700))
      await act(async () => vi.advanceTimersByTime(12_000))
      await act(async () => change())
    } finally {
      vi.useRealTimers()
    }
    expect(stored('show.best')).toBe(700)
    expect(stored('show.stats')).toMatchObject({ played: 1, seconds: 12, runs: [{ score: 700, seconds: 12 }] })
    expect(stored('show.rival.best')).toBeNull()
    expect(stored('show.rival.stats')).toBeNull()
  })

  it('still counts as a new best at the end when the app was put away half way', async () => {
    let end = () => {}
    function Run() {
      const [phase, setPhase] = useState<Phase>('ready')
      end = () => setPhase('over')
      return createElement(GameShell, {
        id: 'snake',
        title: 'Snake',
        lede: '',
        phase,
        score: 40,
        onStart: () => setPhase('playing'),
        onRestart: () => setPhase('playing'),
        children: createElement('div'),
      })
    }
    await open(Run, '/snake')
    await click(/^Play$/)
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    await act(async () => void document.dispatchEvent(new Event('visibilitychange')))
    hidden.mockReturnValue(false)
    expect(stored('snake.best')).toBe(40)
    await act(async () => end())
    expect(host.textContent).toMatch(/New best/)
    await click(/^Play again$/)
    await act(async () => end())
    expect(host.textContent).not.toMatch(/New best/)
  })

  it('never lowers a better one', async () => {
    keep('snake.best', 90)
    await open(() => createElement(Arcade, { score: 24 }), '/snake')
    await click(/^Play$|^Start/)
    await click(/New game|Restart/)
    expect(stored('snake.best')).toBe(90)
  })
})

describe('unfinished games', () => {
  it('are kept on each move and offered on the next visit', async () => {
    await open(SlideTool, '/2048')
    expect(stored('slide.saved')).toBeNull()
    for (const key of ['ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown']) await press(key)
    const saved = stored('slide.saved') as { state: { run: { moves: number; score: number } } }
    expect(saved.state.run.moves).toBeGreaterThan(0)
    await leave()

    await open(SlideTool, '/2048')
    expect(card()?.textContent).toMatch(/Carry on\?/)
    // Keys do nothing to the board behind the card.
    await press('ArrowLeft')
    expect(stored('slide.saved')).toEqual({ ...saved, at: expect.any(Number) })
    await click(/^Resume/)
    expect(card()).toBeNull()
    expect(hud('Score')).toContain(String(saved.state.run.score))
  })

  it('are dropped by New game', async () => {
    keep('slide.saved', packSaved({ run: slideRun, prev: null }, Date.now()))
    await open(SlideTool, '/2048')
    expect(card()?.textContent).toMatch(/Score 380/)
    await click(/^New game/, card() ?? undefined)
    expect(card()).toBeNull()
    expect(stored('slide.saved')).toBeNull()
    expect(stored('slide.stats')).toMatchObject({ played: 1, lost: 1 })
  })

  it('are ignored when the saved copy is damaged', async () => {
    for (const bad of [
      '{"v":1',
      '[]',
      '"x"',
      JSON.stringify(packSaved({ run: { ...slideRun, tiles: [] }, prev: null }, 1)),
    ]) {
      localStorage.setItem('bitkit.game.slide.saved', bad)
      await open(SlideTool, '/2048')
      expect(card()).toBeNull()
      expect(hud('Score')).toContain('0')
      await leave()
    }
  })

  it('hold the Cash out button at the Blackjack table until answered', async () => {
    keep('blackjack.bank', 1500)
    await open(BlackjackTool, '/blackjack')
    expect(button(/^Cash out/)?.disabled).toBe(false)
    await leave()
    let seed = 1
    let game = dealBlackjack(freshBlackjack(seed, 1500), 25)
    while (game.phase !== 'player') game = dealBlackjack(freshBlackjack((seed += 1), 1500), 25)
    keep('blackjack.saved', packSaved(game, Date.now()))
    await open(BlackjackTool, '/blackjack')
    expect(card()).not.toBeNull()
    expect(button(/^Cash out/)?.disabled).toBe(true)
  })

  it('bring back your own fleet in Sea Battle', async () => {
    await open(ShipsTool, '/ships')
    await click(/^Start battle/)
    const own = () => [...host.querySelectorAll('.sh-grid')].map((grid) => grid.getAttribute('aria-label'))
    const fleet = () =>
      [...(host.querySelector('.sh-grid[aria-label^="Your"]')?.querySelectorAll('button') ?? [])].map((el) =>
        el.getAttribute('aria-label'),
      )
    expect(own().length).toBe(2)
    const before = fleet()
    expect(before.filter((label) => !/water/.test(label ?? ''))).toHaveLength(17)
    await leave()
    await open(ShipsTool, '/ships')
    await click(/^Resume/)
    expect(fleet()).toEqual(before)
  })
})

describe('daily challenge', () => {
  const today = dayNumber(new Date())

  it('opens from the calendar, and gives the same board every time', async () => {
    const board = () => [...host.querySelectorAll('.sd-cell')].map((el) => el.getAttribute('aria-label')).join()
    await open(SudokuTool, '/sudoku')
    const free = board()
    await click(/^Daily/)
    await click(/^Play today/)
    const daily = board()
    expect(daily).not.toBe(free)
    await leave()
    await open(SudokuTool, '/sudoku?mode=daily')
    expect(board()).toBe(daily)
  })

  it('shows finished days and the streak', async () => {
    keep('maze.daily.log', { [today]: 41, [today - 1]: 65 })
    await open(MazeTool, '/maze')
    await click(/^Daily/)
    const dialog = document.querySelector('[role="dialog"]')
    expect(dialog?.textContent).toMatch(/2 days in a row/)
    expect(dialog?.querySelector('[aria-current="date"]')?.getAttribute('aria-label')).toMatch(/finished in 0:41/)
  })
})

describe('statistics page', () => {
  it('says so when nothing has been played', async () => {
    await open(GameStatsTool, '/game-stats')
    expect(host.textContent).toMatch(/Nothing here yet/)
  })

  it('lists games and clears one after asking', async () => {
    keep('snake.stats', { played: 12, seconds: 640, last: Date.now() })
    keep('snake.best', 57)
    keep('sudoku.easy.stats', { won: 3, lost: 1, streak: 2, bestStreak: 2, last: Date.now() - 1 })
    keep('sudoku.easy.saved', { v: 1 })
    await open(GameStatsTool, '/game-stats')
    expect([...host.querySelectorAll('.gst-card h3')].map((el) => el.textContent)).toEqual(['Snake', 'Sudoku'])
    expect(host.textContent).toMatch(/75%/)
    await click(/Clear the numbers for Sudoku/)
    expect(stored('sudoku.easy.stats')).not.toBeNull()
    await click(/^\s*Clear$/, document.querySelector('.gst-ask') ?? undefined)
    expect(stored('sudoku.easy.stats')).toBeNull()
    expect(stored('sudoku.easy.saved')).not.toBeNull()
    expect([...host.querySelectorAll('.gst-card h3')].map((el) => el.textContent)).toEqual(['Snake'])
  })

  it('survives damaged numbers', async () => {
    localStorage.setItem('bitkit.game.snake.stats', '{"played":')
    keep('sudoku.easy.stats', 'x')
    keep('maze.best', [4])
    keep('snake.best', '57')
    await open(GameStatsTool, '/game-stats')
    expect(host.textContent).toMatch(/Nothing here yet/)
  })
})
