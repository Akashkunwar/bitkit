import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { GameShell, useStageStart, type Phase } from '../tools/games/engine'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let host: HTMLDivElement
let root: Root
const shown: number[] = []
let begin = () => {}

/** A small game with four stages, as the real ones use the shell. */
function Climber({ phase, stage, score }: { phase: Phase; stage: number; score: number }) {
  const stages = useStageStart('climb', phase, stage, 4, (at) => shown.push(at))
  begin = stages.begin
  return createElement(GameShell, {
    id: 'climb',
    title: 'Climb',
    lede: '',
    phase,
    score,
    practice: stages.practice,
    toolbar: stages.picker,
    onRestart: () => {},
    children: createElement('div'),
  })
}

const show = (phase: Phase, stage = 0, score = 0) =>
  act(async () => root.render(createElement(MemoryRouter, null, createElement(Climber, { phase, stage, score }))))
const stored = (key: string): unknown => JSON.parse(localStorage.getItem(`bitkit.game.${key}`) ?? 'null')
const button = (name: RegExp) =>
  [...document.querySelectorAll<HTMLElement>('button, [role="radio"]')].find((el) =>
    name.test((el.getAttribute('aria-label') ?? el.textContent ?? '').trim()),
  )
const click = (name: RegExp) =>
  act(async () => {
    const target = button(name)
    if (!target) throw new Error(`No button ${name}`)
    target.click()
  })

beforeEach(() => {
  localStorage.clear()
  shown.length = 0
  vi.spyOn(window, 'scrollBy').mockImplementation(() => {})
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  vi.restoreAllMocks()
})

it('offers later stages only once they were reached, and remembers the furthest', async () => {
  await show('ready')
  expect(host.querySelector('.stage-start')).toBeNull()
  await show('playing', 0)
  await show('playing', 2, 500)
  await show('playing', 1, 600)
  expect(stored('climb.farthest')).toBe(2)
  await show('over', 1, 600)
  expect([...host.querySelectorAll('.stage-start [role="radio"]')].map((el) => el.textContent)).toEqual(['1', '2', '3'])
  expect(stored('climb.best')).toBe(600)
})

it('starts on the picked stage without touching the best score', async () => {
  localStorage.setItem('bitkit.game.climb.farthest', '3')
  localStorage.setItem('bitkit.game.climb.best', '100')
  await show('ready')
  await click(/^3$/)
  expect(shown).toEqual([2])
  await act(async () => begin())
  await show('playing', 2, 5000)
  await show('over', 2, 5000)
  expect(stored('climb.best')).toBe(100)
  expect(host.querySelector('.game-overlay')?.textContent).toContain('Started on stage 3')
  expect(host.querySelector('.game-newbest')).toBeNull()
  const stats = stored('climb.stats') as { played: number; runs: { score: number | null }[] }
  expect(stats.played).toBe(1)
  expect(stats.runs.map((run) => run.score)).toEqual([null])
})

it('ignores a damaged furthest stage', async () => {
  localStorage.setItem('bitkit.game.climb.farthest', '"x"')
  await show('ready')
  expect(host.querySelector('.stage-start')).toBeNull()
})

it('clears the best and past scores, keeps the games played, and brings it all back', async () => {
  for (const score of [40, 90, 60]) {
    await show('playing', 0, 0)
    await show('over', 0, score)
  }
  expect(stored('climb.best')).toBe(90)
  await click(/^Clear best$/)
  expect(stored('climb.best')).toBeNull()
  expect(stored('climb.stats')).toMatchObject({ played: 3, runs: [] })
  await click(/^Undo$/)
  expect(stored('climb.best')).toBe(90)
  const back = stored('climb.stats') as { runs: { score: number }[] }
  expect(back.runs.map((run) => run.score)).toEqual([40, 90, 60])
})

it('draws the run that just ended as the last point of the trend', async () => {
  for (const score of [40, 90]) {
    await show('playing', 0, 0)
    await show('over', 0, score)
  }
  expect(host.querySelector('.game-trend')?.getAttribute('aria-label')).toContain('latest 90')
  await show('playing', 0, 0)
  // Below the best, so nothing else on the screen changes.
  await show('over', 0, 25)
  expect(host.querySelector('.game-trend')?.getAttribute('aria-label')).toContain('latest 25')
})

it('ignores taps still landing from play when the result appears', async () => {
  localStorage.setItem('bitkit.game.climb.best', '100')
  const now = vi.spyOn(performance, 'now').mockReturnValue(5000)
  await show('playing', 0, 0)
  await show('over', 0, 10)
  const tap = () =>
    act(async () => {
      button(/^Clear best$/)!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }))
    })
  now.mockReturnValue(5200)
  await tap()
  expect(stored('climb.best')).toBe(100)
  now.mockReturnValue(5700)
  await tap()
  expect(stored('climb.best')).toBeNull()
})
