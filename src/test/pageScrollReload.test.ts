import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { usePageScroll } from '../lib/usePageScroll'

function Shell() {
  usePageScroll()
  return createElement('h1', null, 'Page')
}

describe('the spot on a page after a reload', () => {
  let root: Root
  let host: HTMLElement
  let y = 0

  const open = async (arrival: string) => {
    vi.spyOn(performance, 'getEntriesByType').mockReturnValue([{ type: arrival } as unknown as PerformanceEntry])
    host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => root.render(createElement(BrowserRouter, null, createElement(Shell))))
    await act(() => new Promise<void>((done) => setTimeout(done, 40)))
  }
  const close = async () => {
    // Holding the spot goes on for a moment; a visitor's own scroll ends it.
    window.dispatchEvent(new Event('wheel'))
    window.dispatchEvent(new Event('pagehide'))
    await act(async () => root.unmount())
    host.remove()
    y = 0
  }
  const scrollBy = (next: number) => {
    y = next
    window.dispatchEvent(new Event('scroll'))
  }

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    vi.spyOn(window, 'scrollY', 'get').mockImplementation(() => y)
    vi.spyOn(window, 'scrollTo').mockImplementation(((_x: number, top: number) => {
      y = top
    }) as typeof window.scrollTo)
    window.history.replaceState(null, '', '/')
    sessionStorage.clear()
    y = 0
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('is kept through a reload and Back from another site', async () => {
    await open('navigate')
    scrollBy(3000)
    await close()
    await open('reload')
    expect(y).toBe(3000)
    await close()
    await open('back_forward')
    expect(y).toBe(3000)
    await close()
  })

  it('is not used when the same address is opened afresh', async () => {
    await open('navigate')
    scrollBy(3000)
    await close()
    await open('navigate')
    expect(y).toBe(0)
    await close()
  })

  it('does not trip over a damaged value', async () => {
    sessionStorage.setItem('bitkit-scroll', '{"a":')
    await open('reload')
    expect(y).toBe(0)
    await close()
  })
})
