/**
 * Writes public/sitemap.xml from the tool registry, so adding a tool cannot
 * leave the sitemap stale. Every address is listed in English and in Hindi; the
 * pages themselves say which two belong together. The dates come from
 * scripts/page-dates.mjs and are kept in scripts/sitemap-dates.json.
 *
 * Override the host with SITE_URL, e.g.
 *   SITE_URL=https://bitkit.example npm run sitemap
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { withApp } from './app-modules.mjs'
import { bareCode, datePages, fingerprint, lastCommitted, ownFiles } from './page-dates.mjs'
import { SITE_URL as SITE } from './site.mjs'
import { inHindi, jobPaths, sitePaths, toolPaths } from './tool-paths.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '..')
const RECORD = resolve(HERE, 'sitemap-dates.json')
const SITEMAP = resolve(ROOT, 'public/sitemap.xml')
const today = new Date().toISOString().slice(0, 10)

const english = ['/', ...sitePaths(ROOT), ...toolPaths(ROOT), ...jobPaths(ROOT)]
const routes = [...english, ...english.map(inHindi)]

const { words, tools } = await withApp(
  {
    root: ROOT,
    cacheDir: resolve(ROOT, 'node_modules/.vite'),
    alias: { '@': resolve(ROOT, 'src') },
    // The same whatever SITE_URL is, or a build for another host would date the pages that name it.
    siteUrl: JSON.stringify('https://bitkit.example'),
  },
  async (load) => {
    const { pageWords } = await load('/src/prerender/render.tsx')
    return pageWords()
  },
)

const files = ownFiles(ROOT)
const filesOf = (route) => files.get(tools[route]) ?? []
const code = new Map(
  [...files].map(([path, list]) => [
    path,
    fingerprint(...list.map((file) => bareCode(readFileSync(resolve(ROOT, file), 'utf8')))),
  ]),
)

const recorded = existsSync(RECORD) ? JSON.parse(readFileSync(RECORD, 'utf8')) : {}
const published = new Map(
  existsSync(SITEMAP)
    ? [
        ...readFileSync(SITEMAP, 'utf8').matchAll(
          /<loc>https?:\/\/[^/<]+([^<]*)<\/loc>\s*<lastmod>([^<]+)<\/lastmod>/g,
        ),
      ].map(([, path, date]) => [path, date])
    : [],
)

/** A page without a record: the date it was published with, or that of its last commit if that is later. */
const committed = new Map()
const first = (route) => {
  const date = published.get(route)
  if (!date) return today
  const own = filesOf(route)
  const from = own.length ? own : ['src/app', 'src/content', 'src/catalog']
  const key = from.join()
  if (!committed.has(key)) committed.set(key, lastCommitted(ROOT, from, today))
  return [date, committed.get(key) ?? date].sort().at(-1)
}

/**
 * CI compares what this writes with what was committed. It must not date a page
 * itself, or a commit made yesterday would fail today, so there a changed page
 * waits for the next run on a developer's machine.
 */
const frozen = Boolean(process.env.CI)
const dates = datePages({
  pages: routes.map((route) => [route, fingerprint(words[route], code.get(tools[route]) ?? '')]),
  recorded,
  today,
  first,
  frozen,
})

const body = routes
  .map(
    (route) =>
      `  <url>\n    <loc>${SITE}${route}</loc>\n    <lastmod>${dates[route].date}</lastmod>\n` +
      `    <changefreq>monthly</changefreq>\n    <priority>${route === '/' || route === '/hi' ? '1.0' : '0.8'}</priority>\n  </url>`,
  )
  .join('\n')

const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`

// One page to a line, so two branches that change different pages can be merged.
const lines = Object.entries(dates).map(
  ([route, { print, date }]) => `  "${route}": { "print": "${print}", "date": "${date}" }`,
)
if (!frozen) writeFileSync(RECORD, `{\n${lines.join(',\n')}\n}\n`)
writeFileSync(SITEMAP, xml)
writeFileSync(resolve(ROOT, 'public/robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`)

const moved = routes.filter((route) => recorded[route] && recorded[route].date !== dates[route].date).length
console.log(`wrote public/sitemap.xml (${routes.length} routes, ${moved} with a new date) and robots.txt for ${SITE}`)
