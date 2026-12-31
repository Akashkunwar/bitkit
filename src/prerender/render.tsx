/**
 * Turns the built index.html into one HTML file for every address in every
 * language, each with its own title, description, canonical link and readable
 * text. Called by scripts/prerender.ts at the end of a build.
 */
import type { ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { StaticRouter } from 'react-router-dom'
import { Privacy } from '../app/Privacy'
import { toolText } from '../lib/hiTools'
import { About } from '../app/pages/About'
import { EmbedHelp } from '../app/pages/EmbedHelp'
import { GuidePage } from '../app/pages/GuidePage'
import { Guides } from '../app/pages/Guides'
import { Licences } from '../app/pages/Licences'
import { Roadmap } from '../app/pages/Roadmap'
import { Terms } from '../app/pages/Terms'
import { WhatsNew } from '../app/pages/WhatsNew'
import { I18nContext, LANGUAGES, makeTranslator, type Language } from '../lib/i18n'
import { EMBEDS, embedPath, embedTitle } from '../lib/embeds'
import { JOB_PAGES, jobForPath, jobText } from '../lib/jobPages'
import { localPath } from '../lib/localePath'
import { OG_LOCALE, pageMeta, SHARE_IMAGE, type PageMeta } from '../lib/pageMeta'
import { GUIDE_PAGES, SITE_PAGES } from '../lib/sitePages'
import { CATEGORIES, CATEGORY_META, getTool, toolForPath, tools } from '../registry'
import { helpForPath, pageHelp } from './help'
import { APP_SHORTCUTS, shortcutIcon } from '../../scripts/app-shortcuts'
import { iconTile, shareCard, shortTitle, type Pen } from './shareCard'
import { StaticCategory, StaticEmbed, StaticHome, StaticNotFound, StaticShell, StaticTool } from './StaticPage'
import { structuredData } from './structuredData'

export type StaticFile = { file: string; html: string }

/**
 * The empty page the service worker answers every address with. It has to stay
 * separate from index.html, which holds the home page's own text: a returning
 * visitor opening /json would otherwise see the home page for a moment.
 */
export const APP_SHELL_FILE = 'app-shell.html'

/** Bodies for the pages in src/lib/sitePages.ts. Add the page's component here. */
const PAGE_BODIES: Record<string, () => ReactElement> = {
  '/privacy': () => <Privacy />,
  '/about': () => <About />,
  '/terms': () => <Terms />,
  '/licences': () => <Licences />,
  '/whats-new': () => <WhatsNew />,
  '/roadmap': () => <Roadmap />,
  '/embed': () => <EmbedHelp />,
  '/guides': () => <Guides />,
  ...Object.fromEntries(GUIDE_PAGES.map(({ path }) => [path, () => <GuidePage />])),
  ...Object.fromEntries(
    CATEGORIES.map((category) => [CATEGORY_META[category].path, () => <StaticCategory category={category} />]),
  ),
}

const HEAD = /<!-- page-head -->[\s\S]*?<!-- \/page-head -->/
const BODY = /<!-- page-body -->[\s\S]*?<!-- \/page-body -->/

const escapeHtml = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

function headTags(meta: PageMeta, language: Language, site: string, data: object | null): string {
  const title = escapeHtml(meta.title)
  const description = escapeHtml(meta.description)
  const address = (path: string) => escapeHtml(site + path)
  const tags = [
    `<title>${title}</title>`,
    `<meta name="description" content="${description}" />`,
    ...(meta.canonical === null
      ? ['<meta name="robots" content="noindex" />']
      : [
          `<link rel="canonical" href="${address(meta.canonical)}" />`,
          ...meta.alternates.map(
            (other) => `<link rel="alternate" hreflang="${other.language}" href="${address(other.path)}" />`,
          ),
          `<link rel="alternate" hreflang="x-default" href="${address(meta.alternates[0].path)}" />`,
          `<meta property="og:url" content="${address(meta.canonical)}" />`,
        ]),
    `<meta property="og:locale" content="${OG_LOCALE[language]}" />`,
    `<meta property="og:title" content="${title}" />`,
    `<meta property="og:description" content="${description}" />`,
    `<meta property="og:image" content="${address(meta.image)}" />`,
    `<meta property="og:image:type" content="image/png" />`,
    `<meta property="og:image:width" content="${SHARE_IMAGE.width}" />`,
    `<meta property="og:image:height" content="${SHARE_IMAGE.height}" />`,
    `<meta property="og:image:alt" content="${escapeHtml(meta.imageAlt)}" />`,
    // A "<" inside the data could otherwise end the script early.
    ...(data
      ? [
          `<script type="application/ld+json" data-page="${escapeHtml(meta.canonical ?? '')}">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`,
        ]
      : []),
  ]
  return tags.join('\n    ')
}

function bodyHtml(language: Language, path: string, page: ReactElement, framed = false): string {
  return renderToStaticMarkup(
    <I18nContext.Provider value={{ language, t: makeTranslator(language), setLanguage: () => undefined }}>
      <StaticRouter location={localPath(language, path)} basename={localPath(language, '/')}>
        {framed ? page : <StaticShell>{page}</StaticShell>}
      </StaticRouter>
    </I18nContext.Provider>,
  )
}

/** Every address that has a page of its own and belongs in search results, with its body. */
function pages(): { path: string; body: ReactElement }[] {
  return [
    { path: '/', body: <StaticHome /> },
    ...SITE_PAGES.map(({ path }) => {
      const body = PAGE_BODIES[path]
      if (!body) throw new Error(`${path} is in sitePages.ts but has no body in src/prerender/render.tsx.`)
      return { path, body: body() }
    }),
    ...tools.map((tool) => ({ path: tool.path, body: <StaticTool tool={tool} /> })),
    ...JOB_PAGES.map((job) => {
      const tool = getTool(job.toolId)
      if (!tool) throw new Error(`${job.path} in jobPages.ts names ${job.toolId}, which is not a tool.`)
      return { path: job.path, body: <StaticTool tool={tool} job={job} /> }
    }),
  ]
}

/**
 * What each address says in its own words, in every language, so the sitemap
 * can tell when a page has changed. Leaves out what all pages share. `tools`
 * names the tool behind an address, which has code of its own as well.
 */
export function pageWords(): { words: Record<string, string>; tools: Record<string, string> } {
  const words: Record<string, string> = {}
  const owners: Record<string, string> = {}
  for (const { code } of LANGUAGES) {
    for (const { path, body } of pages()) {
      const address = localPath(code, path)
      const tool = toolForPath(path)
      if (tool) {
        const job = jobForPath(path)
        const { facts: _shared, ...help } = pageHelp(tool, code, job)
        words[address] = JSON.stringify([job ? jobText(code, job) : toolText(code, tool), help])
        owners[address] = tool.path
      } else {
        const { title, description } = pageMeta(path, code)
        const text = bodyHtml(code, path, body, true).replace(/<[^>]+>/g, ' ')
        words[address] = [title, description, text].join('\n')
      }
    }
  }
  return { words, tools: owners }
}

export type ShareCard = { file: string; svg: (pen: Pen) => string }

/** The picture a link preview shows, for every page in every language. */
export function shareCards(): ShareCard[] {
  return LANGUAGES.flatMap(({ code }) =>
    pages().map(({ path }) => {
      const tool = toolForPath(path)
      const job = jobForPath(path)
      const category = CATEGORIES.find((name) => CATEGORY_META[name].path === path) ?? tool?.category
      const words = job ? jobText(code, job) : tool ? toolText(code, tool) : null
      const meta = pageMeta(path, code)
      return {
        file: meta.image.slice(1),
        svg: (pen) =>
          shareCard(
            {
              title: words?.title ?? shortTitle(meta.title),
              blurb: words?.blurb ?? meta.description,
              icon: tool?.icon ?? (category ? CATEGORY_META[category].icon : undefined),
              category,
              language: code,
            },
            pen,
          ),
      }
    }),
  )
}

/** The icons of the installed app's shortcuts. */
export function shortcutIcons(): ShareCard[] {
  return APP_SHORTCUTS.map(({ path, toolId }) => {
    const tool = getTool(toolId)
    if (!tool) throw new Error(`scripts/app-shortcuts.ts names ${toolId}, which is not a tool.`)
    return { file: shortcutIcon(path), svg: () => iconTile(tool.icon, tool.category) }
  })
}

export function renderSite(template: string, site: string): StaticFile[] {
  if (!HEAD.test(template) || !BODY.test(template)) {
    throw new Error('index.html has lost its page-head or page-body comments, so the static pages cannot be written.')
  }

  // Replacements are functions because "$&" and the like are special in a string.
  const page = (language: Language, file: string, path: string, body?: ReactElement, framed = false): StaticFile => {
    const meta = pageMeta(path, language)
    const data = body ? structuredData(meta, language, path, helpForPath(path, language), site) : null
    const html = template
      .replace('<html lang="en">', () => `<html lang="${language}">`)
      .replace(HEAD, () => headTags(meta, language, site, data))
    return { file, html: body ? html.replace(BODY, () => bodyHtml(language, path, body, framed)) : html }
  }
  const all = pages()

  return [
    page('en', APP_SHELL_FILE, '/'),
    // Opened by the share sheet with files waiting, never by a search engine.
    page('en', 'share.html', '/share'),
    ...LANGUAGES.flatMap(({ code }) => [
      page(code, `${localPath(code, '/my-tools').slice(1)}.html`, '/my-tools'),
      page(code, `${localPath(code, '/recent-results').slice(1)}.html`, '/recent-results'),
      // Hosts answer an unknown address with the nearest 404.html, so /hi/nope gets the Hindi one.
      page(code, `${localPath(code, '/404').slice(1)}.html`, '/404', <StaticNotFound />),
      ...EMBEDS.map((embed) => {
        const path = embedPath(embed)
        const body = <StaticEmbed title={embedTitle(embed, code)} toolPath={getTool(embed.toolId)!.path} />
        return page(code, `${localPath(code, path).slice(1)}.html`, path, body, true)
      }),
      ...all.map(({ path, body }) => page(code, `${localPath(code, path).slice(1) || 'index'}.html`, path, body)),
    ]),
  ]
}
