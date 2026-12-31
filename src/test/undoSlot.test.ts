import { act, createElement, StrictMode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useUndoState, type UndoApi } from '../lib/undo'

describe('the shared undo slot', () => {
  let root: Root
  let api: UndoApi

  function Host() {
    api = useUndoState()
    return null
  }

  beforeEach(async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    root = createRoot(document.createElement('div'))
    await act(async () => root.render(createElement(StrictMode, null, createElement(Host))))
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    vi.unstubAllGlobals()
  })

  const press = async () => {
    const event = new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true })
    await act(async () => window.dispatchEvent(event))
    return event
  }

  it('puts something back exactly once, by the button or the keyboard', async () => {
    const restore = vi.fn()
    await act(async () => api.push({ label: 'Deleted', undo: restore }))
    await act(async () => api.undo())
    expect(restore).toHaveBeenCalledTimes(1)
    expect(api.pending).toBeNull()

    await act(async () => api.push({ label: 'Deleted', undo: restore }))
    expect((await press()).defaultPrevented).toBe(true)
    expect(restore).toHaveBeenCalledTimes(2)
    // Nothing is left to undo, so the browser keeps its own shortcut.
    expect((await press()).defaultPrevented).toBe(false)
    expect(restore).toHaveBeenCalledTimes(2)
  })

  it('forgets a dismissed offer, and keeps a new one made while undoing', async () => {
    const restore = vi.fn()
    await act(async () => api.push({ label: 'Deleted', undo: restore }))
    await act(async () => api.dismiss())
    await press()
    expect(restore).not.toHaveBeenCalled()

    const again = { label: 'Put away', undo: vi.fn() }
    await act(async () => api.push({ label: 'Deleted', undo: () => api.push(again) }))
    await act(async () => api.undo())
    expect(api.pending).toBe(again)
  })
})
