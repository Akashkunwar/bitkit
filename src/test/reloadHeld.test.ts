import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import { SessionTrayProvider } from '../app/SessionTray'
import { useSessionTray, type SessionTrayValue } from '../app/useSessionTray'
import { setHandoff, takeHandoff } from '../lib/handoff'
import { hasUnsavedWork, reloadWouldLose } from '../lib/unsaved'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

/** The page reloads by itself when a tool's file is gone after a release. These would be lost with it. */
describe('files that a reload would lose', () => {
  const file = new File(['a'], 'a.txt', { type: 'text/plain' })

  afterEach(() => {
    takeHandoff()
  })

  it('counts a file on its way to a tool that has not opened yet', () => {
    expect(reloadWouldLose()).toBe(false)
    setHandoff({ files: [file] })
    expect(reloadWouldLose()).toBe(true)
    // Nobody is asked about it on closing the tab.
    expect(hasUnsavedWork()).toBe(false)
    takeHandoff()
    expect(reloadWouldLose()).toBe(false)
  })

  it('counts files in the tray', () => {
    let tray!: SessionTrayValue
    const Probe = () => {
      tray = useSessionTray()
      return null
    }
    const root = createRoot(document.createElement('div'))
    act(() =>
      root.render(createElement(MemoryRouter, null, createElement(SessionTrayProvider, null, createElement(Probe)))),
    )
    expect(reloadWouldLose()).toBe(false)
    act(() => tray.add([file]))
    expect(reloadWouldLose()).toBe(true)
    act(() => root.unmount())
    expect(reloadWouldLose()).toBe(false)
  })
})
