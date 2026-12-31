import { act, createElement, type ComponentType } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { packMoves } from '../lib/games/boardLink'
import ConnectTool from '../tools/games/ConnectTool'
import DraughtsTool from '../tools/games/DraughtsTool'
import TicTool from '../tools/games/TicTool'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let host: HTMLDivElement
let root: Root

const open = async (hash: string, tool: ComponentType = ConnectTool) => {
  window.history.replaceState(null, '', `/connect${hash}`)
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  await act(async () => root.render(createElement(MemoryRouter, null, createElement(tool))))
  // A link that holds no game leaves room for a new one a moment later.
  await act(async () => new Promise((resolve) => setTimeout(resolve, 10)))
}
const close = async () => {
  await act(async () => root.unmount())
  host.remove()
}
const button = (name: string) =>
  [...host.querySelectorAll('button')].find(
    (item) => (item.getAttribute('aria-label') ?? item.textContent ?? '').trim() === name,
  )!
const press = (name: string) => act(async () => button(name).click())
const stored = (key: string) => JSON.parse(localStorage.getItem(`bitkit.game.connect.link.${key}`) ?? '{}')
const status = () => host.querySelector('.game-status')!.textContent

beforeEach(() => {
  localStorage.clear()
  vi.spyOn(window, 'scrollBy').mockImplementation(() => {})
})
afterEach(async () => {
  await close()
  vi.restoreAllMocks()
  window.history.replaceState(null, '', '/')
})

it('opens a game from a link, takes one move, and then waits for it to be sent', async () => {
  await open('#play=connect.1.Ab3dEf.1.D')
  expect(window.location.hash).toBe('')
  expect(status()).toContain('You are Yellow')
  await press('Column 1')
  expect(status()).toContain('Now send your move')
  // The board is locked until the friend answers, and the move can be taken back until it is sent.
  expect(button('Column 2').disabled).toBe(true)
  await press('Undo')
  expect(status()).toContain('You are Yellow')
})

it('counts a finished game once, however often the link is opened', async () => {
  const link = '#play=connect.1.Ab3dEf.1.DADADAD'
  await open(link)
  expect(status()).toContain('Your friend wins')
  expect(stored('stats')).toMatchObject({ played: 1, lost: 1 })
  await close()
  await open(link)
  expect(status()).toContain('Your friend wins')
  expect(stored('stats')).toMatchObject({ played: 1, lost: 1 })
  expect(stored('record').loss).toBe(1)
})

it('says so when a link is damaged, and leaves a new game on the board', async () => {
  await open('#play=connect.1.Ab3dEf.1.DDDDDDD')
  expect(host.querySelector('[role=alert]')?.textContent).toContain('damaged')
  expect(status()).toContain('You are Red')
})

it('still takes back a move that was not sent, after the page was closed', async () => {
  await open('#play=connect.1.Ab3dEf.1.D')
  const before = host.querySelectorAll('.c4-disc').length
  await press('Column 1')
  await close()
  await open('')
  expect(status()).toContain('Now send your move')
  await press('Undo')
  expect(status()).toContain('You are Yellow')
  expect(host.querySelectorAll('.c4-disc')).toHaveLength(before)
})

it('takes back a move in Tic-tac-toe until it is sent', async () => {
  await open('#play=tictactoe.1.Ab3dEf.1.E', TicTool)
  await press('Row 1, column 1: empty')
  expect(status()).toContain('Now send your move')
  await press('Undo')
  expect(button('Row 1, column 1: empty').disabled).toBe(false)
  expect(button('Row 2, column 2: X')).toBeTruthy()
  expect(button('Undo').disabled).toBe(true)
})

it('turns the Checkers board round for the friend who plays White', async () => {
  const squares = () => [...host.querySelectorAll<HTMLElement>('.dr-sq')].map((item) => Number(item.dataset.i))
  // C3 to B4, so White is next.
  await open('#play=draughts.1.Ab3dEf.1.' + packMoves([(42 << 6) | 33], 4096), DraughtsTool)
  expect(status()).toContain('You are White')
  expect(squares()[0]).toBe(63)
  await close()
  await open('', DraughtsTool)
  await press('Easy')
  expect(squares()[0]).toBe(0)
})
