import { act, createElement, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PageDrop } from '../app/PageDrop'
import { SessionTrayContext } from '../app/useSessionTray'
import { DropZone } from '../components/DropZone'
import { ErrorText } from '../components/ErrorText'
import { payloadFor } from '../lib/fileRoutes'
import { withType } from '../lib/fileType'
import { copyImage } from '../lib/copyImage'
import { usePageFocus } from '../lib/usePageFocus'
import { getTool } from '../registry'

let host: HTMLDivElement
let root: Root

const file = (name: string, type = '') => new File(['x'], name, { type })
const show = (element: ReactElement, at = '/compress') =>
  act(async () => root.render(createElement(MemoryRouter, { initialEntries: [at] }, element)))

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }))
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  vi.unstubAllGlobals()
})

describe('a file that comes without a type', () => {
  it('gets one from its ending, and keeps the one it has', () => {
    expect(withType(file('IMG_1.HEIC')).type).toBe('image/heic')
    expect(withType(file('scan.PDF')).type).toBe('application/pdf')
    expect(withType(file('photo.png', 'image/webp')).type).toBe('image/webp')
    expect(withType(file('notes.xyz')).type).toBe('')
  })
})

describe('files dropped on a box', () => {
  const add = vi.fn()
  const tray = { items: [], full: false, add, remove: vi.fn(), clear: vi.fn(), send: vi.fn() }
  const onFiles = vi.fn()

  const drop = async (files: File[]) => {
    const box = host.querySelector<HTMLElement>('.dropzone')!
    box.getBoundingClientRect = () => new DOMRect(0, 0, 100, 100)
    const event = new Event('drop', { bubbles: true, cancelable: true })
    Object.assign(event, { dataTransfer: { types: ['Files'], files }, clientX: 5, clientY: 5 })
    await act(async () => box.dispatchEvent(event))
    return event
  }

  beforeEach(async () => {
    add.mockClear()
    onFiles.mockClear()
    Element.prototype.scrollIntoView ??= () => undefined
    await show(
      createElement(
        SessionTrayContext.Provider,
        { value: tray },
        createElement(DropZone, { onFiles, multiple: true }),
        createElement(PageDrop, { tool: getTool('compress') }),
      ),
    )
  })

  it('takes a picture with no type', async () => {
    await drop([file('a.png')])
    expect(onFiles.mock.calls[0][0].map((one: File) => one.type)).toEqual(['image/png'])
  })

  it('says so when a file does not belong there, and still takes the ones that do', async () => {
    const event = await drop([file('a.png', 'image/png'), file('b.pdf', 'application/pdf')])
    expect(event.defaultPrevented).toBe(true)
    expect(onFiles).toHaveBeenCalledTimes(1)
    expect(onFiles.mock.calls[0][0].map((one: File) => one.name)).toEqual(['a.png'])
    expect(add.mock.calls[0][0].map((one: File) => one.name)).toEqual(['b.pdf'])
    expect(host.querySelector('.page-drop-note')?.textContent).toContain('“b.pdf” cannot be opened')
  })
})

describe('a text file for a tool that reads words only', () => {
  const list = () =>
    Object.assign(file('list.txt', 'text/plain'), {
      arrayBuffer: async () => new TextEncoder().encode('one\ntwo').buffer,
    })

  it.each(['qr', 'links', 'convert'])('reaches %s as text', async (id) => {
    expect((await payloadFor(getTool(id)!, [list()])).text).toBe('one\ntwo')
  })

  it('leaves a picture for the QR scanner alone', async () => {
    expect(await payloadFor(getTool('qr')!, [file('a.png', 'image/png')])).not.toHaveProperty('text')
  })
})

describe('errors from the file readers', () => {
  it('are shown in plain words, and other errors as they are', async () => {
    await show(createElement(ErrorText, null, 'Failed to parse PDF document (line:0 col:16 offset=8): No PDF header'))
    expect(host.textContent).toMatch(/^This PDF could not be read\./)
    await show(createElement(ErrorText, null, 'Pick at least two files.'))
    expect(host.textContent).toBe('Pick at least two files.')
  })
})

describe('Copy image', () => {
  it('reports a drawing that fails at once', async () => {
    vi.stubGlobal('ClipboardItem', class {})
    vi.stubGlobal('navigator', { clipboard: { write: async () => Promise.reject(new Error('no picture')) } })
    const broken = () => {
      throw new Error('no canvas')
    }
    expect(await copyImage(broken)).toBe(false)
  })
})

describe('a page opened from the phone menu', () => {
  it('gets the keyboard on its title once the menu has closed', async () => {
    let go: (to: string) => void = () => undefined
    const Shell = () => {
      usePageFocus()
      go = useNavigate()
      const page = (path: string, title: string) =>
        createElement(Route, { path, element: createElement('h1', { key: path }, title) })
      return createElement(
        'main',
        { id: 'main' },
        createElement(Routes, null, page('/finance', 'Finance'), page('/json', 'JSON')),
      )
    }
    await show(createElement('div', { className: 'main-col' }, createElement(Shell)), '/finance')
    const column = host.querySelector('.main-col')!
    column.setAttribute('inert', '')
    await act(async () => go('/json'))
    expect(document.activeElement).toBe(document.body)
    await act(async () => column.removeAttribute('inert'))
    expect(document.activeElement?.textContent).toBe('JSON')
  })
})
