import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { GameShell, type Phase } from '../tools/games/engine'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let host: HTMLDivElement
let root: Root

const show = (id: string, phase: Phase) =>
  act(async () =>
    root.render(
      createElement(
        MemoryRouter,
        null,
        createElement(GameShell, {
          id,
          title: 'Five Letters',
          lede: '',
          phase,
          kind: 'solve',
          score: 3,
          bestMode: 'low',
          result: 'banner',
          hud: [],
          onRestart: () => {},
          children: createElement('div'),
        }),
      ),
    ),
  )
const played = (id: string) =>
  (JSON.parse(localStorage.getItem(`bitkit.game.${id}.stats`) ?? 'null') as { played: number } | null)?.played ?? 0

beforeEach(() => {
  localStorage.clear()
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

it('files a finished game once, however often the player looks at another mode and back', async () => {
  await show('guess.daily', 'playing')
  await show('guess.daily', 'won')
  expect(played('guess.daily')).toBe(1)
  await show('guess.free', 'ready')
  await show('guess.daily', 'won')
  await show('guess.free', 'playing')
  await show('guess.daily', 'won')
  expect(played('guess.daily')).toBe(1)
  expect(played('guess.free')).toBe(0)
})
