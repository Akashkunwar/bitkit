import { act, createElement, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PageDrop } from '../app/PageDrop'
import { SessionTrayContext } from '../app/useSessionTray'
import { DropZone } from '../components/DropZone'
import { usePasteFiles } from '../lib/usePasteFiles'

let host: HTMLDivElement
let root: Root
const tray = { items: [], add: vi.fn(), remove: vi.fn(), clear: vi.fn() }

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }))
  // jsdom lays nothing out, and a box with no size counts as hidden.
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 100, 100))
  Element.prototype.scrollIntoView ??= () => undefined
  tray.add.mockClear()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const show = (...parts: ReactElement[]) =>
  act(async () =>
    root.render(
      createElement(
        MemoryRouter,
        { initialEntries: ['/meme'] },
        createElement(
          SessionTrayContext.Provider,
          { value: tray as never },
          ...parts,
          createElement(PageDrop, { key: 'page' }),
        ),
      ),
    ),
  )

const paste = (files: File[], text = '', at: Element = document.body) =>
  act(async () => {
    const event = new Event('paste', { bubbles: true, cancelable: true })
    Object.assign(event, { clipboardData: { files, getData: () => text } })
    at.dispatchEvent(event)
  })

const picture = new File(['x'], 'image.png', { type: 'image/png' })

describe('a picture pasted anywhere on a tool', () => {
  it('goes to the box that takes pictures', async () => {
    const onFiles = vi.fn()
    await show(createElement(DropZone, { key: 'box', onFiles }))
    await paste([picture])
    expect(onFiles).toHaveBeenCalledTimes(1)
    expect(onFiles.mock.calls[0][0][0].name).toBe('image.png')
  })

  it('is left alone where nothing takes pictures', async () => {
    const onFiles = vi.fn()
    await show(createElement(DropZone, { key: 'box', accept: '.pdf', onFiles }))
    await paste([picture])
    expect(onFiles).not.toHaveBeenCalled()
    expect(tray.add).not.toHaveBeenCalled()
  })

  it('is not taken twice by a tool that listens itself', async () => {
    const own = vi.fn()
    const onFiles = vi.fn()
    const Listens = () => {
      usePasteFiles(own)
      return null
    }
    await show(createElement(Listens, { key: 'own' }), createElement(DropZone, { key: 'box', onFiles }))
    await paste([picture])
    expect(own).toHaveBeenCalledTimes(1)
    expect(onFiles).not.toHaveBeenCalled()
  })

  it('leaves copied cells to the text box they are pasted into', async () => {
    const onFiles = vi.fn()
    await show(createElement(DropZone, { key: 'box', onFiles }), createElement('textarea', { key: 'text' }))
    await paste([picture], 'a\tb', host.querySelector('textarea')!)
    expect(onFiles).not.toHaveBeenCalled()
  })
})
