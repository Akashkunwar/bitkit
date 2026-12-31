import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { sitePaths, toolPaths } from '../../scripts/tool-paths.mjs'
import { MOVED } from '../catalog/moved'
import { TOOL_HELP } from '../content/toolHelp'
import { SITE_PAGES } from '../lib/sitePages'
import { JOB_PAGES, jobText } from '../lib/jobPages'
import { toolText } from '../lib/hiTools'
import { helpFiles, pageHelp } from '../prerender/help'
import { APP_SHELL_FILE, renderSite, shareCards } from '../prerender/render'
import { tools } from '../registry'

const root = resolve(__dirname, '../..')
const read = (file: string) => readFileSync(resolve(root, file), 'utf8')

const SITE = 'https://bitkit.example'
const files = new Map(renderSite(read('index.html'), SITE).map(({ file, html }) => [file, html]))

function page(file: string): Document {
  const html = files.get(file)
  if (html === undefined) throw new Error(`${file} was not written.`)
  return new DOMParser().parseFromString(html, 'text/html')
}

const canonical = (doc: Document) => doc.querySelector('link[rel="canonical"]')?.getAttribute('href')

describe('static pages', () => {
  it('has a file for every address the app routes', () => {
    const routed = [...read('src/App.tsx').matchAll(/path="(\/[^"*:]*)"/g)].map((match) => match[1])
    expect(routed).toContain('/privacy')
    for (const path of [...routed, ...tools.map((tool) => tool.path)]) {
      expect(files.has(path === '/' ? 'index.html' : `${path.slice(1)}.html`), path).toBe(true)
    }
  })

  it('has no file for an address that has moved', () => {
    for (const from of Object.keys(MOVED)) expect(files.has(`${from.slice(1)}.html`), from).toBe(false)
  })

  // Read as text: parsing two hundred pages into documents takes many seconds.
  it('gives every tool a heading, its description, steps and links to other tools', () => {
    const escaped = (value: string) => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;')
    for (const tool of tools) {
      const html = files.get(`${tool.path.slice(1)}.html`) ?? ''
      expect(
        [...html.matchAll(/<h1[^>]*>(.*?)<\/h1>/g)].map((match) => match[1]),
        tool.id,
      ).toEqual([escaped(tool.title)])
      expect(html, tool.id).toContain(`<link rel="canonical" href="${SITE}${tool.path}" />`)
      expect(html, tool.id).toContain(escaped(tool.blurb))
      const [, steps = ''] = html.match(/<ol>(.*?)<\/ol>/) ?? []
      expect(steps.split('<li>').length - 1, tool.id).toBeGreaterThanOrEqual(2)
      const [, related = ''] = html.match(/<h2>Related tools<\/h2><ul>(.*?)<\/ul>/) ?? []
      const links = [...related.matchAll(/href="([^"]+)"/g)].map((match) => match[1])
      expect(links.length, tool.id).toBeGreaterThanOrEqual(1)
      expect(links, tool.id).not.toContain(tool.path)
    }
  })

  it('links the home page to every tool', () => {
    const links = new Set([...page('index.html').querySelectorAll('a')].map((node) => node.getAttribute('href')))
    expect(tools.filter((tool) => !links.has(tool.path)).map((tool) => tool.path)).toEqual([])
  })

  it('keeps the not-found page out of search results', () => {
    const doc = page('404.html')
    expect(doc.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex')
    expect(canonical(doc)).toBeUndefined()
  })

  it('leaves the offline page empty, so it never shows another page’s text', () => {
    expect(page(APP_SHELL_FILE).querySelector('#root h1')).toBeNull()
    expect(page(APP_SHELL_FILE).querySelector('script[type="module"]')).not.toBeNull()
  })

  it('does not use the class the browser tests wait for as proof the app has started', () => {
    for (const [file, html] of files) {
      expect(html.match(/class="(?:[^"]* )?(?:tool-hero|hero|live-stage)[ "]/), file).toBeNull()
    }
  })

  it('stops the build when index.html has lost its markers', () => {
    expect(() => renderSite('<html></html>', SITE)).toThrow(/page-head/)
  })
})

describe('pages in Hindi', () => {
  it('has one for every page in English, linked both ways', () => {
    const english = [...files.keys()].filter(
      (file) => !/^hi[./]/.test(file) && ![APP_SHELL_FILE, 'share.html'].includes(file),
    )
    expect(english.length).toBeGreaterThan(250)
    for (const file of english) {
      const hindi = files.get(file === 'index.html' ? 'hi.html' : `hi/${file}`)
      expect(hindi, file).toContain('<html lang="hi">')
      // Kept out of search results, like the calculators in frames on other sites.
      if (['404.html', 'my-tools.html', 'recent-results.html'].includes(file) || file.startsWith('embed/')) {
        expect(hindi, file).toContain('content="noindex"')
        continue
      }
      const path = file === 'index.html' ? '' : `/${file.replace('.html', '')}`
      const pair = [
        `<link rel="alternate" hreflang="en" href="${SITE}${path || '/'}" />`,
        `<link rel="alternate" hreflang="hi" href="${SITE}/hi${path}" />`,
        `<link rel="alternate" hreflang="x-default" href="${SITE}${path || '/'}" />`,
      ]
      for (const tag of pair) {
        expect(hindi, file).toContain(tag)
        expect(files.get(file), file).toContain(tag)
      }
    }
  })

  it('keeps a reader of Hindi on Hindi pages', () => {
    const doc = page('hi/json.html')
    expect(canonical(doc)).toBe(`${SITE}/hi/json`)
    expect(doc.querySelector('h1')?.textContent).toBe(
      toolText(
        'hi',
        tools.find((tool) => tool.id === 'json')!,
      ).title,
    )
    const inside = [...doc.querySelectorAll('#root a')].map((node) => node.getAttribute('href') ?? '')
    expect(inside.length).toBeGreaterThan(5)
    expect(inside.filter((href) => href.startsWith('/') && !/^\/hi(?:\/|$)/.test(href))).toEqual([])
  })
})

describe('facts for search engines', () => {
  type Node = Record<string, unknown> & { '@type': string | string[] }
  const graph = (file: string): Node[] => {
    const text = page(file).querySelector('script[type="application/ld+json"]')?.textContent ?? '{}'
    const data = JSON.parse(text) as { '@graph'?: Node[] }
    return data['@graph'] ?? []
  }

  it('describes a tool, its place on the site and its questions, as the page shows them', () => {
    for (const [file, url] of [
      ['heic-to-jpg.html', `${SITE}/heic-to-jpg`],
      ['hi/heic-to-jpg.html', `${SITE}/hi/heic-to-jpg`],
    ]) {
      const [app, trail, faq] = graph(file)
      expect(app).toMatchObject({ '@type': 'WebApplication', url, isAccessibleForFree: true, offers: { price: '0' } })
      const steps = trail.itemListElement as { position: number; item: string }[]
      expect(steps.map((step) => step.position)).toEqual(steps.map((_, index) => index + 1))
      expect(steps[steps.length - 1].item).toBe(url)
      const shown = page(file).body.textContent ?? ''
      const questions = faq.mainEntity as { name: string; acceptedAnswer: { text: string } }[]
      expect(questions.length).toBeGreaterThanOrEqual(2)
      for (const { name, acceptedAnswer } of questions) {
        expect(shown).toContain(name)
        expect(shown).toContain(acceptedAnswer.text)
        expect(acceptedAnswer.text).not.toMatch(/\[\[|\]\(/)
      }
    }
  })

  it('has no questions where a page has none, and nothing on a missing page', () => {
    for (const [file, html] of files) {
      if (!html.includes('"FAQPage"')) continue
      expect(html, file).toMatch(/<h2>(?:Questions|सवाल)/)
    }
    expect(page('404.html').querySelector('script[type="application/ld+json"]')).toBeNull()
  })
})

describe('link preview pictures', () => {
  it('has one for each page the head tags name', () => {
    const drawn = new Set(shareCards().map((card) => card.file))
    for (const [file, html] of files) {
      const image = html.match(/<meta property="og:image" content="([^"]+)"/)?.[1] ?? ''
      expect(image, file).toMatch(new RegExp(`^${SITE}/`))
      const name = image.slice(SITE.length + 1)
      expect(name === 'og.png' || drawn.has(name), `${file}: ${name}`).toBe(true)
    }
  })
})

describe('help text', () => {
  it('is written out for the running app, for each page and language', () => {
    const written = new Map(helpFiles().map(({ file, text }) => [file, text]))
    expect(written.size).toBe((tools.length + JOB_PAGES.length) * 2)
    for (const { path } of [...tools, ...JOB_PAGES]) {
      for (const language of ['en', 'hi']) expect(written.has(`help/${language}${path}.json`), path).toBe(true)
    }
  })

  it('gives a job its own words, not the tool’s', () => {
    for (const job of JOB_PAGES) {
      const html = files.get(`${job.path.slice(1)}.html`) ?? ''
      expect(html, job.path).toContain(`>${jobText('en', job).title}</h1>`)
      expect(html, job.path).toContain(`<link rel="canonical" href="${SITE}${job.path}" />`)
    }
  })

  it('only describes tools that exist', () => {
    const ids = new Set(tools.map((tool) => tool.id))
    expect(Object.keys(TOOL_HELP).filter((id) => !ids.has(id))).toEqual([])
  })

  it('still has steps for a tool nobody has written about yet', () => {
    const tool = { ...tools[0], id: 'brand-new' }
    for (const language of ['en', 'hi'] as const) {
      const { about, steps } = pageHelp(tool, language)
      expect(about).toBe(toolText(language, tool).blurb)
      expect(steps.length).toBeGreaterThanOrEqual(2)
    }
  })
})

describe('lists read by the build scripts', () => {
  it('match the app’s own lists', () => {
    expect(sitePaths(root)).toEqual(SITE_PAGES.map((entry) => entry.path))
    expect([...toolPaths(root)].sort()).toEqual(tools.map((tool) => tool.path).sort())
  })

  it('are all in the sitemap', () => {
    const sitemap = read('public/sitemap.xml')
    const missing = [...sitePaths(root), ...tools.map((tool) => tool.path)].filter(
      (path) => !sitemap.includes(`${path}</loc>`),
    )
    expect(missing).toEqual([])
  })
})
