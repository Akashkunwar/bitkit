import { StrictMode, act, createElement, useEffect, useState, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, Route, Routes, useNavigate, type NavigateFunction } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { LeaveGuard } from '../app/LeaveGuard'
import { SessionTrayProvider } from '../app/SessionTray'
import { useToolPreset, setPreset } from '../lib/actions'
import { fileKind, handoffText, setHandoff, suggestPath, takeHandoff } from '../lib/handoff'
import { kindOf, toolsForFiles } from '../lib/fileRoutes'
import { useUnsavedWork } from '../lib/unsaved'
import { useHandoff } from '../lib/useHandoff'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const got: string[] = []
let go: NavigateFunction

function Receiver({ name }: { name: string }) {
  go = useNavigate()
  useHandoff((payload) => got.push(`${name}:${payload.text ?? payload.files?.[0]?.name}`))
  useToolPreset(name, (preset) => got.push(`${name}:preset ${String(preset.size)}`))
  return null
}

function Plain() {
  go = useNavigate()
  return null
}

function Unsaved() {
  go = useNavigate()
  const [work, write] = useState('')
  useUnsavedWork(work)
  useEffect(() => write('half a page'), [])
  return null
}

let root: Root

function open(strict: boolean, start = '/plain'): void {
  const app: ReactElement = createElement(
    MemoryRouter,
    { initialEntries: [start] },
    createElement(
      SessionTrayProvider,
      null,
      createElement(
        Routes,
        null,
        createElement(Route, { path: '/a', element: createElement(Receiver, { name: 'a', key: 'a' }) }),
        createElement(Route, { path: '/b', element: createElement(Receiver, { name: 'b', key: 'b' }) }),
        createElement(Route, { path: '/plain', element: createElement(Plain) }),
      ),
    ),
  )
  act(() => root.render(strict ? createElement(StrictMode, null, app) : app))
}

const visit = async (path: string, options?: { replace?: boolean }) => {
  await act(async () => {
    await go(path, options)
  })
}

beforeEach(() => {
  got.length = 0
  takeHandoff()
  sessionStorage.clear()
  root = createRoot(document.createElement('div'))
})

afterEach(() => act(() => root.unmount()))

describe('something sent to one tool', () => {
  it('arrives once and does not follow the visitor into the next tool', async () => {
    open(false)
    setHandoff({ text: 'hello' })
    await visit('/a')
    expect(got).toEqual(['a:hello'])
    await visit('/b')
    await visit('/a')
    expect(got).toEqual(['a:hello'])
  })

  it('arrives once when React runs every effect twice, as it does in development', async () => {
    open(true)
    setHandoff({ text: 'hello' })
    await visit('/a')
    expect(got).toEqual(['a:hello'])
    await visit('/b')
    expect(got).toEqual(['a:hello'])
  })

  it('does not load again when the tool changes its own address', async () => {
    open(false)
    setHandoff({ text: 'hello' })
    await visit('/a')
    await visit('/a?mode=two', { replace: true })
    await visit('/a?mode=three')
    expect(got).toEqual(['a:hello'])
  })

  it('takes a second one while the same tool is open', async () => {
    open(false, '/a')
    setHandoff({ text: 'one' })
    await visit('/a')
    setHandoff({ text: 'two' })
    await visit('/a')
    expect(got).toEqual(['a:one', 'a:two'])
  })

  it('is dropped when the tool it went to has no use for it', async () => {
    open(false)
    setHandoff({ text: 'lost' })
    await visit('/plain')
    await visit('/a')
    expect(got).toEqual([])
  })

  it('survives a page that only passes the visitor on', async () => {
    open(false)
    setHandoff({ text: 'hello' })
    await visit('/plain')
    await visit('/a', { replace: true })
    expect(got).toEqual(['a:hello'])
  })

  it('applies a palette preset once, not on every later visit', async () => {
    open(false)
    setPreset('a', { size: '450kb' })
    await visit('/a')
    await visit('/b')
    await visit('/a')
    expect(got).toEqual(['a:preset 450kb'])
  })
})

