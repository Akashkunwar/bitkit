import { act, createElement, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { UndoProvider } from '../app/UndoToast'
import { useImageList } from '../lib/image/useImageList'
import { useUndo, UNDO_WINDOW_MS, type UndoApi } from '../lib/undo'
import { putBack, useRemoval } from '../lib/useRemoval'

describe('putting back what was removed', () => {
  it('returns items to their places, also when the same word is there twice', () => {
    expect(putBack(['a', 'c'], ['a', 'b', 'c'], ['a', 'c'])).toEqual(['a', 'b', 'c'])
    expect(putBack(['x'], ['x', 'x', 'x'], ['x'])).toEqual(['x', 'x', 'x'])
    expect(putBack([], ['a', 'b'], [])).toEqual(['a', 'b'])
  })

  it('keeps what was added or changed since', () => {
    expect(putBack(['new', 'c2', 'late'], ['a', 'b', 'c'], ['a', 'c'])).toEqual(['new', 'b', 'c2', 'late'])
    expect(putBack(['late'], ['a', 'b'], [])).toEqual(['a', 'b', 'late'])
  })

  it('goes back to the old list when it was swapped for another', () => {
    expect(putBack(['d'], ['a', 'b'], ['d'])).toEqual(['a', 'b'])
  })
})

describe('the remove helper', () => {
  let root: Root
  let undo: UndoApi
  const freed = vi.fn()

  let rows: string[]
  let add: (row: string) => void
  let drop: (row: string) => void
  function Tool() {
    const [list, setList] = useState(['a', 'b', 'c'])
    const takeOut = useRemoval()
    rows = list
    add = (row) => setList((current) => [...current, row])
    drop = (row) =>
      takeOut(
        list,
        setList,
        list.filter((item) => item !== row),
        { name: row, expire: () => freed(row) },
      )
    return null
  }
  function Peek() {
    undo = useUndo()
    return null
  }
  const show = (tool: boolean) =>
    act(async () =>
      root.render(createElement(UndoProvider, null, createElement(Peek), tool ? createElement(Tool) : null)),
    )

  beforeEach(async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    vi.useFakeTimers()
    freed.mockClear()
    root = createRoot(document.createElement('div'))
    await show(true)
  })
  afterEach(async () => {
    await act(async () => root.unmount())
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('puts a row back beside one added since, and frees nothing', async () => {
    await act(async () => drop('b'))
    expect(rows).toEqual(['a', 'c'])
    expect(undo.pending?.label).toBe('Removed b')
    await act(async () => add('d'))
    await act(async () => undo.undo())
    expect(rows).toEqual(['a', 'b', 'c', 'd'])
    expect(freed).not.toHaveBeenCalled()
  })

  it('frees what was removed once, when the time is up or another delete follows', async () => {
    await act(async () => drop('a'))
    await act(async () => drop('b'))
    expect(freed.mock.calls).toEqual([['a']])
    await act(async () => vi.advanceTimersByTime(UNDO_WINDOW_MS))
    expect(freed.mock.calls).toEqual([['a'], ['b']])
    expect(undo.pending).toBeNull()
  })

  it('takes the message away when the tool is left', async () => {
    await act(async () => drop('a'))
    await show(false)
    expect(undo.pending).toBeNull()
    expect(freed).toHaveBeenCalledTimes(1)
  })
})

describe('a list of pictures', () => {
  it('comes back after Clear with its own pictures', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    let list!: ReturnType<typeof useImageList>
    let undo!: UndoApi
    const Tool = () => {
      list = useImageList()
      undo = useUndo()
      return null
    }
    const root = createRoot(document.createElement('div'))
    await act(async () => root.render(createElement(UndoProvider, null, createElement(Tool))))
    const picture = (name: string) => new File(['x'], name, { type: 'image/png' })
    await act(async () => void list.add([picture('1.png'), picture('2.png')]))
    const restored = vi.fn()
    await act(async () => list.clear(restored))
    expect(list.items).toEqual([])
    await act(async () => undo.undo())
    expect(list.items.map((item) => item.name)).toEqual(['1.png', '2.png'])
    expect(restored).toHaveBeenCalledTimes(1)
    await act(async () => root.unmount())
    vi.unstubAllGlobals()
  })
})
