import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const startUpdate = vi.fn(() => Promise.resolve())
vi.mock('../lib/appUpdate', () => ({ applyUpdate: startUpdate }))
let unsaved = false
vi.mock('../lib/unsaved', () => ({ reloadWouldLose: () => unsaved }))

const { isLoadFailure, orStartAgain } = await import('../lib/loadFailure')

const gone = () =>
  Promise.reject(new TypeError('Failed to fetch dynamically imported module: https://bitkit.example/assets/Regex-1.js'))

/** Whether it settled at all: an import that waits for the reload never does. */
const settled = (work: Promise<unknown>) =>
  Promise.race([
    work.then(
      () => 'loaded',
      () => 'failed',
    ),
    new Promise((resolve) => setTimeout(() => resolve('waiting'), 20)),
  ])

let online = true
let reachable = true

beforeEach(() => {
  online = true
  reachable = true
  unsaved = false
  sessionStorage.clear()
  startUpdate.mockClear()
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online)
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: { getRegistration: () => Promise.resolve(undefined) },
  })
  vi.stubGlobal('fetch', () => (reachable ? Promise.resolve(new Response('ok')) : Promise.reject(new TypeError('no'))))
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('isLoadFailure', () => {
  it('knows what each browser says when a file of the app is missing', () => {
    for (const message of [
      'Failed to fetch dynamically imported module: https://a.example/assets/x.js',
      'error loading dynamically imported module: https://a.example/assets/x.js',
      'Importing a module script failed.',
      'Unable to preload CSS for /assets/x.css',
      "'text/html' is not a valid JavaScript MIME type.",
    ]) {
      expect(isLoadFailure(new TypeError(message)), message).toBe(true)
    }
  })

  it('leaves real faults in a tool alone', () => {
    expect(isLoadFailure(new TypeError('Cannot read properties of undefined'))).toBe(false)
    expect(isLoadFailure('Failed to fetch dynamically imported module')).toBe(false)
  })
})

describe('orStartAgain', () => {
  it('passes a page through', async () => {
    expect(await orStartAgain(() => Promise.resolve(7))).toBe(7)
  })

  it('loads the app again once, then reports the failure', async () => {
    expect(await settled(orStartAgain(gone))).toBe('waiting')
    expect(startUpdate).toHaveBeenCalledTimes(1)
    expect(await settled(orStartAgain(gone))).toBe('failed')
    expect(startUpdate).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['offline', () => (online = false)],
    ['the site does not answer', () => (reachable = false)],
    ['something on the page is not saved', () => (unsaved = true)],
  ])('stays put when %s', async (_, change) => {
    change()
    expect(await settled(orStartAgain(gone))).toBe('failed')
    expect(startUpdate).not.toHaveBeenCalled()
  })

  it('does not reload for a fault in the tool', async () => {
    expect(await settled(orStartAgain(() => Promise.reject(new Error('bad sum'))))).toBe('failed')
    expect(startUpdate).not.toHaveBeenCalled()
  })
})
