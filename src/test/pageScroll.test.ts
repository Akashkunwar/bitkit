import { act, createElement, StrictMode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import {
  BrowserRouter,
  Link,
  Route,
  Routes,
  useNavigate,
  useSearchParams,
  type NavigateFunction,
} from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { scrollMove, usePageScroll } from '../lib/usePageScroll'

const at = (path: string, key = 'k1') => {
  const url = new URL(path, 'http://x')
  return { pathname: url.pathname, search: url.search, hash: url.hash, key }
}

describe('scrollMove', () => {
  it('starts a new page at the top', () => {
    expect(scrollMove(at('/'), at('/json', 'k2'), 'PUSH')).toBe('top')
    expect(scrollMove(at('/share'), at('/compress', 'k2'), 'REPLACE')).toBe('top')
    expect(scrollMove(at('/finance'), at('/finance?mode=sip', 'k2'), 'PUSH')).toBe('top')
  })

  it('leaves the page alone when a tool rewrites its own address', () => {
    expect(scrollMove(at('/finance'), at('/finance?mode=sip', 'k2'), 'REPLACE')).toBe('keep')
    expect(scrollMove(at('/'), at('/?category=Games', 'k2'), 'REPLACE')).toBe('keep')
    expect(scrollMove(at('/'), at('/', 'k2'), 'REPLACE')).toBe('keep')
  })

  it('goes back up when a link to the current page is chosen', () => {
    expect(scrollMove(at('/'), at('/', 'k2'), 'REPLACE', true)).toBe('top')
  })

  it('returns to the old place on Back, and trusts the browser for # links', () => {
    expect(scrollMove(at('/json'), at('/', 'k2'), 'POP')).toBe('restore')
    expect(scrollMove(at('/json'), at('/json#main', 'default'), 'POP')).toBe('keep')
  })

  it('follows a # in an address from elsewhere', () => {
    expect(scrollMove(null, at('/privacy#storage'), 'POP')).toBe('anchor')
    expect(scrollMove(at('/'), at('/privacy#storage', 'k2'), 'PUSH')).toBe('anchor')
    expect(scrollMove(null, at('/privacy'), 'POP')).toBe('keep')
  })
})

describe('usePageScroll', () => {
  let root: Root
  let host: HTMLElement
  let go: NavigateFunction
  let setMode: (mode: string) => void

  /** jsdom has no layout, so the window's position is kept here. */
  let y = 0
  const scrollTo = (next: number) => {
    y = next
    window.dispatchEvent(new Event('scroll'))
  }

  function Shell() {
    usePageScroll()
    go = useNavigate()
    const [, setParams] = useSearchParams()
    setMode = (mode) => setParams({ mode }, { replace: true })
    return createElement(
      'div',
      null,
      createElement(Link, { to: '/', id: 'home' }, 'Home'),
      createElement(Link, { to: '/json', id: 'json' }, 'JSON'),
      createElement(Routes, null, createElement(Route, { path: '*', element: createElement('h1', null, 'Page') })),
    )
  }

  const wait = (ms: number) => act(() => new Promise<void>((done) => setTimeout(done, ms)))
  const click = (id: string) => act(async () => host.querySelector<HTMLElement>(`#${id}`)!.click())

  beforeEach(async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    vi.spyOn(window, 'scrollY', 'get').mockImplementation(() => y)
    vi.spyOn(window, 'scrollTo').mockImplementation(((_x: number, top: number) =>
      scrollTo(top)) as typeof window.scrollTo)
    window.history.replaceState(null, '', '/')
    y = 0
    host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () =>
      root.render(createElement(StrictMode, null, createElement(BrowserRouter, null, createElement(Shell)))),
    )
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    host.remove()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('opens a tool at the top however far down Home was', async () => {
    scrollTo(20_000)
    await click('json')
    expect(window.location.pathname).toBe('/json')
    expect(y).toBe(0)
  })

  it('returns to the same spot on Back, and to the tool on Forward', async () => {
    scrollTo(8935)
    await click('json')
    scrollTo(300)
    await act(async () => go(-1))
    await wait(60)
    expect(window.location.pathname).toBe('/')
    expect(y).toBe(8935)
    await wait(500)
    await act(async () => go(1))
    await wait(60)
    expect(y).toBe(300)
  })

  it('holds the spot while late sections push the page, until the visitor scrolls', async () => {
    scrollTo(5000)
    await click('json')
    await act(async () => go(-1))
    await wait(40)
    scrollTo(4200)
    await wait(60)
    expect(y).toBe(5000)
    window.dispatchEvent(new Event('wheel'))
    scrollTo(5400)
    await wait(60)
    expect(y).toBe(5400)
  })

  it('puts the followed link back where it was when a section has appeared above it', async () => {
    const main = document.body.appendChild(document.createElement('main'))
    main.id = 'main'
    // The heading links to the same page, and is not the link that was followed.
    main.innerHTML = '<section id="cat-games"><a href="/sudoku">Games</a><a href="/sudoku">Sudoku</a></section>'
    const link = main.querySelectorAll('a')[1]
    let top = 9000
    vi.spyOn(link, 'getBoundingClientRect').mockImplementation(() => ({ top: top - y }) as DOMRect)
    link.addEventListener('click', (event) => event.preventDefault())

    scrollTo(8700)
    await act(async () => link.click())
    await act(async () => go('/sudoku'))
    expect(y).toBe(0)
    // "Recent tools" is 120px of new page above the link.
    top = 9120
    await act(async () => go(-1))
    await wait(60)
    expect(y).toBe(8820)
    // It holds the spot for a moment, which must not reach into the next test.
    await wait(500)
    main.remove()
  })

  it('does not move when a tool puts its mode in the address', async () => {
    await click('json')
    scrollTo(640)
    await act(async () => setMode('tree'))
    expect(window.location.search).toBe('?mode=tree')
    expect(y).toBe(640)
  })

  it('goes to the top when Home is chosen on Home', async () => {
    scrollTo(3000)
    await click('home')
    expect(y).toBe(0)
  })
})
