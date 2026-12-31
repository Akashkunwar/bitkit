import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setHandoff } from '../lib/handoff'
import { oldTextAddress } from '../lib/oldTextLinks'
import PlaygroundTool from '../tools/playground/PlaygroundTool'

/** An email opened in the HTML preview must not tell its sender (TECH-057). */

let host: HTMLDivElement
let root: Root

const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 30)))
const open = async (at: string) => {
  await act(async () =>
    root.render(createElement(MemoryRouter, { initialEntries: [at] }, createElement(PlaygroundTool))),
  )
  await settle()
}
const box = () => host.querySelector<HTMLTextAreaElement>('textarea')!
const page = () => host.querySelector('iframe')?.getAttribute('srcdoc') ?? ''
const policy = () => /img-src[^;]*/.exec(page())![0]
const enter = async (text: string, inputType: string, data: string | null = null) => {
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(box(), text)
  await act(async () => box().dispatchEvent(new InputEvent('input', { bubbles: true, inputType, data })))
  await settle()
}
const press = async (name: string) => {
  const button = [...host.querySelectorAll('button')].find((item) => item.textContent?.trim() === name)!
  await act(async () => button.click())
  await settle()
}

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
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

describe('looking at HTML in the playground', () => {
  it('blocks other sites until asked, and asks again for the next email', async () => {
    await open('/playground?mode=look')
    await enter('<img src="https://mail.test/1.gif">', 'insertFromPaste')
    expect(host.textContent).toContain('blocked: mail.test')
    expect(policy()).not.toContain('https:')

    await press('Load remote images')
    expect(policy()).toContain('https:')
    // Typing in the same page keeps the yes, as long as it names no new site.
    await enter('<img src="https://mail.test/1.gif"> x', 'insertText')
    expect(policy()).toContain('https:')
    await enter('<img src="https://mail.test/1.gif"><img src="https://new.test/1.gif">', 'insertText')
    expect(policy()).not.toContain('https:')

    await press('Load remote images')
    await enter('<img src="https://mail.test/2.gif">', 'insertFromPaste')
    expect(policy()).not.toContain('https:')

    // The clipboard strip of a phone keyboard does not call it a paste.
    await press('Load remote images')
    expect(policy()).toContain('https:')
    const next = '<img src="https://mail.test/3.gif"><p>Hi</p>'
    await enter(next, 'insertText', next)
    expect(policy()).not.toContain('https:')
  })

  it('opens HTML from another page here instead of running it', async () => {
    setHandoff({ text: '<!doctype html><script src="https://mail.test/x.js"></script><p>Hello</p>', from: 'home' })
    await open('/playground')
    expect(box().value).toContain('<p>Hello</p>')
    const frame = host.querySelector('iframe')!
    expect(frame.getAttribute('sandbox')).not.toContain('allow-scripts')
    expect(page()).not.toContain('x.js')
  })

  it('is where old links to the HTML preview lead', () => {
    expect(oldTextAddress('/codes', 'html')).toBe('/playground?mode=look')
  })
})
