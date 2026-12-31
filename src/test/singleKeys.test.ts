import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useShellKeys } from '../app/useShellKeys'
import { numberKeysOn } from '../lib/myTools'
import { isSwitchedOff, setSingleKeysOn } from '../lib/singleKeys'

let root: Root
let place = ''
const actions = { openPalette: vi.fn(), openCheatsheet: vi.fn(), toggleSidebar: vi.fn(), closeOverlays: vi.fn() }

function Shell() {
  place = useLocation().pathname
  useShellKeys(actions)
  return null
}

const press = (key: string, more: KeyboardEventInit = {}) =>
  act(async () => void document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, ...more })))

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  localStorage.clear()
  vi.clearAllMocks()
  root = createRoot(document.createElement('div'))
  await act(async () => root.render(createElement(MemoryRouter, { initialEntries: ['/about'] }, createElement(Shell))))
})
afterEach(async () => {
  await act(async () => root.unmount())
  vi.unstubAllGlobals()
})

describe('shortcuts of one key', () => {
  it('work at first', async () => {
    await press('/')
    await press('?')
    await press('[')
    await press('g')
    await press('h')
    expect(actions.openPalette).toHaveBeenCalledOnce()
    expect(actions.openCheatsheet).toHaveBeenCalledOnce()
    expect(actions.toggleSidebar).toHaveBeenCalledOnce()
    expect(place).toBe('/')
  })

  it('do nothing once switched off, while Ctrl K and Escape still work', async () => {
    setSingleKeysOn(false)
    for (const key of ['/', '?', '[', 'g', 'h', '1']) await press(key)
    expect(actions.openPalette).not.toHaveBeenCalled()
    expect(actions.openCheatsheet).not.toHaveBeenCalled()
    expect(actions.toggleSidebar).not.toHaveBeenCalled()
    expect(place).toBe('/about')
    await press('k', { ctrlKey: true })
    await press('Escape')
    expect(actions.openPalette).toHaveBeenCalledOnce()
    expect(actions.closeOverlays).toHaveBeenCalledOnce()
  })

  it('leave the keys that every page needs', () => {
    setSingleKeysOn(false)
    const off = (key: string) => isSwitchedOff({ key, ctrlKey: false, metaKey: false, altKey: false })
    expect([' ', 'Enter', 'Escape', 'ArrowUp', 'Tab'].some(off)).toBe(false)
    expect(['p', '4', '?'].every(off)).toBe(true)
  })

  it('take the number keys with them, and give them back', () => {
    setSingleKeysOn(false)
    expect(numberKeysOn()).toBe(false)
    setSingleKeysOn(true)
    expect(numberKeysOn()).toBe(true)
  })
})
