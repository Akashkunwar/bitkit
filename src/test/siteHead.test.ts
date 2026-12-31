import { act, createElement, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { PageHead } from '../app/PageHead'
import { JOB_PAGES } from '../lib/jobPages'
import { SEARCH_TITLES } from '../lib/searchTitles'
import { SITE_PAGES } from '../lib/sitePages'
import { pageMeta } from '../lib/pageMeta'
import { writeHead } from '../lib/writeHead'
import { tools } from '../registry'

const PATHS = ['/', ...[...SITE_PAGES, ...tools, ...JOB_PAGES].map((page) => page.path)]

const link = () => document.head.querySelector('link[rel="canonical"]')
const content = (selector: string) => document.head.querySelector(selector)?.getAttribute('content')

afterEach(() => {
  document.head.innerHTML = ''
  document.title = ''
})

describe('what each address tells search engines', () => {
  it.each(['en', 'hi'] as const)('gives every address its own title and description (%s)', (language) => {
    const metas = PATHS.map((path) => pageMeta(path, language))
    expect(new Set(metas.map((meta) => meta.title)).size).toBe(PATHS.length)
    expect(new Set(metas.map((meta) => meta.description)).size).toBe(PATHS.length)
  })

  it('names each address as its own canonical one', () => {
    for (const path of PATHS) expect(pageMeta(path, 'en').canonical).toBe(path)
    expect(pageMeta('/json/', 'en').canonical).toBe('/json')
  })

  it('files each language under its own address, and names the other one', () => {
    expect(pageMeta('/json', 'hi').canonical).toBe('/hi/json')
    expect(pageMeta('/', 'hi').canonical).toBe('/hi')
    for (const language of ['en', 'hi'] as const) {
      expect(pageMeta('/json', language).alternates).toEqual([
        { language: 'en', path: '/json' },
        { language: 'hi', path: '/hi/json' },
      ])
    }
    expect(pageMeta('/share', 'hi').alternates).toEqual([])
  })

  it('has a picture of its own for each address and language', () => {
    const all = (['en', 'hi'] as const).flatMap((language) => PATHS.map((path) => pageMeta(path, language).image))
    expect(new Set(all).size).toBe(PATHS.length * 2)
    expect(pageMeta('/no-such-tool', 'en').image).toBe('/og.png')
  })

  it('keeps titles and descriptions short enough to be shown whole', () => {
    for (const path of PATHS) {
      const { title, description } = pageMeta(path, 'en')
      expect(title.length, title).toBeLessThanOrEqual(65)
      expect(description.length, description).toBeLessThanOrEqual(158)
      expect(description.length, description).toBeGreaterThan(50)
    }
  })

  it('titles tools by what people search for', () => {
    expect(pageMeta('/pdf-to-images', 'en').title).toBe('PDF to JPG and PNG converter | BitKit')
    const ids = new Set(tools.map((tool) => tool.id))
    expect(Object.keys(SEARCH_TITLES).filter((id) => !ids.has(id))).toEqual([])
  })

  it('keeps unknown addresses and the share page out of search results', () => {
    expect(pageMeta('/no-such-tool', 'en')).toMatchObject({ title: 'Page not found | BitKit', canonical: null })
    expect(pageMeta('/share', 'en').canonical).toBeNull()
  })
})

describe('writeHead', () => {
  it('replaces the last page’s tags and does not pile them up', () => {
    writeHead(pageMeta('/json', 'en'), 'en')
    writeHead(pageMeta('/diff', 'en'), 'en')
    expect(document.head.querySelectorAll('link[rel="canonical"]')).toHaveLength(1)
    expect(new URL(link()?.getAttribute('href') ?? '').pathname).toBe('/diff')
    expect(content('meta[property="og:title"]')).toBe(pageMeta('/diff', 'en').title)
    expect(content('meta[name="robots"]')).toBeUndefined()
  })

  it('gives link previews whole addresses, and the size and words of the picture', () => {
    writeHead(pageMeta('/json', 'hi'), 'hi')
    const image = new URL(content('meta[property="og:image"]') ?? '')
    expect(image.pathname).toBe('/og/hi/json.png')
    expect(new URL(content('meta[property="og:url"]') ?? '').pathname).toBe('/hi/json')
    expect(content('meta[property="og:image:width"]')).toBe('1200')
    expect(content('meta[property="og:image:height"]')).toBe('630')
    expect(content('meta[property="og:image:alt"]')).toBe(pageMeta('/json', 'hi').title)
    expect(content('meta[property="og:locale"]')).toBe('hi_IN')
  })

  it('links the two languages of a page, and only those', () => {
    writeHead(pageMeta('/json', 'en'), 'en')
    writeHead(pageMeta('/diff', 'hi'), 'hi')
    const links = [...document.head.querySelectorAll<HTMLLinkElement>('link[rel="alternate"]')]
    expect(links.map((node) => [node.hreflang, new URL(node.href).pathname])).toEqual([
      ['en', '/diff'],
      ['hi', '/hi/diff'],
      ['x-default', '/diff'],
    ])
    writeHead(pageMeta('/no-such-tool', 'en'), 'en')
    expect(document.head.querySelector('link[rel="alternate"]')).toBeNull()
  })

  it('drops the facts for search engines once another page is on screen', () => {
    const data = document.createElement('script')
    data.type = 'application/ld+json'
    data.dataset.page = '/json'
    document.head.append(data)
    writeHead(pageMeta('/json', 'en'), 'en')
    expect(data.isConnected).toBe(true)
    writeHead(pageMeta('/diff', 'en'), 'en')
    expect(data.isConnected).toBe(false)
  })

  it('marks a missing page as not for search, and clears the mark afterwards', () => {
    writeHead(pageMeta('/no-such-tool', 'en'), 'en')
    expect(content('meta[name="robots"]')).toBe('noindex')
    expect(link()).toBeNull()
    writeHead(pageMeta('/json', 'en'), 'en')
    expect(content('meta[name="robots"]')).toBeUndefined()
    expect(link()).not.toBeNull()
  })
})

describe('PageHead', () => {
  /** Like Timers and Live clock: takes over the title, and puts back the one it found. */
  function Borrower() {
    useEffect(() => {
      const found = document.title
      document.title = '04:59'
      return () => {
        document.title = found
      }
    }, [])
    return null
  }

  it('sets the right title after leaving a page that borrowed it', async () => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
    const root = createRoot(document.createElement('div'))
    const show = (pathname: string) =>
      act(async () =>
        root.render(
          createElement(
            'div',
            null,
            createElement(PageHead, { pathname }),
            pathname === '/live' ? createElement(Borrower) : null,
          ),
        ),
      )
    await show('/')
    expect(document.title).toBe(pageMeta('/', 'en').title)
    await show('/live')
    expect(document.title).toBe('04:59')
    await show('/json')
    expect(document.title).toBe(pageMeta('/json', 'en').title)
    await act(async () => root.unmount())
  })
})
