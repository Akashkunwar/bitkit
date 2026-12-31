import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { apacheConfig, readHeaders } from '../../docker/apache-config.mjs'
import { toolSources } from '../../scripts/offline-files'
import { frameHeaders } from '../../scripts/frame-headers'
import { pwaOptions } from '../../scripts/pwa-options'
import { Segmented } from '../components/Segmented'
import { EmbedContext } from '../lib/embedContext'
import { embedAddress, embedCode, embedForPath, embedPath, EMBEDS, embedTheme, type Embed } from '../lib/embeds'
import { pageMeta } from '../lib/pageMeta'
import { SITE_PAGES } from '../lib/sitePages'
import { renderSite } from '../prerender/render'
import { getTool } from '../registry'

const root = process.cwd()
const SITE = 'https://bitkit.example'
const ADDRESSES = EMBEDS.flatMap((embed) => [embedPath(embed), `/hi${embedPath(embed)}`])
const CLOSED = [
  '/',
  '/json',
  '/hi/finance',
  '/embed',
  '/hi/embed',
  '/embed/',
  '/embed/nope',
  '/embed/bmi/x',
  '/xembed/bmi',
]

describe('calculators for other websites', () => {
  it('are ten or more tools that exist, in a mode the tool has', () => {
    expect(EMBEDS.length).toBeGreaterThanOrEqual(10)
    expect(new Set(EMBEDS.map(({ slug }) => slug)).size).toBe(EMBEDS.length)
    const sources = toolSources(root)
    for (const { slug, toolId, mode, hi } of EMBEDS) {
      expect(getTool(toolId), slug).toBeDefined()
      expect(hi, slug).toMatch(/[ऀ-ॿ]/)
      if (!mode) continue
      const dir = join(root, dirname(sources[toolId]))
      const code = readdirSync(dir)
        .filter((name) => /\.tsx?$/.test(name))
        .map((name) => readFileSync(join(dir, name), 'utf8'))
        .join('\n')
      expect(code, `${slug} asks ${toolId} for the mode ${mode}`).toContain(`'${mode}'`)
    }
  })

  it('are found by address, and nothing else is', () => {
    expect(embedForPath('/embed/bmi')?.toolId).toBe('health')
    expect(embedForPath('/embed/bmi/')?.toolId).toBe('health')
    for (const path of ['/embed', '/embed/', '/embed/nope', '/embed/bmi/x', '/bmi'])
      expect(embedForPath(path), path).toBeUndefined()
  })

  it('are kept out of search results, while the page about them is listed', () => {
    for (const language of ['en', 'hi'] as const) {
      const meta = pageMeta('/embed/bmi', language)
      expect(meta.canonical).toBeNull()
      expect(meta.title).toContain('BMI')
    }
    expect(SITE_PAGES.map(({ path }) => path)).toContain('/embed')
    expect(pageMeta('/embed', 'en').canonical).toBe('/embed')
  })
})

describe('what may stand in a frame', () => {
  const headers = readFileSync(join(root, 'public/_headers'), 'utf8') + frameHeaders(EMBEDS.map(({ slug }) => slug))

  /** The last word on X-Frame-Options for an address, the way Cloudflare reads the file. */
  const cloudflare = (path: string) => {
    let value: string | null = null
    for (const rule of readHeaders(headers) as { path: string; headers: [string, string | null][] }[]) {
      const pattern = rule.path.split('*').map((part) => part.replace(/[.]/g, '\\.'))
      if (!new RegExp(`^${pattern.join('.*')}$`).test(path)) continue
      for (const [name, set] of rule.headers) if (name === 'X-Frame-Options') value = set
    }
    return value
  }

  it('is only the calculators, on Cloudflare', () => {
    for (const path of ADDRESSES) expect(cloudflare(path), path).toBeNull()
    for (const path of CLOSED) expect(cloudflare(path), path).toBe('DENY')
  })

  it('is only the calculators, on Vercel', () => {
    const { headers: rules } = JSON.parse(readFileSync(join(root, 'vercel.json'), 'utf8')) as {
      headers: { source: string; headers: { key: string; value: string }[] }[]
    }
    const deny = rules.filter((rule) => rule.headers.some(({ key }) => key === 'X-Frame-Options'))
    expect(deny).toHaveLength(1)
    const pattern = new RegExp(`^${deny[0].source}$`)
    for (const path of ADDRESSES) expect(pattern.test(path), path).toBe(false)
    for (const path of CLOSED) expect(pattern.test(path), path).toBe(true)
  })

  it('is only the calculators, in the Docker image', () => {
    const config: string = apacheConfig(headers, '')
    expect(config).toContain('<LocationMatch "^/embed/bmi$">\n  Header always unset X-Frame-Options\n</LocationMatch>')
    expect(config.indexOf('unset X-Frame-Options')).toBeGreaterThan(config.indexOf('set X-Frame-Options "DENY"'))
    expect(config.match(/unset X-Frame-Options/g)).toHaveLength(ADDRESSES.length)
  })

  it('is not answered from the stored app, which carries the rule for ordinary pages', () => {
    const denied = (pwaOptions.workbox?.navigateFallbackDenylist ?? []) as RegExp[]
    for (const path of ADDRESSES)
      expect(
        denied.some((rule) => rule.test(path)),
        path,
      ).toBe(true)
    for (const path of ['/embed', '/hi/embed', '/json'])
      expect(
        denied.some((rule) => rule.test(path)),
        path,
      ).toBe(false)
  })
})

