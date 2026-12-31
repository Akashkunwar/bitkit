import { act, createElement as h } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { I18nProvider } from '../app/I18nProvider'
import { Peek, PeekArea, PeekBar } from '../components/Peek'

let root: Root
let host: HTMLElement

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  vi.unstubAllGlobals()
})

it('goes to the result wherever the bar is pressed, the answer in it too', async () => {
  const seen = vi.fn()
  await act(async () =>
    root.render(
      h(
        I18nProvider,
        null,
        h(PeekArea, null, h(PeekBar), h('section', { 'data-result': true }, h(Peek, { label: 'EMI' }, '₹8,678'))),
      ),
    ),
  )
  host.querySelector<HTMLElement>('[data-result]')!.scrollIntoView = seen
  const bar = host.querySelector<HTMLElement>('.peek-bar')!
  bar.click()
  expect(seen).toHaveBeenCalledTimes(1)
  const answer = bar.querySelector<HTMLElement>('strong')!
  expect(answer.textContent).toBe('₹8,678')
  answer.click()
  expect(seen).toHaveBeenCalledTimes(2)
})
