import { act, createElement, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter, useNavigate } from 'react-router-dom'
import { expect, it } from 'vitest'
import { packShare, useShareArrival, useShareLink, within } from '../lib/shareLink'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let go: (to: string) => unknown
let shown: { text: string; size: number; state?: string }

function Tool() {
  const [text, setText] = useState('mine')
  const [size, setSize] = useState(10)
  useShareLink({ text: [text, setText], size: [size, setSize, within(5, 48)] })
  go = useNavigate()
  shown = { text, size, state: useShareArrival()?.state }
  return null
}

const settle = () => act(() => new Promise((done) => setTimeout(done, 60)))

it('says a second link was cut short, even after a good one was opened on the same page', async () => {
  const root = createRoot(document.createElement('div'))
  const good = await packShare({ text: 'the same words again '.repeat(20), size: 9000 })
  act(() => root.render(createElement(MemoryRouter, { initialEntries: [`/json#share=${good}`] }, createElement(Tool))))
  await settle()
  expect(shown).toEqual({ text: 'the same words again '.repeat(20), size: 10, state: 'opened' })

  act(() => void go(`/json#share=${good.slice(0, -6)}`))
  await settle()
  expect(shown.state).toBe('broken')
  act(() => root.unmount())
})
