import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { usePageFocus } from '../lib/usePageFocus'

let host: HTMLDivElement
let root: Root
let go: (to: string) => void

const terms = () =>
  createElement(
    'article',
    null,
    createElement('h1', null, 'Terms'),
    createElement('h2', { id: 'money' }, 'Money'),
    createElement('button', { id: 'press' }, 'Press'),
  )

function Shell() {
  usePageFocus()
  go = useNavigate()
  return createElement(
    'main',
    { id: 'main' },
    createElement(
      Routes,
      null,
      createElement(Route, { path: '/finance', element: createElement('h1', { key: 'a' }, 'Finance') }),
      createElement(Route, { path: '/terms', element: createElement(terms, { key: 'b' }) }),
    ),
  )
}

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  await act(async () =>
    root.render(createElement(MemoryRouter, { initialEntries: ['/finance'] }, createElement(Shell))),
  )
})

afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  vi.unstubAllGlobals()
})

describe('a link to one part of another page', () => {
  it('puts the keyboard on that part', async () => {
    await act(async () => go('/terms#money'))
    expect(document.activeElement?.textContent).toBe('Money')
  })

  it('puts it on the title when the part does not exist', async () => {
    await act(async () => go('/terms#no-such-part'))
    expect(document.activeElement?.textContent).toBe('Terms')
  })

  it('leaves a button reachable with Tab', async () => {
    await act(async () => go('/terms#press'))
    expect(document.activeElement?.id).toBe('press')
    expect(document.activeElement?.hasAttribute('tabindex')).toBe(false)
  })
})
