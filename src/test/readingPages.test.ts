import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { SiteFooter } from '../app/SiteFooter'
import { plainText, RICH_TEXT_MARK } from '../app/pages/richTextMarks'
import { newTools, RELEASES } from '../content/changes'
import { GUIDES } from '../content/guides'
import extra from '../content/licences-extra.json'
import licences from '../content/licences.json'
import { ROADMAP } from '../content/roadmap'
import { isWebAddress, OWNER_FACTS } from '../content/site'
import { TERMS_SECTIONS } from '../content/terms'
import { DISCLAIMERS, OUTSIDE_NOTICES } from '../content/toolNotices'
import { I18nContext, makeTranslator } from '../lib/i18n'
import { JOB_PAGES } from '../lib/jobPages'
import { OUTSIDE_CONNECTIONS, type Copy } from '../lib/outsideConnections'
import { GUIDE_PAGES, SITE_PAGES } from '../lib/sitePages'
import { getTool, tools } from '../registry'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const HINDI = /[ऀ-ॿ]/
const DAY = /^\d{4}-\d{2}-\d{2}$/
const toolIds = tools.map((tool) => tool.id)
const pages = new Set(['/', ...[...SITE_PAGES, ...JOB_PAGES, ...tools].map((page) => page.path)])

/** Every text in some of our content, however deep it sits. */
function texts(value: unknown): string[] {
  if (typeof value === 'string') return [value]
  if (Array.isArray(value)) return value.flatMap(texts)
  return value && typeof value === 'object' ? Object.values(value).flatMap(texts) : []
}

