import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type * as CatalogTypes from '../catalog/types'

const fetched: string[] = []
let fail = false
vi.mock('../catalog/types', async (original) => ({
  ...(await original<typeof CatalogTypes>()),
  fetchTool: (tool: { id: string }) => {
    fetched.push(tool.id)
    return fail ? Promise.reject(new Error('gone')) : Promise.resolve()
  },
}))
const { toolBehind, watchToolLinks } = await import('../lib/toolPrefetch')

const { isPartMissing } = await import('../lib/loadFailure')

const point = (type: string, selector: string, more: Record<string, unknown> = {}) => {
  const event = Object.assign(new Event(type, { bubbles: true }), { pointerType: 'mouse', button: 0, ...more })
  document.querySelector(selector)!.dispatchEvent(event)
}

let stop: () => void
beforeEach(() => {
  vi.useFakeTimers()
  fetched.length = 0
  fail = false
  history.replaceState(null, '', '/')
  document.body.innerHTML = `
    <a id="diff" href="/diff"><span>Text diff</span></a>
    <a id="hindi" href="/hi/regex">Regex</a>
    <a id="job" href="/rotate-pdf">Rotate</a>
    <a id="hex" href="/hex">Hex</a>
    <a id="cron" href="/cron">Cron</a>
    <a id="base" href="/base">Base</a>
    <a id="page" href="/privacy">Privacy</a>
    <a id="tab" href="/base" target="_blank">New tab</a>
    <a id="out" href="https://example.com/json">Elsewhere</a>`
  stop = watchToolLinks()
})
afterEach(() => {
  stop()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('fetching a tool before it is opened', () => {
  it('knows which links lead to a tool', () => {
    const behind = (selector: string) => toolBehind(document.querySelector(selector))?.id
    expect(behind('#diff span')).toBe('diff')
    expect(behind('#hindi')).toBe('regex')
    expect(behind('#job')).toBe('pages')
    for (const id of ['#page', '#tab', '#out']) expect(behind(id), id).toBeUndefined()
    history.replaceState(null, '', '/hi/diff')
    expect(behind('#diff')).toBeUndefined()
  })

  it('waits for the pointer to rest, then fetches once', () => {
    point('pointerover', '#diff span')
    vi.advanceTimersByTime(30)
    point('pointerover', 'body')
    vi.advanceTimersByTime(500)
    expect(fetched).toEqual([])
    point('pointerover', '#diff')
    vi.advanceTimersByTime(100)
    point('pointerover', '#diff')
    vi.advanceTimersByTime(100)
    expect(fetched).toEqual(['diff'])
  })

  it('follows the keyboard, a mouse button and a finger, but not a scroll', () => {
    point('focusin', '#hindi')
    vi.advanceTimersByTime(100)
    point('pointerdown', '#job')
    expect(fetched).toEqual(['regex', 'pages'])
    point('pointerdown', '#hex', { pointerType: 'touch' })
    vi.advanceTimersByTime(20)
    point('pointercancel', '#hex')
    vi.advanceTimersByTime(500)
    expect(fetched).toEqual(['regex', 'pages'])
    point('pointerdown', '#hex', { pointerType: 'touch' })
    vi.advanceTimersByTime(100)
    expect(fetched).toEqual(['regex', 'pages', 'hex'])
  })

  it('spends nothing on looking around with data saving on, and tries again after a failure', async () => {
    vi.stubGlobal('navigator', { onLine: true, connection: { saveData: true } })
    point('pointerover', '#cron')
    vi.advanceTimersByTime(100)
    expect(fetched).toEqual([])
    fail = true
    point('pointerdown', '#cron')
    await vi.advanceTimersByTimeAsync(1)
    point('pointerdown', '#cron')
    expect(fetched).toEqual(['cron', 'cron'])
  })

  it('leaves the message about a part the open page is missing', async () => {
    fail = true
    point('pointerdown', '#base')
    window.dispatchEvent(new Event('vite:preloadError'))
    await vi.advanceTimersByTimeAsync(1)
    expect(isPartMissing()).toBe(false)
    window.dispatchEvent(new Event('vite:preloadError'))
    point('pointerdown', '#base')
    await vi.advanceTimersByTimeAsync(1)
    expect(isPartMissing()).toBe(true)
  })
})
