import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { plainError } from '../lib/plainError'
import { useWarmEngine } from '../lib/useWarmEngine'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

afterEach(() => vi.restoreAllMocks())

describe('an engine that did not arrive', () => {
  it.each([
    'Failed to fetch dynamically imported module: https://bitkit.example/assets/pdfjsRuntime-1.js',
    'error loading dynamically imported module: https://bitkit.example/assets/pdfjsRuntime-1.js',
    'Importing a module script failed.',
  ])('is explained in both languages: %s', (message) => {
    expect(plainError(message, 'en')).toMatch(/did not load.*reload the page/)
    expect(plainError(message, 'hi')).toMatch(/लोड नहीं हुआ/)
  })

  it('leaves other messages alone', () => {
    expect(plainError('Page 9 is not in this PDF.', 'en')).toBe('Page 9 is not in this PDF.')
  })
})

describe('useWarmEngine', () => {
  it('waits for a connection, then starts once', async () => {
    let online = false
    vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online)
    const load = vi.fn(() => Promise.resolve())
    const Page = () => {
      useWarmEngine(load)
      return createElement('div', { className: 'dropzone' })
    }
    const box = document.body.appendChild(document.createElement('div'))
    const root = createRoot(box)
    await act(async () => root.render(createElement(Page)))
    const point = () => box.querySelector('.dropzone')!.dispatchEvent(new Event('pointerover', { bubbles: true }))
    // A browser remembers a failed import, so trying while offline would break the tool until a reload.
    point()
    expect(load).not.toHaveBeenCalled()
    online = true
    point()
    point()
    expect(load).toHaveBeenCalledTimes(1)
    await act(async () => root.unmount())
    box.remove()
  })
})
