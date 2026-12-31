import { afterEach, describe, expect, it, vi } from 'vitest'
import { shellFiles } from '../../scripts/offline-files'
import { pwaOptions, TOOL_CACHE } from '../../scripts/pwa-options'
import { applyUpdate } from '../lib/appUpdate'

function fakeContainer(waiting: { postMessage: (message: unknown) => void } | null) {
  const target = new EventTarget()
  return {
    getRegistration: () => Promise.resolve({ waiting } as unknown as ServiceWorkerRegistration),
    addEventListener: target.addEventListener.bind(target) as ServiceWorkerContainer['addEventListener'],
    takeOver: () => target.dispatchEvent(new Event('controllerchange')),
  }
}

afterEach(() => vi.useRealTimers())

describe('applyUpdate', () => {
  it('lets the new version in, and reloads once when it is in charge', async () => {
    vi.useFakeTimers()
    const reload = vi.fn()
    const postMessage = vi.fn()
    const container = fakeContainer({ postMessage })
    await applyUpdate({ container, reload })
    expect(postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' })
    expect(reload).not.toHaveBeenCalled()

    container.takeOver()
    container.takeOver()
    vi.advanceTimersByTime(10_000)
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('reloads anyway if the new version never takes over', async () => {
    vi.useFakeTimers()
    const reload = vi.fn()
    await applyUpdate({ container: fakeContainer({ postMessage: vi.fn() }), reload, patience: 100 })
    vi.advanceTimersByTime(100)
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('just reloads when another tab has already let it in', async () => {
    const reload = vi.fn()
    await applyUpdate({ container: fakeContainer(null), reload })
    expect(reload).toHaveBeenCalledTimes(1)
  })
})

describe('service worker settings', () => {
  const workbox = pwaOptions.workbox ?? {}

  it('never reloads an open tab by itself', () => {
    expect(pwaOptions.registerType).toBe('prompt')
    expect(workbox.skipWaiting).toBeFalsy()
  })

  it('stores only the frame of the app on a first visit, not the tools', async () => {
    shellFiles.clear()
    for (const url of ['assets/index-1.js', 'app-shell.html', 'offline-files.json']) shellFiles.add(url)
    const entry = (url: string) => ({ url, revision: null, size: 1 })
    const built = ['assets/index-1.js', 'assets/JsonTool-1.js', 'app-shell.html', 'offline-files.json', 'favicon.svg']
    const [transform] = workbox.manifestTransforms ?? []
    const { manifest } = await transform(built.map(entry))
    shellFiles.clear()
    expect(manifest.map(({ url }) => url)).toEqual(built.filter((url) => !url.includes('JsonTool')))
  })

  it('keeps every kind of file under /assets once it has been used', () => {
    const rule = workbox.runtimeCaching?.find((entry) => entry.options?.cacheName === TOOL_CACHE)
    const pattern = rule?.urlPattern as RegExp
    for (const file of [
      'a.js',
      'pdf.worker.min-x.mjs',
      'a.wasm',
      'a.css',
      'pdfjs-6/cmaps/UniJIS-UTF16-H.bcmap',
      'engines/eng.gz',
    ]) {
      expect(pattern.test(`https://bitkit.example/assets/${file}`), file).toBe(true)
    }
  })

  it('answers pages offline from the empty shell, and leaves files alone', () => {
    expect(workbox.navigateFallback).toBe('/app-shell.html')
    expect(workbox.globPatterns).toContain('app-shell.html')
    const denied = (address: string) => (workbox.navigateFallbackDenylist ?? []).some((rule) => rule.test(address))
    expect(['/robots.txt', '/sitemap.xml', '/share-target'].map(denied)).toEqual([true, true, true])
    expect(['/', '/json', '/json?q=1.5', '/no-such-tool'].map(denied)).toEqual([false, false, false, false])
  })
})
