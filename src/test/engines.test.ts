import { readFileSync, readdirSync, statSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { grantEngineConsent, hasEngineConsent, revokeEngineConsent } from '../lib/cdnConsent'
import { ENGINE_ASSETS, MEDIAPIPE, TESSERACT, dropOlder, engineUrl } from '../lib/engineAssets'
import { ENGLISH_WORDS, OBJECT_MODEL, PERSON_MODEL, VOICE_FILES } from '../lib/engineFiles'
import { ENGINES, engineStates, forgetEngine } from '../lib/engines'
import { OCR_BYTES } from '../lib/ocr'
import { getPinned } from '../lib/pinnedFile'

const root = process.cwd()

/** Just enough of the browser's Cache API. */
function fakeCaches() {
  const all = new Map<string, Map<string, Response>>()
  const key = (item: RequestInfo | URL) => (item instanceof Request ? item.url : String(item))
  const open = async (name: string) => {
    if (!all.has(name)) all.set(name, new Map())
    const files = all.get(name)!
    return {
      match: async (item: RequestInfo) => files.get(key(item))?.clone(),
      put: async (item: RequestInfo, response: Response) => void files.set(key(item), response),
      delete: async (item: RequestInfo) => files.delete(key(item)),
      keys: async () => [...files.keys()].map((url) => new Request(url)),
    }
  }
  return {
    open,
    keys: async () => [...all.keys()],
    delete: async (name: string) => all.delete(name),
    match: async (item: RequestInfo) => {
      for (const files of all.values()) if (files.has(key(item))) return files.get(key(item))!.clone()
      return undefined
    },
    has: async (name: string) => all.has(name),
  }
}

beforeEach(() => {
  localStorage.clear()
  for (const { id } of ENGINES) revokeEngineConsent(id)
  vi.stubGlobal('caches', fakeCaches())
})
afterEach(() => vi.unstubAllGlobals())

describe('one yes for each engine', () => {
  it('never lets one yes cover another engine', () => {
    for (const { id } of ENGINES) {
      expect(hasEngineConsent(id), id).toBe(false)
      grantEngineConsent(id)
      expect(ENGINES.filter((other) => hasEngineConsent(other.id)).map((other) => other.id)).toEqual([id])
      revokeEngineConsent(id)
    }
  })

  it('does not take the shared yes of an older version as one for every engine', () => {
    localStorage.setItem('bitkit-cdn-engines', '1')
    expect(ENGINES.some(({ id }) => hasEngineConsent(id))).toBe(false)
    grantEngineConsent('ocr')
    expect(localStorage.getItem('bitkit-cdn-engines')).toBeNull()
  })

  it('remembers the yes for this visit when the browser refuses to store it', () => {
    const refuse = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('denied')
    })
    grantEngineConsent('natural-voice')
    expect(hasEngineConsent('natural-voice')).toBe(true)
    refuse.mockRestore()
  })

  it('lists what is allowed or kept, and takes both back', async () => {
    expect(await engineStates()).toEqual([])
    const ocr = ENGINES.find(({ id }) => id === 'ocr')!
    const english = ENGINE_ASSETS.find(({ path }) => path.endsWith('eng.traineddata.gz'))!
    const cache = await caches.open('kit-tools')
    await cache.put(engineUrl(english), new Response('x'))
    await cache.put('https://localhost/assets/HomePage-abcdefgh.js', new Response('x'))
    grantEngineConsent('ocr')
    grantEngineConsent('cutout-person')
    expect((await engineStates()).map(({ engine, bytes }) => [engine.id, bytes])).toEqual([
      ['ocr', english.bytes],
      ['cutout-person', 0],
    ])
    await forgetEngine(ocr)
    expect((await engineStates()).map(({ engine }) => engine.id)).toEqual(['cutout-person'])
    expect(await cache.keys()).toHaveLength(1)
  })

  it('keeps the shared runtime until the last engine that needs it goes', async () => {
    const cache = await caches.open('kit-tools')
    const runtime = 'https://localhost/assets/ort-wasm-simd-threaded-abcdefgh.wasm'
    await cache.put(runtime, new Response('x'))
    grantEngineConsent('natural-voice')
    grantEngineConsent('cutout-object')
    await forgetEngine(ENGINES.find(({ id }) => id === 'natural-voice')!)
    expect(await cache.match(runtime)).toBeDefined()
    await forgetEngine(ENGINES.find(({ id }) => id === 'cutout-object')!)
    expect(await cache.match(runtime)).toBeUndefined()
  })
})