/** Links in our own copy that lead nowhere. */
function deadLinks(content: unknown): string[] {
  return texts(content)
    .flatMap((text) => [...text.matchAll(RICH_TEXT_MARK)])
    .flatMap(([, id, , , href]) => {
      if (id) return getTool(id) ? [] : [id]
      return href?.startsWith('/') && !pages.has(href.replace(/#.*/, '')) ? [href] : []
    })
}

const isCopy = (value: unknown): value is Copy =>
  Boolean(
    value && typeof value === 'object' && 'en' in value && 'hi' in value && typeof (value as Copy).en === 'string',
  )

function copies(value: unknown): Copy[] {
  if (isCopy(value)) return [value]
  if (Array.isArray(value)) return value.flatMap(copies)
  return value && typeof value === 'object' ? Object.values(value).flatMap(copies) : []
}

describe('the pages for reading', () => {
  it('link only to tools and pages that exist', () => {
    for (const content of [GUIDES, RELEASES, ROADMAP, TERMS_SECTIONS, extra]) expect(deadLinks(content)).toEqual([])
  })

  it('have Hindi for every piece of text', () => {
    const missing = copies([RELEASES, ROADMAP, TERMS_SECTIONS, extra, OUTSIDE_NOTICES, DISCLAIMERS])
      .filter(({ en, hi }) => !en.trim() || !HINDI.test(hi))
      .map(({ en }) => en)
    expect(missing).toEqual([])
  })

  it('name the marks in plain text too', () => {
    const name = (id: string) => getTool(id)?.title ?? id
    expect(
      plainText('Use [[compress]] or [[pages|join them]], **now**, see [privacy](/privacy) and `1-3`.', name),
    ).toBe(`Use ${name('compress')} or join them, now, see privacy and 1-3.`)
  })
})

describe('guides', () => {
  it('has a page for every guide and a guide for every page', () => {
    expect(GUIDES.length).toBeGreaterThanOrEqual(10)
    expect(GUIDES.map(({ slug }) => `/guides/${slug}`).sort()).toEqual(GUIDE_PAGES.map(({ path }) => path).sort())
  })

  it.each(GUIDES.map((guide) => [guide.slug, guide] as const))('%s is complete in both languages', (_slug, guide) => {
    expect(guide.updated).toMatch(DAY)
    expect(guide.tools.length).toBeGreaterThan(0)
    expect(guide.tools.filter((id) => !getTool(id))).toEqual([])
    for (const language of ['en', 'hi'] as const) {
      const { intro, steps, tips, questions } = guide[language]
      expect(intro.length).toBeGreaterThan(40)
      expect(steps.length).toBeGreaterThanOrEqual(3)
      expect(tips.length).toBeGreaterThan(0)
      expect(questions.length).toBeGreaterThan(0)
    }
    expect(guide.hi.steps.length).toBe(guide.en.steps.length)
    expect(guide.hi.questions.length).toBe(guide.en.questions.length)
    expect(texts(guide.hi).filter((text) => !HINDI.test(text))).toEqual([])
  })
})

describe('what is new', () => {
  it('lists dated releases, newest first', () => {
    const dates = RELEASES.map(({ date }) => date)
    for (const date of dates) expect(date).toMatch(DAY)
    expect(dates).toEqual([...dates].sort().reverse())
    expect(new Set(dates).size).toBe(dates.length)
  })

  it('names each tool once, and shows a tool nobody has listed yet with the newest release', () => {
    const named = RELEASES.flatMap((release) => newTools(release, toolIds))
    expect(new Set(named).size).toBe(named.length)
    expect(toolIds.filter((id) => !named.includes(id))).toEqual([])
    expect(newTools(RELEASES[0], [...toolIds, 'brand-new'])).toContain('brand-new')
    expect(newTools(RELEASES[1], [...toolIds, 'brand-new'])).not.toContain('brand-new')
  })
})

describe('licences', () => {
  it('lists every package the app is built with. Run "npm run licences" after adding one.', () => {
    const { dependencies } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as {
      dependencies: Record<string, string>
    }
    const listed = new Set(licences.map(({ name }) => name))
    expect(Object.keys(dependencies).filter((name) => !listed.has(name))).toEqual([])
    expect(licences.filter(({ licence }) => !licence)).toEqual([])
  })
})

describe('notices on tools', () => {
  it('marks exactly the tools that connect to another site, as src/lib/outsideConnections.ts lists them', () => {
    const items = OUTSIDE_CONNECTIONS.flatMap((group) => group.items)
    const connecting = new Set(items.flatMap((item) => item.toolId ?? []))
    expect(Object.keys(OUTSIDE_NOTICES).sort()).toEqual([...connecting].sort())
    for (const [id, { connection }] of Object.entries(OUTSIDE_NOTICES))
      expect(items.find((item) => item.id === connection)?.toolId, id).toBe(id)
  })

  it('links each disclaimer to a part of the terms', () => {
    const sections = new Set(TERMS_SECTIONS.map(({ id }) => id))
    for (const [id, { section }] of Object.entries(DISCLAIMERS)) {
      expect(getTool(id), id).toBeDefined()
      expect(sections.has(section), section).toBe(true)
    }
    for (const id of ['finance', 'salary', 'convert', 'health', 'cycle', 'stationery', 'letters', 'invoice'])
      expect(DISCLAIMERS[id], id).toBeDefined()
  })

  it('says where the browser extension keeps its settings', () => {
    const dir = join(root, 'extension')
    const code = readdirSync(dir)
      .filter((name) => name.endsWith('.js'))
      .map((name) => readFileSync(join(dir, name), 'utf8'))
      .join('\n')
    const entry = OUTSIDE_CONNECTIONS.flatMap((group) => group.items).find((item) => item.id === 'extension')
    // Sync storage is copied to the maker of the browser, so the page would have to say so.
    expect(code).not.toContain('storage.sync.set')
    expect(entry?.note?.en).toContain('on your computer only')
  })
})

describe('facts only the owner knows', () => {
  it('are empty or usable', () => {
    for (const key of ['supportUrl', 'votingUrl'] as const)
      expect(OWNER_FACTS[key] === '' || isWebAddress(OWNER_FACTS[key]), key).toBe(true)
    expect(isWebAddress('javascript:alert(1)')).toBe(false)
    expect(isWebAddress('http://example.com')).toBe(false)
    expect(isWebAddress('https://example.com/support')).toBe(true)
  })
})

describe('footer', () => {
  it('links the pages people look for, in both languages', () => {
    for (const language of ['en', 'hi'] as const) {
      const value = { language, t: makeTranslator(language), setLanguage: () => undefined }
      const html = renderToStaticMarkup(
        createElement(MemoryRouter, null, createElement(I18nContext.Provider, { value }, createElement(SiteFooter))),
      )
      for (const path of ['/about', '/guides', '/whats-new', '/roadmap', '/privacy', '/terms', '/licences']) {
        expect(html).toContain(`href="${path}"`)
        expect(pages.has(path)).toBe(true)
      }
      expect(html).toContain('github.com')
    }
  })
})
