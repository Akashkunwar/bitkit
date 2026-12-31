import { readFileSync } from 'node:fs'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { I18nProvider } from '../app/I18nProvider'
import { Sidebar } from '../app/Sidebar'
import { LANGUAGE_KEY, LANGUAGES } from '../lib/i18n'
import { searchTools } from '../registry'
import { LanguagePanel } from '../tools/settings/LanguagePanel'

/** The top bar hides its language menu on phones, so these two must carry one. */
const PLACES = {
  'the phone menu': () => createElement(Sidebar, { open: true, onHide: () => undefined }),
  'Data & settings': () => createElement(LanguagePanel),
}

describe('changing language', () => {
  let root: Root
  let host: HTMLElement

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    localStorage.clear()
    host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    host.remove()
    vi.unstubAllGlobals()
  })

  for (const [place, view] of Object.entries(PLACES)) {
    for (const [from, to] of [
      ['en', 'hi'],
      ['hi', 'en'],
    ]) {
      it(`${place} switches ${from} to ${to}`, async () => {
        localStorage.setItem(LANGUAGE_KEY, from)
        await act(async () => root.render(createElement(MemoryRouter, null, createElement(I18nProvider, null, view()))))
        const select = host.querySelector('select')!
        expect(select.value).toBe(from)
        expect([...select.options].map((option) => option.text)).toEqual(LANGUAGES.map((entry) => entry.label))
        // Readable whichever language you are stuck in.
        expect(select.closest('label')!.textContent).toContain('Language')

        await act(async () => {
          select.value = to
          select.dispatchEvent(new Event('change', { bubbles: true }))
        })
        expect(document.documentElement.lang).toBe(to)
        expect(localStorage.getItem(LANGUAGE_KEY)).toBe(to)
      })
    }
  }

  it('shows the menu copy wherever the top bar one is hidden', () => {
    const css = readFileSync('src/styles/layout.css', 'utf8')
    const phone = css.slice(css.indexOf('@media (max-width: 560px)'))
    const block = phone.slice(0, phone.indexOf('\n}'))
    expect(block).toMatch(/\.topbar \.lang-select[^{]*\{\s*display: none/)
    expect(block).toMatch(/\.rail-lang \{\s*display: flex/)
  })

  it('finds the setting by searching for it', () => {
    for (const query of ['language', 'hindi', 'bhasha']) {
      expect(searchTools(query).some((tool) => tool.id === 'settings')).toBe(true)
    }
  })
})
