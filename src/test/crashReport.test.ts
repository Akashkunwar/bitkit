import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ToolBoundary } from '../app/ToolBoundary'

let host: HTMLDivElement
let root: Root
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host, { onCaughtError: () => undefined })
})
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('says that GitHub gets the error when the page opens, and lets the report be copied instead', async () => {
  const writeText = vi.fn(async () => undefined)
  vi.stubGlobal('navigator', { ...navigator, userAgent: 'TestBrowser', clipboard: { writeText } })
  const Broken = () => {
    throw new Error('Bad token near "secret"')
  }
  await act(async () =>
    root.render(createElement(ToolBoundary, { resetKey: 'a', toolTitle: 'JSON' } as never, createElement(Broken))),
  )
  const link = host.querySelector<HTMLAnchorElement>('a[href*="github.com"]')!
  expect(decodeURIComponent(link.href).replaceAll('+', ' ')).toContain('Bad token near')
  const text = host.textContent!
  expect(text).toMatch(/GitHub gets the error text and your browser version as soon as the page opens/)
  expect(text).not.toMatch(/Nothing is sent/)

  const copy = [...host.querySelectorAll('button')].find((button) => button.textContent === 'Copy the report')!
  await act(async () => copy.click())
  expect(writeText).toHaveBeenCalledWith(expect.stringMatching(/JSON crashed: Bad token[\s\S]*TestBrowser/))
})
