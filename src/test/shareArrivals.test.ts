import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { firefoxManifest } from '../../scripts/pack-extension.mjs'
import { pwaOptions } from '../../scripts/pwa-options'
import { fileKind } from '../lib/handoff'
import { readParcel } from '../lib/shareInbox'
import { tools } from '../registry'

const root = process.cwd()
const read = (path: string) => readFileSync(join(root, path), 'utf8')
const manifest = JSON.parse(read('extension/manifest.json'))

describe('a file opened from the system', () => {
  const app = pwaOptions.manifest as {
    share_target: { params: { files: { accept: string[] }[] } }
    file_handlers: { accept: Record<string, string[]> }[]
  }

  it.each(['.docx', '.xlsx', '.pptx', '.zip'])('takes %s from the share menu and from "Open with"', (ending) => {
    expect(app.share_target.params.files[0].accept).toContain(ending)
    expect(Object.values(app.file_handlers[0].accept).flat()).toContain(ending)
  })

  it('takes sound and video', () => {
    expect(app.share_target.params.files[0].accept).toEqual(expect.arrayContaining(['audio/*', 'video/*']))
    const endings = Object.values(app.file_handlers[0].accept).flat()
    expect(endings).toEqual(expect.arrayContaining(['.mp3', '.m4a', '.mp4', '.mov']))
  })

  it('offers only kinds of file some tool can open', () => {
    const endings = Object.values(app.file_handlers[0].accept).flat()
    const useless = endings.filter((ending) => {
      const kind = fileKind(new File(['x'], `a${ending}`))
      return !kind || !tools.some((tool) => tool.accepts?.includes(kind))
    })
    expect(useless).toEqual([])
  })
})

describe('the share menu without BitKit to answer it', () => {
  /** Runs public/share-handler.js as a service worker would. */
  function handler(cache: { put: (...entry: unknown[]) => Promise<void> }) {
    let listen: (event: unknown) => void = () => undefined
    const fetched = vi.fn()
    const Answer = Object.assign(function Response() {}, {
      redirect: (to: string, status: number) => ({ to, status }),
    })
    const scope = {
      self: { addEventListener: (_: string, fn: typeof listen) => (listen = fn) },
      caches: { delete: async () => true, open: async () => cache },
      fetch: fetched,
      Response: Answer,
    }
    new Function(...Object.keys(scope), read('public/share-handler.js'))(...Object.values(scope))
    const ask = async (method: string, form: () => Promise<FormData>) => {
      let answer: Promise<{ to: string; status: number }> | undefined
      listen({
        request: { method, url: 'https://bitkit.example/share-target', formData: form },
        respondWith: (value: typeof answer) => (answer = value),
      })
      return answer
    }
    return { ask, fetched }
  }

  const form = async () => {
    const data = new FormData()
    data.append('media', new File(['x'], 'a.pdf'))
    return data
  }

  it('answers on the device, and never passes the file on', async () => {
    const { ask, fetched } = handler({ put: async () => undefined })
    expect(await ask('POST', form)).toEqual({ to: '/share', status: 303 })
    expect(fetched).not.toHaveBeenCalled()
  })

  it('does not fall back to the network when storage is full or the form is broken', async () => {
    const full = handler({ put: () => Promise.reject(new Error('QuotaExceededError')) })
    expect(await full.ask('POST', form)).toEqual({ to: '/share?arrived=full', status: 303 })
    expect(await full.ask('POST', () => Promise.reject(new Error('broken')))).toMatchObject({ status: 303 })
    expect(full.fetched).not.toHaveBeenCalled()
  })

  it('keeps the words of a share without a file', async () => {
    const kept: unknown[] = []
    const { ask } = handler({ put: async (...entry: unknown[]) => void kept.push(entry[0]) })
    const words = async () => {
      const data = new FormData()
      data.append('text', 'Look at this')
      data.append('url', 'https://example.com/a')
      data.append('media', new File([], ''))
      return data
    }
    expect(await ask('POST', words)).toEqual({ to: '/share', status: 303 })
    expect(kept).toEqual(['text'])
  })

  it('leaves other requests alone', async () => {
    expect(await handler({ put: async () => undefined }).ask('GET', form)).toBeUndefined()
  })

  it('sends a post that reached the host to a page that explains it, with nothing kept', () => {
    expect(read('scripts/prerender.ts')).toContain('/share-target /share?arrived=no 303')
    const vercel = JSON.parse(read('vercel.json')) as { redirects: { source: string; statusCode?: number }[] }
    expect(vercel.redirects).toContainEqual(expect.objectContaining({ source: '/share-target', statusCode: 303 }))
    expect(read('docs/PRIVACY_AND_LIMITATIONS.md')).toMatch(/share menu/i)
  })
})

