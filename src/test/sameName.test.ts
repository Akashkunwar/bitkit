import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { uniqueName } from '../lib/folder'
import ChecksumTool from '../tools/checksum/ChecksumTool'

describe('files that share a name', () => {
  let root: Root
  let host: HTMLElement

  beforeEach(async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => root.render(createElement(MemoryRouter, null, createElement(ChecksumTool))))
  })
  afterEach(async () => {
    await act(async () => root.unmount())
    host.remove()
    vi.unstubAllGlobals()
  })

  it('get a name each in a batch, even when only the capitals differ', () => {
    const used = new Set<string>()
    const names = ['a.webp', 'A.webp', 'a.webp', 'a (2).webp', '.env', '.env', 'README', 'README'].map((name) =>
      uniqueName(name, used),
    )
    expect(names).toEqual([
      'a.webp',
      'A (2).webp',
      'a (3).webp',
      'a (2) (2).webp',
      '.env',
      '.env (2)',
      'README',
      'README (2)',
    ])
  })

  it('get a checksum each, so a changed copy cannot hide the original', async () => {
    const file = (text: string) => ({
      name: 'setup.dmg',
      type: '',
      size: text.length,
      arrayBuffer: () => Promise.resolve(new TextEncoder().encode(text)),
    })
    const input = host.querySelector('input[type=file]') as HTMLInputElement
    Object.defineProperty(input, 'files', { value: [file('genuine'), file('altered')] })
    await act(async () => input.dispatchEvent(new Event('change', { bubbles: true })))
    const digests = () => [...host.querySelectorAll('.kv-out')].map((node) => node.textContent ?? '')
    for (let i = 0; i < 100 && digests().length < 2; i += 1) {
      await act(async () => new Promise((next) => setTimeout(next, 5)))
    }
    expect(host.querySelectorAll('.ck-file')).toHaveLength(2)
    expect(new Set(digests()).size).toBe(2)

    const expected = host.querySelector('input.ck-mono') as HTMLInputElement
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(expected, digests()[0])
      expected.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(host.querySelector('.ck-verdict')?.textContent).toContain('1 of 2 files match')
    const rows = [...host.querySelectorAll('.ck-file .ck-name')].map((node) => node.textContent)
    expect(rows[0]).toMatch(/B Match$/)
    expect(rows[1]).toMatch(/No match$/)
  })
})