describe('the code a site owner copies', () => {
  const bmi = EMBEDS.find(({ slug }) => slug === 'bmi') as Embed

  it('shows the right calculator with a visible link back', () => {
    const code = embedCode({ embed: bmi, language: 'en', theme: 'dark', fit: false }, SITE, '/health')
    const page = new DOMParser().parseFromString(code, 'text/html')
    const frame = page.querySelector('iframe')!
    expect(frame.getAttribute('src')).toBe(`${SITE}/embed/bmi?theme=dark`)
    expect(frame.title).toBe('BMI calculator')
    expect(page.querySelector('a')?.getAttribute('href')).toBe(`${SITE}/health?mode=bmi`)
    expect(page.querySelector('p')?.textContent).toBe('BMI calculator by BitKit')
    expect(page.querySelector('script')).toBeNull()
  })

  it('uses the Hindi address and words', () => {
    const choice = { embed: bmi, language: 'hi', theme: 'auto', fit: false } as const
    expect(embedAddress(choice, SITE)).toBe(`${SITE}/hi/embed/bmi`)
    expect(embedCode(choice, SITE, '/health')).toContain(`${SITE}/hi/health?mode=bmi`)
  })

  it('sizes only the frame that sent the height', () => {
    const code = embedCode({ embed: bmi, language: 'en', theme: 'light', fit: true }, SITE, '/health')
    const page = new DOMParser().parseFromString(code, 'text/html')
    document.body.innerHTML = page.body.innerHTML + '<iframe src="https://other.example/"></iframe>'
    const [frame, other] = document.querySelectorAll('iframe')
    let listen: (event: unknown) => void = () => undefined
    new Function('addEventListener', page.querySelector('script')!.textContent!)((_: string, on: typeof listen) => {
      listen = on
    })
    listen({ data: { type: 'bitkit-height', height: 512 }, source: frame.contentWindow })
    expect(frame.height).toBe('512')
    listen({ data: { type: 'bitkit-height', height: 99 }, source: other.contentWindow })
    listen({ data: null, source: frame.contentWindow })
    listen({ data: { type: 'something else', height: 1 }, source: frame.contentWindow })
    expect(frame.height).toBe('512')
    expect(other.height).toBe('')
    document.body.innerHTML = ''
  })
})

describe('inside the frame', () => {
  it('wears the colours the site asked for, and only there', () => {
    expect(embedTheme({ pathname: '/embed/bmi', search: '?theme=dark' })).toBe('dark')
    expect(embedTheme({ pathname: '/hi/embed/bmi', search: '?mode=bmi&theme=light' })).toBe('light')
    expect(embedTheme({ pathname: '/embed/bmi', search: '?theme=purple' })).toBeNull()
    expect(embedTheme({ pathname: '/json', search: '?theme=dark' })).toBeNull()
  })

  it('leaves out the switch between calculators, and keeps other choices', () => {
    const show = (value: string, embed: Embed | null) =>
      renderToStaticMarkup(
        createElement(
          EmbedContext.Provider,
          { value: embed },
          createElement(Segmented, {
            label: 'x',
            value,
            options: [{ value, label: value }],
            onChange: () => undefined,
          }),
        ),
      )
    const bmi = EMBEDS.find(({ slug }) => slug === 'bmi')!
    expect(show('bmi', bmi)).toBe('')
    expect(show('metric', bmi)).toContain('metric')
    expect(show('bmi', null)).toContain('bmi')
  })

  it('has a static page of its own, without the menus', () => {
    const files = renderSite(readFileSync(join(root, 'index.html'), 'utf8'), SITE)
    for (const [name, words] of [
      ['embed/bmi.html', 'BMI calculator'],
      ['hi/embed/bmi.html', 'BMI कैलकुलेटर'],
    ]) {
      const html = files.find(({ file }) => file === name)?.html ?? ''
      expect(html, name).toContain(words)
      expect(html, name).toContain('content="noindex"')
      expect(html, name).not.toContain('site-foot')
    }
    expect(files.some(({ file }) => file === 'embed.html')).toBe(true)
  })
})
