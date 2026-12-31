import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ErrorText } from '../components/ErrorText'
import { goesInBackup } from '../lib/deviceData'
import { isFailure, noteProblem, PROBLEMS_KEY, problemLines, problems, watchProblems } from '../lib/problemLog'

let root: Root
let host: HTMLElement
let stop: () => void

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  localStorage.setItem('bitkit-language', 'en')
  sessionStorage.clear()
  window.history.replaceState(null, '', '/pdf?mode=merge&text=my+secret')
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  stop = watchProblems()
})
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  stop()
  vi.unstubAllGlobals()
})

const reject = (reason: unknown) => {
  const event = new Event('unhandledrejection') as Event & { reason: unknown }
  event.reason = reason
  window.dispatchEvent(event)
}

describe('the list of what went wrong', () => {
  it('keeps a failure that no tool handled, without what was typed into the address', () => {
    reject(new TypeError('x is not a function'))
    expect(problems()).toMatchObject([{ page: '/pdf?mode=merge', message: 'TypeError: x is not a function' }])
    expect(JSON.stringify(problems())).not.toContain('secret')
  })

  it('leaves out noise, extensions and work that was stopped', () => {
    reject(new DOMException('The operation was aborted', 'AbortError'))
    window.dispatchEvent(new ErrorEvent('error', { message: 'ResizeObserver loop completed' }))
    const foreign = new Error('boom')
    foreign.stack = 'Error: boom\n at chrome-extension://abc/x.js:1:1'
    reject(foreign)
    expect(problems()).toEqual([])
  })

  it('keeps the last twenty, and a repeat once', () => {
    for (let i = 0; i < 30; i++) noteProblem(`number ${i}`)
    noteProblem('number 29')
    expect(problems()).toHaveLength(20)
    expect(problemLines(1)[0]).toMatch(/number 29$/)
  })

  it('survives a damaged list', () => {
    sessionStorage.setItem(PROBLEMS_KEY, '{"a":')
    expect(problems()).toEqual([])
    sessionStorage.setItem(PROBLEMS_KEY, '[null, 4, {"at":1}]')
    expect(problems()).toEqual([])
  })

  it('stays in the tab, so it is in no backup', () => {
    noteProblem('one')
    expect(localStorage.getItem(PROBLEMS_KEY)).toBeNull()
    expect(goesInBackup(PROBLEMS_KEY)).toBe(false)
  })
})

describe('"Copy details" beside an error', () => {
  const show = async (text: string, report?: boolean) =>
    act(async () => root.render(createElement(ErrorText, { report }, text)))

  it('shows for a failure and copies it with the page', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { ...navigator, userAgent: 'Test', clipboard: { writeText } })
    await show('Could not make the file.')
    const button = host.querySelector('button')
    expect(button?.textContent).toBe('Copy details')
    await act(async () => button?.click())
    const text = String(writeText.mock.calls[0][0])
    expect(text).toContain('Could not make the file.')
    expect(text).toContain('/pdf?mode=merge')
    expect(text).not.toContain('secret')
  })

  it('does not show for a mistake in what was typed', async () => {
    await show('Pick two valid dates.')
    expect(host.querySelector('button')).toBeNull()
    await show('Pick two valid dates.', true)
    expect(host.querySelector('button')).not.toBeNull()
  })

  it('knows a failure from a request', () => {
    expect(isFailure('यह फ़ाइल नहीं खुल सकी।')).toBe(true)
    expect(isFailure('Reading failed: no memory')).toBe(true)
    expect(isFailure('Enter a number above 0.')).toBe(false)
    expect(isFailure('Could not copy. Select the text.')).toBe(false)
  })
})