describe('engines served by BitKit', () => {
  it('match the installed packages, in version and in size', () => {
    const version = (name: string) =>
      (JSON.parse(readFileSync(join(root, 'node_modules', name, 'package.json'), 'utf8')) as { version: string })
        .version
    expect(TESSERACT).toBe(`tesseract-${version('tesseract.js')}`)
    expect(TESSERACT).toBe(`tesseract-${version('tesseract.js-core')}`)
    expect(MEDIAPIPE).toBe(`mediapipe-${version('@mediapipe/tasks-vision')}`)
    for (const { source, bytes } of ENGINE_ASSETS) {
      expect(statSync(join(root, 'node_modules', source)).size, source).toBe(bytes)
    }
  })

  it('needs about 7 MB for a first OCR', () => {
    expect(OCR_BYTES / 1e6).toBeGreaterThan(6.5)
    expect(OCR_BYTES / 1e6).toBeLessThan(7.1)
  })

  it('clears out earlier versions and nothing else', async () => {
    const cache = await caches.open('kit-tools')
    const at = (path: string) => `https://localhost/assets/${path}`
    const keep = [`engines/${TESSERACT}/worker.min.js`, 'engines/mediapipe-0.9.0/vision.js', 'Home-abcdefgh.js']
    for (const path of [...keep, 'engines/tesseract-6.1.2/worker.min.js']) await cache.put(at(path), new Response('x'))
    await dropOlder(TESSERACT)
    expect((await cache.keys()).map(({ url }) => url)).toEqual(keep.map(at))
  })
})

describe('files from other sites', () => {
  const files = [OBJECT_MODEL, PERSON_MODEL, ...Object.values(VOICE_FILES), ...Object.values(ENGLISH_WORDS).flat()]

  it('are pinned to one version and have a full hash', () => {
    for (const { url, bytes, sha256 } of files) {
      expect(sha256, url).toMatch(/^[0-9a-f]{64}$/)
      expect(bytes, url).toBeGreaterThan(1000)
      if (url.startsWith('https://storage.googleapis.com/')) expect(url).toMatch(/\/float16\/1\//)
      else expect(url).toMatch(/[@/][0-9a-f]{40}\//)
    }
  })

  it('no address in the code follows a moving version', () => {
    const walk = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const path = join(dir, entry.name)
        if (entry.isDirectory()) return entry.name === 'test' ? [] : walk(path)
        return /\.(?:ts|tsx)$/.test(entry.name) ? [path] : []
      })
    const moving =
      /https:\/\/(?:huggingface\.co\/\S+\/resolve\/(?![0-9a-f]{40}\/|\$\{)|cdn\.jsdelivr\.net\/(?:npm\/\S+?@(?!\d+\.\d+\.\d+)|gh\/\S+?@(?![0-9a-f]{40}))|storage\.googleapis\.com\/\S+\/latest\/)/
    const bad = walk(join(root, 'src')).filter((path) => moving.test(readFileSync(path, 'utf8')))
    expect(bad).toEqual([])
  })

  it('are refused when a single byte is different', async () => {
    const good = new TextEncoder().encode('the right model')
    const file = {
      url: 'https://models.example/a.onnx',
      bytes: good.length,
      sha256: createHash('sha256').update(good).digest('hex'),
    }
    const answer = (body: string) => vi.stubGlobal('fetch', async () => new Response(body))
    answer('the wrong model')
    await expect(getPinned(file, 'test')).rejects.toThrow(/not the expected/)
    answer('the right model')
    expect(new Uint8Array(await getPinned(file, 'test'))).toEqual(new Uint8Array(good))
  })
})