it('drops what was sent when the visitor is asked about unsaved work and stays', async () => {
  // jsdom knows no dialogs.
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true
  }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false
  }
  const host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  const page = (path: string, element: ReactElement) => createElement(Route, { path, element })
  await act(async () =>
    root.render(
      createElement(
        MemoryRouter,
        { initialEntries: ['/unsaved'] },
        createElement(
          LeaveGuard,
          null,
          createElement(
            SessionTrayProvider,
            null,
            createElement(
              Routes,
              null,
              page('/unsaved', createElement(Unsaved)),
              page('/b', createElement(Receiver, { name: 'b' })),
            ),
          ),
        ),
      ),
    ),
  )
  const answer = async (text: string) => {
    const button = [...document.querySelectorAll('button')].find((item) => item.textContent === text)!
    await act(async () => button.click())
  }
  setHandoff({ text: 'hello' })
  await visit('/a')
  await answer('Stay here')
  await visit('/b')
  await answer('Leave without saving')
  expect(got).toEqual([])

  await visit('/unsaved')
  setHandoff({ text: 'again' })
  await visit('/b')
  await answer('Leave without saving')
  expect(got).toEqual(['b:again'])
  host.remove()
})

describe('what can be sent', () => {
  const file = (name: string, type = '') => new File(['x'], name, { type })

  it('knows sound, video, Office and ZIP files, by type or by name', () => {
    expect(fileKind(file('talk.mp3', 'audio/mpeg'))).toBe('audio')
    expect(fileKind(file('talk.M4A'))).toBe('audio')
    expect(fileKind(file('clip.mov'))).toBe('video')
    expect(fileKind(file('book.xlsx'))).toBe('sheet')
    expect(fileKind(file('shared', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'))).toBe('sheet')
    expect(fileKind(file('letter.docx'))).toBe('document')
    expect(fileKind(file('letter.odt'))).toBe('document')
    expect(fileKind(file('talk.pptx'))).toBe('slides')
    expect(fileKind(file('all.zip', 'application/x-zip-compressed'))).toBe('zip')
    expect(fileKind(file('data.csv'))).toBe('text')
    expect(fileKind(file('photo.heic'))).toBe('image')
    expect(fileKind(file('thing.bin'))).toBeNull()
  })

  it('does not take a sound recording for a video because of its name', () => {
    expect(kindOf(file('recording.webm', 'audio/webm'))).toBe('audio')
    expect(kindOf(file('recording.webm', 'video/webm'))).toBe('video')
  })

  it('offers sound and video tools for sound and video', () => {
    const ids = (name: string) => toolsForFiles([file(name)]).map((tool) => tool.id)
    expect(ids('talk.mp3')).toEqual(expect.arrayContaining(['audio', 'audioconvert', 'audiojoin']))
    expect(ids('clip.mp4')).toEqual(expect.arrayContaining(['media', 'videoframes']))
  })

  it('leaves the choice to the visitor when no tool is the obvious one', () => {
    expect(suggestPath([file('talk.mp3')])).toBe('/share')
    expect(suggestPath([file('clip.mp4')])).toBe('/share')
    expect(suggestPath([], 'https://example.com/page')).toBe('/share')
    expect(suggestPath([file('a.xlsx'), file('b.docx')])).toBe('/office')
    expect(suggestPath([file('rows.csv', 'text/csv')])).toBe('/table')
  })

  it('reads the text of a payload from a text file too', async () => {
    expect(await handoffText({ text: 'typed' })).toBe('typed')
    const note = Object.assign(new File([''], 'a.txt'), { text: async () => 'from a file' })
    expect(await handoffText({ files: [note] })).toBe('from a file')
    expect(await handoffText({ files: [file('a.png', 'image/png')] })).toBeNull()
  })
})
