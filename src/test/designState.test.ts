import { act, createElement, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import {
  blobRows,
  blobsFromRows,
  rowsAreBlobs,
  rowsAreStops,
  rowsAreTheme,
  stopRows,
  stopsFromRows,
} from '../lib/designState'
import { getPref, setPref } from '../lib/db'
import { defaultGradient } from '../lib/gradient'
import { within } from '../lib/shareLink'
import { useRemembered } from '../lib/useRemembered'

const world = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
world.IS_REACT_ACT_ENVIRONMENT = true

function Tool() {
  const [angle, setAngle] = useState(135)
  const reset = useRemembered('test-angle', { angle: [angle, setAngle, within(0, 360)] })
  return createElement(
    'div',
    null,
    createElement('output', null, angle),
    createElement('button', { onClick: () => setAngle(140) }, 'turn'),
    createElement('button', { onClick: reset }, 'reset'),
  )
}

let root: Root | null = null
let host: HTMLElement
const wait = (ms: number) => act(() => new Promise<void>((done) => window.setTimeout(done, ms)))
const open = () => {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root?.render(createElement(MemoryRouter, null, createElement(Tool))))
}
const cleanup = () => {
  act(() => root?.unmount())
  root = null
}
const press = (at: number) => act(() => host.querySelectorAll('button')[at].click())
const shown = () => host.querySelector('output')?.textContent

afterEach(() => {
  cleanup()
  window.location.hash = ''
})

describe('a design that is remembered', () => {
  it('is still there the next time the tool opens, until it is reset', async () => {
    await setPref('tool-settings:test-angle', null)
    open()
    await wait(50)
    press(0)
    await wait(350)
    cleanup()
    open()
    await wait(50)
    expect(shown()).toBe('140')
    press(1)
    await wait(350)
    cleanup()
    open()
    await wait(50)
    expect(shown()).toBe('135')
    expect(await getPref('tool-settings:test-angle', null)).toBeNull()
  })

  it('ignores a saved value the tool does not allow', async () => {
    await setPref('tool-settings:test-angle', { angle: 9000 })
    open()
    await wait(50)
    expect(shown()).toBe('135')
  })

  it('does not replace a design that came with a link', async () => {
    await setPref('tool-settings:test-angle', { angle: 20 })
    window.location.hash = '#share=anything'
    open()
    await wait(350)
    expect(shown()).toBe('135')
    expect(await getPref('tool-settings:test-angle', null)).toEqual({ angle: 20 })
  })
})

describe('gradients as rows', () => {
  it('go there and back', () => {
    const { stops, meshBlobs } = defaultGradient()
    expect(rowsAreStops(stopRows(stops))).toBe(true)
    expect(stopsFromRows(stopRows(stops)).map(({ color, position }) => [color, position])).toEqual(
      stops.map(({ color, position }) => [color, position]),
    )
    expect(rowsAreBlobs(blobRows(meshBlobs))).toBe(true)
    expect(blobsFromRows(blobRows(meshBlobs))[2]).toMatchObject({ color: '#2563eb', x: 55, y: 85, radius: 60 })
  })

  it('refuse what a damaged link could hold', () => {
    expect(rowsAreStops([['#ffffff', '0']])).toBe(false)
    expect(
      rowsAreStops([
        ['url(//x)', '0'],
        ['#ffffff', '1'],
      ]),
    ).toBe(false)
    expect(
      rowsAreStops([
        ['#ffffff', ''],
        ['#ffffff', '1'],
      ]),
    ).toBe(false)
    expect(rowsAreBlobs([['#ffffff', '10', '10']])).toBe(false)
    expect(rowsAreTheme([['a', '361', '0.1']])).toBe(false)
    expect(rowsAreTheme([])).toBe(false)
  })
})
