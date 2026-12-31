import { act, createElement, useState, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CopyImageButton } from '../components/CopyImageButton'
import { MiniWindow } from '../components/MiniWindow'
import { openMiniWindow, steadyInterval } from '../lib/miniWindow'
import { copyText } from '../lib/useCopied'

let host: HTMLDivElement
let root: Root

const show = (element: ReactElement) => act(async () => root.render(element))
const button = (name: RegExp) =>
  [...document.querySelectorAll('button')].find((el) => name.test(el.textContent ?? '')) as HTMLButtonElement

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

describe('Copy image', () => {
  const png = new Blob(['x'], { type: 'image/png' })

  it('opens the clipboard in the same moment as the press, before the picture is drawn', async () => {
    const written: Record<string, Promise<Blob>>[] = []
    vi.stubGlobal(
      'ClipboardItem',
      class {
        constructor(items: Record<string, Promise<Blob>>) {
          written.push(items)
        }
      },
    )
    vi.stubGlobal('navigator', { clipboard: { write: async () => void (await written[0]['image/png']) } })
    let finish: (blob: Blob) => void = () => undefined
    await show(createElement(CopyImageButton, { image: () => new Promise<Blob>((resolve) => (finish = resolve)) }))
    await act(async () => button(/Copy image/).click())
    expect(written).toHaveLength(1)
    expect(button(/Copying/).disabled).toBe(true)
    await act(async () => finish(png))
    expect(button(/Copied/)).toBeDefined()
    expect(await written[0]['image/png']).toBe(png)
  })

  it('says so when the browser refuses, and is not drawn where pictures cannot be copied', async () => {
    vi.stubGlobal('navigator', { clipboard: {} })
    await show(createElement(CopyImageButton, { image: png }))
    expect(host.innerHTML).toBe('')

    vi.stubGlobal('ClipboardItem', class {})
    vi.stubGlobal('navigator', { clipboard: { write: () => Promise.reject(new Error('no')) } })
    await act(async () => root.unmount())
    root = createRoot(host)
    await show(createElement(CopyImageButton, { image: png }))
    await act(async () => button(/Copy image/).click())
    expect(host.querySelector('[role=alert]')!.textContent).toContain('Download it instead')
  })
})

describe('the small window', () => {
  function Counter() {
    const [count, setCount] = useState(0)
    return createElement('button', { type: 'button', onClick: () => setCount(count + 1) }, `count ${count}`)
  }
  const tool = () => createElement(MiniWindow, { title: 'Counter', children: createElement(Counter) })

  it('draws only its contents where the browser has none', async () => {
    await show(tool())
    expect(host.querySelectorAll('button')).toHaveLength(1)
  })

  it('moves the same contents there and back without starting them again', async () => {
    const events = new EventTarget()
    const mini = Object.assign(events, {
      document: document.implementation.createHTMLDocument(),
      close: () => events.dispatchEvent(new Event('pagehide')),
    })
    vi.stubGlobal('documentPictureInPicture', { requestWindow: async () => mini })
    document.documentElement.dataset.theme = 'midnight'
    await show(tool())
    await act(async () => button(/count 0/).click())
    await act(async () => button(/small window/).click())
    expect(mini.document.body.textContent).toBe('count 1')
    expect(mini.document.documentElement.dataset.theme).toBe('midnight')
    expect(host.textContent).not.toContain('count')
    await act(async () => mini.document.querySelector('button')!.click())
    await act(async () => button(/Bring it back/).click())
    expect(host.textContent).toContain('count 2')
    delete document.documentElement.dataset.theme
  })

  it('keeps clocks ticking from the small window while it is open, and copies from there', async () => {
    const events = new EventTarget()
    const own: { run: () => void; ms: number }[] = []
    const written: string[] = []
    const doc = document.implementation.createHTMLDocument()
    let focused = true
    doc.hasFocus = () => focused
    const mini = Object.assign(events, {
      document: doc,
      navigator: { clipboard: { writeText: async (text: string) => void written.push(text) } },
      setInterval: (run: () => void, ms: number) => own.push({ run, ms }),
      clearInterval: (id: number) => void delete own[id - 1],
    })
    vi.stubGlobal('documentPictureInPicture', { requestWindow: async () => mini })
    vi.useFakeTimers()
    let ticks = 0
    const stop = steadyInterval(() => (ticks += 1), 100)
    vi.advanceTimersByTime(200)
    expect(ticks).toBe(2)

    await openMiniWindow('Clock', { width: 1, height: 1 })
    vi.advanceTimersByTime(1000) // the page itself, slowed down or not, no longer matters
    expect(ticks).toBe(2)
    own[0].run()
    expect(ticks).toBe(3)
    expect(await copyText('#1c5e41')).toBe(true)
    expect(written).toEqual(['#1c5e41'])

    focused = false
    events.dispatchEvent(new Event('pagehide'))
    vi.advanceTimersByTime(100)
    expect(ticks).toBe(4)
    expect(own.filter(Boolean)).toHaveLength(0)
    stop()
    vi.advanceTimersByTime(1000)
    expect(ticks).toBe(4)
    vi.useRealTimers()
  })
})
