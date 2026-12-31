import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { Privacy } from '../app/Privacy'
import { I18nContext, makeTranslator, type Language } from '../lib/i18n'
import { OUTSIDE_CONNECTIONS, OUTSIDE_HOSTS } from '../lib/outsideConnections'
import { offlinePolicy } from '../lib/safeFrame'
import { getTool } from '../registry'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')

/**
 * Addresses BitKit never requests itself: names of formats, and links that a
 * visitor builds or presses. The page covers the links under "Links you open".
 */
const TEXT_ONLY = new Set([
  'cdnbbsr.s3waas.gov.in',
  'citationstyles.org',
  'creativecommons.org',
  'docs.citationstyles.org',
  'ibpsreg.ibps.in',
  'json-schema.org',
  'maps.google.com',
  'schema.org',
  'ssc.gov.in',
  'tin.tin.proteantech.in',
  'upsconline.nic.in',
  'wa.me',
  'www.cloudflare.com',
  'www.facebook.com',
  'www.youtube.com',
  'x.com',
])

const EXAMPLE_HOST = /(?:^|\.)(?:example\.(?:com|net|org|edu)|example|invalid|test|localhost)$/

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return entry.name === 'test' ? [] : sourceFiles(path)
    return /\.(?:ts|tsx|js|mjs|css|html)$/.test(entry.name) ? [path] : []
  })
}

/** Hosts of the addresses written in a file. Plain http is left out: here those are only names of formats. */
function hostsIn(text: string): string[] {
  return [...text.matchAll(/(?:(?:https|wss?):\/\/|\b(?:stuns?|turns?):)((?:[a-z0-9-]+\.)+[a-z]{2,})/gi)].map((match) =>
    match[1].toLowerCase(),
  )
}

/** Hosts in the service worker's cache rules, where the dots are escaped. */
function hostsInRules(text: string): string[] {
  return [...text.matchAll(/(?:[a-z0-9-]+\\\.)+(?:com|net|org|co|io|dev|app)\b/gi)].map((match) =>
    match[0].replaceAll('\\', '').toLowerCase(),
  )
}

const listed = new Set(OUTSIDE_HOSTS.map((item) => item.host))

function page(language: Language): string {
  const value = { language, t: makeTranslator(language), setLanguage: () => undefined }
  const html = renderToStaticMarkup(
    createElement(MemoryRouter, null, createElement(I18nContext.Provider, { value }, createElement(Privacy))),
  )
  return new DOMParser().parseFromString(html, 'text/html').body.textContent ?? ''
}

describe('the privacy page names every outside connection', () => {
  it('shows each host in both languages', () => {
    for (const language of ['en', 'hi'] as const) {
      const text = page(language)
      for (const host of ['cdn.jsdelivr.net', 'storage.googleapis.com', 'huggingface.co', 'github.com', ...listed])
        expect(text.includes(host), `${language}: ${host}`).toBe(true)
    }
  })

  it('says that dictation can send sound to the browser maker', () => {
    const text = page('en')
    expect(text).toMatch(/speech to text/i)
    expect(text).toContain('the sound from your microphone')
    expect(text).toContain('Google for Chrome')
    expect(page('hi')).toContain('आपके माइक्रोफ़ोन की आवाज़')
  })

  it('says who, what and when for every entry, in both languages', () => {
    const items = OUTSIDE_CONNECTIONS.flatMap((group) => group.items)
    expect(new Set(items.map((item) => item.id)).size).toBe(items.length)
    for (const item of items) {
      if (item.toolId) expect(getTool(item.toolId), `${item.id} points at a tool that exists`).toBeDefined()
      else expect(item.name, item.id).toBeDefined()
      expect(item.hosts.length > 0 || Boolean(item.who), `${item.id} says who`).toBe(true)
      for (const copy of [item.receives, item.when, item.name, item.who, item.note]) {
        if (!copy) continue
        expect(copy.en.trim(), item.id).not.toBe('')
        expect(copy.hi, item.id).toMatch(/[\u0900-\u097f]/)
      }
    }
  })

  it('has no address in the code that is missing from the list', () => {
    const files = [
      ...sourceFiles(join(root, 'src')),
      ...sourceFiles(join(root, 'public')),
      ...sourceFiles(join(root, 'extension')),
      join(root, 'index.html'),
    ]
    expect(files.length).toBeGreaterThan(300)
    const missing = files
      .filter((file) => !file.endsWith('outsideConnections.ts'))
      .flatMap((file) =>
        hostsIn(readFileSync(file, 'utf8'))
          .filter((host) => !listed.has(host) && !TEXT_ONLY.has(host) && !EXAMPLE_HOST.test(host))
          .map((host) => `${relative(root, file)}: ${host}`),
      )
    expect(
      [...new Set(missing)],
      'If the browser contacts this host, add it to src/lib/outsideConnections.ts so the privacy page names it. If it is only text, add it to TEXT_ONLY in this test.',
    ).toEqual([])
  })

  it('lists every host the service worker keeps files from', () => {
    expect(hostsInRules(String.raw`/^https:\/\/(?:a\.b\.com|c\.co)\//`)).toEqual(['a.b.com', 'c.co'])
    const files = [
      'vite.config.ts',
      ...readdirSync(join(root, 'scripts'), { withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => join('scripts', entry.name)),
    ]
    const rules = files
      .map((file) => readFileSync(join(root, file), 'utf8'))
      .filter((text) => text.includes('urlPattern'))
    expect(rules.length, 'The cache rules have moved: look for them in their new file.').toBeGreaterThan(0)
    expect(rules.flatMap(hostsInRules).filter((host) => !listed.has(host))).toEqual([])
  })

  it('spots every kind of address', () => {
    expect(hostsIn("fetch('https://a.b.com/x'), new WebSocket('ws://c.io'), { urls: 'stun:stun.d.net:3478' }")).toEqual(
      ['a.b.com', 'c.io', 'stun.d.net'],
    )
  })

  it('does not promise less than the HTML preview really loads', () => {
    const preview = OUTSIDE_CONNECTIONS.flatMap((group) => group.items).find((item) => item.id === 'html-preview')!
    expect(preview.who!.en).toMatch(/Any address/)
    // What may come from outside is set by the policy in the preview, and only after the visitor asks.
    expect(offlinePolicy()).not.toContain('http')
    const open = offlinePolicy({ remote: true })
      .split('; ')
      .filter((rule) => rule.includes('https:'))
      .map((rule) => rule.split(' ')[0])
    expect(open).toEqual(['img-src', 'font-src', 'style-src'])
    expect(preview.who!.en).toMatch(/picture, font or style/)
    expect(preview.when.en).toMatch(/after you press/)
  })

  it('drops a host once the code stops using it', () => {
    // The site's own address is set in scripts/site.mjs and put into the pages by the build.
    const code = [...sourceFiles(join(root, 'src')), ...sourceFiles(join(root, 'scripts')), join(root, 'index.html')]
      .filter((file) => !file.endsWith('outsideConnections.ts'))
      .map((file) => readFileSync(file, 'utf8'))
      .join('\n')
    const used = new Set(hostsIn(code))
    const stale = OUTSIDE_HOSTS.filter((item) => !item.redirect && !used.has(item.host)).map((item) => item.host)
    expect(stale, 'Remove these from src/lib/outsideConnections.ts: no code names them any more.').toEqual([])
  })

  it('names the same hosts in the privacy document', () => {
    const doc = readFileSync(join(root, 'docs/PRIVACY_AND_LIMITATIONS.md'), 'utf8')
    expect([...listed].filter((host) => !doc.includes(host))).toEqual([])
  })
})
