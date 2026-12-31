import { readFileSync } from 'node:fs'
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { I18nProvider } from '../app/I18nProvider'
import { Sidebar } from '../app/Sidebar'
import { setSingleKeysOn } from '../lib/singleKeys'
import { findTools } from '../registry'

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  localStorage.clear()
})
afterEach(() => {
  setSingleKeysOn(true)
  vi.unstubAllGlobals()
})

describe('the button that hides the sidebar', () => {
  it('names its key only while that key works', async () => {
    const box = document.createElement('div')
    const root = createRoot(box)
    const sidebar = createElement(Sidebar, { open: false, activeTool: undefined, onHide: () => undefined })
    await act(async () =>
      root.render(createElement(MemoryRouter, null, createElement(I18nProvider, null as never, sidebar))),
    )
    const title = () => box.querySelector<HTMLElement>('.sidebar-toggle-desktop')?.title
    expect(title()).toMatch(/\(\[\)$/)
    await act(async () => setSingleKeysOn(false))
    expect(title()).not.toContain('[')
    await act(async () => root.unmount())
  })
})

describe('high contrast', () => {
  it('leaves game boards in their own colours, which tell the pieces apart', () => {
    const css = readFileSync('src/styles/forced-colors.css', 'utf8')
    expect(css).toMatch(/\.game-stage,[^{}]*\{\s*forced-color-adjust: none;/)
    expect(css).toMatch(/:not\(\.game-stage \*\)/)
  })
})

describe('search', () => {
  it('finds the colour tools under a common slip of the spelling', () => {
    expect(findTools('colur picker').tools[0]?.id).toBe('picker')
  })
})
