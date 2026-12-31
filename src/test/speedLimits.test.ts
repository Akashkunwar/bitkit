import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { pwaOptions } from '../../scripts/pwa-options'
import { ENGLISH_WORDS, OBJECT_MODEL, PERSON_MODEL, VOICE_FILES } from '../lib/engineFiles'
import type { PageState } from '../lib/pdfEdit'
import { getPinned } from '../lib/pinnedFile'
import { PageList } from '../tools/pdf/PageList'

describe('the strip of pages in the PDF editor', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('fills up a few pages at a time (TECH-091)', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    vi.stubGlobal('matchMedia', () => ({
      matches: false,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }))
    const pages: PageState[] = Array.from({ length: 300 }, (_, i) => ({
      id: `p${i}`,
      sourceIndex: i,
      rotation: 0,
      annotations: [],
    }))
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const none = () => undefined
    const draw = (selectedId: string) =>
      root.render(
        createElement(PageList, {
          pages,
          selectedId,
          sourceOf: () => null,
          onSelect: none,
          onPlace: none,
          onRemove: none,
          onRotate: none,
          onDuplicate: none,
        }),
      )
    const count = () => host.querySelectorAll('.pdf-thumb').length

    act(() => draw('p0'))
    expect(count()).toBeGreaterThan(0)
    expect(count()).toBeLessThanOrEqual(50)
    // The page that is open is always there.
    act(() => draw('p120'))
    expect(host.querySelector('[data-active="true"]')?.getAttribute('aria-label')).toBe('Page 121')
    for (let i = 0; i < 20 && count() < 300; i += 1) await act(async () => new Promise((r) => setTimeout(r, 5)))
    expect(count()).toBe(300)
    await act(async () => root.unmount())
    host.remove()
  })
})

describe('models from other sites', () => {
  it('are kept by pinnedFile.ts alone, not a second time by the service worker (TECH-093)', () => {
    const files = [...Object.values(VOICE_FILES), ...Object.values(ENGLISH_WORDS).flat(), OBJECT_MODEL, PERSON_MODEL]
    const rules = pwaOptions.workbox!.runtimeCaching!
    expect(rules.length).toBeGreaterThan(0)
    for (const { urlPattern } of rules) {
      expect(urlPattern).toBeInstanceOf(RegExp)
      for (const { url } of files) expect((urlPattern as RegExp).test(url), url).toBe(false)
    }
  })

  it('are not kept a second time by the browser itself (TECH-093)', async () => {
    const asked = vi.fn(async (_url: string, _options?: RequestInit) => new Response('abc'))
    const kept = { match: async () => undefined, put: async () => undefined }
    const file = {
      url: 'https://far.test/model.onnx',
      bytes: 3,
      sha256: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    }
    vi.stubGlobal('fetch', asked)
    vi.stubGlobal('caches', { open: async () => kept })
    await getPinned(file, 'voice')
    expect(asked.mock.lastCall![1]).toMatchObject({ cache: 'no-store' })
    // Where BitKit may keep nothing, the browser's copy is better than none.
    vi.stubGlobal('caches', { open: () => Promise.reject(new Error('refused')) })
    await getPinned(file, 'voice')
    expect(asked.mock.lastCall![1]).toMatchObject({ cache: 'default' })
    vi.unstubAllGlobals()
  })
})
