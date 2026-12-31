import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { toolSources } from '../../scripts/offline-files'
import { Privacy } from '../app/Privacy'
import {
  CHECK_NOTE,
  CHECK_STEPS,
  CONTACT,
  COUNT_NOTE,
  EXPERT_NOTE,
  HOSTING,
  NEVER_ASKED,
  PERMISSIONS,
  PRIVACY_UPDATED,
} from '../content/privacy'
import { I18nContext, makeTranslator, type Language } from '../lib/i18n'
import { countOutside, outsideHost } from '../lib/outsideRequests'
import { getTool } from '../registry'

const root = process.cwd()
const HINDI = /[ऀ-ॿ]/

function files(dir: string): string[] {
  return readdirSync(join(root, dir), { withFileTypes: true }).flatMap((entry) => {
    const path = `${dir}/${entry.name}`
    if (entry.isDirectory()) return entry.name === 'test' ? [] : files(path)
    return /\.tsx?$/.test(entry.name) && !entry.name.endsWith('.d.ts') ? [path] : []
  })
}

const code = files('src')
  .filter((file) => !/^src\/(?:content|types)\//.test(file))
  .map((file) => ({ file, text: readFileSync(join(root, file), 'utf8') }))

/** Tool ids by the file their page is in, and by the folder when that belongs to one tool. */
const pages = Object.entries(toolSources(root))
/** Parts that several tools share, and how a page shows that it uses one. */
const SHARED: Record<string, RegExp> = { 'src/tools/games/LivePanel.tsx': /<BoardPanel\b/ }
function toolsOf(file: string): string[] {
  if (SHARED[file]) {
    return pages.filter(([, source]) => SHARED[file].test(readFileSync(join(root, source), 'utf8'))).map(([id]) => id)
  }
  const exact = pages.filter(([, source]) => source === file).map(([id]) => id)
  if (exact.length) return exact
  return pages.filter(([, source]) => dirname(source) === dirname(file)).map(([id]) => id)
}

/** How a tool shows, in its own code, that it asks for each thing. */
const ASKS: Record<string, RegExp> = {
  camera:
    /openCapture\(|useQrCamera\(|getUserMedia\(\{[^)]*video: (?!false)|device === 'camera'|<DropZone[^>]*\scamera(?=\s|\/|=\{true)/,
  microphone: /getUserMedia\(\{[^)]*audio: (?!false)|startDictation\(|microphone: (?!false|boolean)/,
  screen: /getDisplayMedia/,
  motion: /'device(?:orientation|motion)'/,
  folder: /<FolderBatch|pickDirectory\(|showDirectoryPicker\?*\.*\(/,
  eyedropper: /EyeDropper\(?\)?\.?/,
  clipboard: /filesFromPaste\(|clipboard\.read(?:Text)?\(/,
  storage: /requestPersistence\(|<KeepNotice/,
  notifications: /Notification\.requestPermission/,
}

const page = (language: Language) => {
  const value = { language, t: makeTranslator(language), setLanguage: () => undefined }
  const html = renderToStaticMarkup(
    createElement(MemoryRouter, null, createElement(I18nContext.Provider, { value }, createElement(Privacy))),
  )
  return new DOMParser().parseFromString(html, 'text/html')
}

describe('what tools may ask for', () => {
  it.each(PERMISSIONS.map((permission) => [permission.id, permission] as const))(
    'names every tool that asks for: %s',
    (id, { tools }) => {
      for (const toolId of tools) expect(getTool(toolId), toolId).toBeDefined()
      const asking = code
        .filter(({ file, text }) => file.startsWith('src/tools/') && ASKS[id].test(text))
        .flatMap(({ file }) => {
          const owners = toolsOf(file)
          if (SHARED[file]) expect(owners, `${file} is used`).not.toHaveLength(0)
          else expect(owners, `${file} belongs to one tool`).toHaveLength(1)
          return owners
        })
      expect([...new Set(asking)].sort()).toEqual([...tools].sort())
    },
  )

  it('is right that some things are never asked for', () => {
    expect(NEVER_ASKED.en).toMatch(/location.*contacts.*Bluetooth.*USB/)
    const asks = /navigator\.(?:geolocation|contacts|bluetooth|usb|serial|hid)/
    expect(code.filter(({ text }) => asks.test(text)).map(({ file }) => file)).toEqual([])
  })

  it('is right that BitKit sets no cookie', () => {
    expect(code.filter(({ text }) => /document\.cookie\s*=/.test(text)).map(({ file }) => file)).toEqual([])
  })
})

describe('the privacy page', () => {
  it('has a date, the host, a contact and the check in both languages', () => {
    expect(PRIVACY_UPDATED).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    for (const language of ['en', 'hi'] as const) {
      const body = page(language).body
      expect(body.querySelector(`time[datetime="${PRIVACY_UPDATED}"]`)).not.toBeNull()
      for (const id of ['check', 'permissions', 'outside-connections', 'hosting', 'contact'])
        expect(body.querySelector(`#${id}`), id).not.toBeNull()
      expect(body.textContent).toContain('Cloudflare')
      expect(body.querySelector('a[href$="/issues"]')).not.toBeNull()
      expect(body.querySelectorAll('.privacy-steps li')).toHaveLength(3)
    }
  })

  it('shows no English sentence in Hindi', () => {
    const lines = [...page('hi').body.querySelectorAll('h1, h2, h3, h4, p, dt, dd, li, a')]
      .filter((element) => !element.querySelector('p, dl, ul, li'))
      .map((element) => element.textContent?.trim() ?? '')
      .filter((text) => /[a-z]{3,}/.test(text) && !HINDI.test(text))
      // Names of hosts and companies stay as they are.
      .filter((text) => !/^[\w.-]+\.\w+ \([\w ]+\)$/.test(text))
    expect(lines).toEqual([])
    for (const copy of [...CHECK_STEPS, CHECK_NOTE, COUNT_NOTE, EXPERT_NOTE, ...HOSTING, ...CONTACT, NEVER_ASKED])
      expect(copy.hi).toMatch(HINDI)
  })
})

describe('the count of outside requests', () => {
  const own = 'https://bitkit.example'

  it('leaves out our own files and data that never leaves', () => {
    for (const address of [
      `${own}/assets/a.js`,
      'data:image/png;base64,AA',
      `blob:${own}/1`,
      'about:blank',
      'http://[',
    ])
      expect(outsideHost(address, own), address).toBeNull()
  })

  it('counts every other site, also on another port or in plain http', () => {
    const count = countOutside(
      [`${own}/x`, 'https://a.test/1', 'https://a.test/2', 'http://b.test/', `${own}:8443/x`],
      own,
    )
    expect(count).toEqual({
      known: true,
      outside: 4,
      hosts: [
        { host: 'a.test', count: 2 },
        { host: 'b.test', count: 1 },
        { host: 'bitkit.example:8443', count: 1 },
      ],
    })
  })
})