describe('a parcel from the extension', () => {
  it('reads text, a file and the chosen tool', () => {
    expect(readParcel({ source: 'bitkit-extension', id: '1', text: 'hello', to: 'qr', file: null })).toEqual({
      id: '1',
      failed: false,
      shared: { files: [], text: 'hello', to: 'qr' },
    })
    const parcel = readParcel({ source: 'bitkit-extension', id: '2', file: new Blob(['x']), name: 'a.pdf' })
    expect(parcel && !parcel.failed && parcel.shared.files[0].name).toBe('a.pdf')
  })

  it('ignores messages from anything else, and empty ones', () => {
    for (const data of [null, 'text', { source: 'other', id: '1', text: 'x' }, { source: 'bitkit-extension', id: '' }])
      expect(readParcel(data)).toBeNull()
    expect(readParcel({ source: 'bitkit-extension', id: '1', text: '  ' })).toBeNull()
  })

  it('passes on that a file could not be fetched', () => {
    expect(readParcel({ source: 'bitkit-extension', id: 'failed', failed: true })).toEqual({
      id: 'failed',
      failed: true,
    })
  })
})

describe('the browser extension', () => {
  it('can reach BitKit and nothing else until it is asked to', () => {
    expect(manifest.host_permissions).toEqual(['https://bitkit.pages.dev/*'])
    expect(manifest.content_scripts).toBeUndefined()
    expect(manifest.permissions).toEqual(['activeTab', 'contextMenus', 'scripting', 'storage'])
    expect(JSON.stringify(manifest)).not.toContain('<all_urls>')
  })

  it('has every file its manifest names, in both languages', () => {
    const files = [
      ...Object.values(manifest.icons as Record<string, string>),
      manifest.background.service_worker,
      manifest.options_ui.page,
      manifest.action.default_popup,
    ]
    expect(files.filter((file) => !existsSync(join(root, 'extension', file)))).toEqual([])
    const [en, hi] = ['en', 'hi'].map((code) => JSON.parse(read(`extension/_locales/${code}/messages.json`)))
    expect(Object.keys(hi).sort()).toEqual(Object.keys(en).sort())
    const used = [...JSON.stringify(manifest).matchAll(/__MSG_(\w+)__/g)].map((match) => match[1])
    expect(used.filter((key) => !en[key])).toEqual([])
    expect(en.description.message.length).toBeLessThanOrEqual(132)
    expect(hi.description.message.length).toBeLessThanOrEqual(132)
  })

  it('knows every tool. Run `npm run extension` when this fails', () => {
    const listed = new Set(
      (JSON.parse(read('extension/tools.json')).tools as { path: string }[]).map(({ path }) => path),
    )
    expect(tools.filter((tool) => !listed.has(tool.path)).map((tool) => tool.id)).toEqual([])
  })

  it('tells Firefox what it needs to know', () => {
    const firefox = firefoxManifest(manifest)
    expect(firefox.background).toEqual({ scripts: ['shared.js', 'background.js'] })
    expect(firefox.minimum_chrome_version).toBeUndefined()
    expect(firefox.browser_specific_settings.gecko.data_collection_permissions).toEqual({ required: ['none'] })
  })
})
