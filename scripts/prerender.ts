/**
 * Vite plugin: after a build, writes one static HTML file for every address in
 * every language, with its link preview picture and its help text.
 *
 * It all comes from src/prerender, which reads the same catalogue as the app,
 * so a new tool gets its page without any step to remember. /json is written as
 * json.html, which Workers, Vercel and `vite preview` all serve at /json.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { Plugin, ResolvedConfig } from 'vite'
import { withApp } from './app-modules.mjs'
import { frameHeaders } from './frame-headers'
import { writeShareImages, type ShareCard } from './share-images'

type Renderer = {
  renderSite: (template: string, site: string) => { file: string; html: string }[]
  shareCards: () => ShareCard[]
  shortcutIcons: () => ShareCard[]
}
type Help = {
  helpForPath: (path: string, language: string) => object | null
  helpFiles: () => { file: string; text: string }[]
}
type Moved = { MOVED: Record<string, string> }
type Embeds = { EMBEDS: { slug: string }[] }

/**
 * Old addresses, for hosts that read a _redirects file. The app also handles them itself.
 *
 * The share menu's POST is answered on the device by public/share-handler.js. It
 * only gets as far as the host when that service worker is gone, and then the
 * answer comes at once, without reading the file, and the page says what happened.
 */
function redirects(moved: Record<string, string>): string {
  const old = ['', '/hi'].flatMap((prefix) =>
    Object.entries(moved).map(([from, to]) => `${prefix}${from} ${prefix}${to} 301\n`),
  )
  return [...old, '/share-target /share?arrived=no 303\n'].join('')
}

export function prerender(site: string): Plugin {
  let config: ResolvedConfig
  const appOf = ({ root, cacheDir, resolve, define }: ResolvedConfig) => ({
    root,
    cacheDir,
    alias: resolve.alias,
    siteUrl: define?.__SITE_URL__,
  })
  return {
    name: 'bitkit-prerender',
    apply: 'build',
    configResolved(resolved) {
      config = resolved
    },
    // Runs before closeBundle, where the service worker lists the files it
    // will keep: app-shell.html has to exist by then.
    writeBundle: {
      sequential: true,
      async handler(options, bundle) {
        const dir = options.dir
        if (!dir || !bundle['index.html']) return
        const template = readFileSync(join(dir, 'index.html'), 'utf8')
        await withApp(appOf(config), async (load) => {
          const { renderSite, shareCards, shortcutIcons } = await load<Renderer>('/src/prerender/render.tsx')
          const { helpFiles } = await load<Help>('/src/prerender/help.ts')
          const { MOVED } = await load<Moved>('/src/catalog/moved.ts')
          const files = renderSite(template, site)
          const write = (file: string, text: string) => {
            mkdirSync(dirname(join(dir, file)), { recursive: true })
            writeFileSync(join(dir, file), text)
          }
          for (const { file, html } of files) write(file, html)
          for (const { file, text } of helpFiles()) write(file, text)
          const cards = [...shareCards(), ...shortcutIcons()]
          const drawn = await writeShareImages(cards, dir, join(config.root, 'node_modules/.cache/bitkit-share'))
          writeFileSync(join(dir, '_redirects'), redirects(MOVED))
          const { EMBEDS } = await load<Embeds>('/src/lib/embeds.ts')
          const headers = readFileSync(join(config.root, 'public/_headers'), 'utf8')
          writeFileSync(join(dir, '_headers'), headers.trimEnd() + '\n' + frameHeaders(EMBEDS.map(({ slug }) => slug)))
          config.logger.info(
            `prerendered ${files.length} pages and ${cards.length} preview pictures (${drawn} new) for ${site}`,
          )
        })
      },
    },
  }
}

/** The dev server has no written files, so it answers for the help text from the source. */
export function helpInDev(): Plugin {
  return {
    name: 'bitkit-help-in-dev',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const asked = /^\/help\/([a-z]+)(\/[\w-]+)\.json(?:\?|$)/.exec(request.url ?? '')
        if (!asked) {
          next()
          return
        }
        server
          .ssrLoadModule('/src/prerender/help.ts')
          .then((module) => {
            const help = (module as Help).helpForPath(asked[2], asked[1])
            response.statusCode = help ? 200 : 404
            response.setHeader('content-type', 'application/json; charset=utf-8')
            response.end(JSON.stringify(help))
          })
          .catch(next)
      })
    },
  }
}
