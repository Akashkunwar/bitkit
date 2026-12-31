/**
 * Gets the browser extension ready to load or to submit to the stores.
 *
 *   npm run extension           refreshes extension/tools.json
 *   npm run extension -- <dir>  also writes a ZIP for Chrome and Edge, and one for Firefox, into <dir>
 *
 * The tool list comes from the same catalogue as the app, so run this after
 * adding or renaming tools.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import JSZip from 'jszip'
import { SITE_URL } from './site.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const EXTENSION = join(ROOT, 'extension')

/** Every tool and every page for one job, with the words people may type. */
async function toolList() {
  const { createServer } = await import('vite')
  const server = await createServer({
    root: ROOT,
    configFile: false,
    cacheDir: join(ROOT, 'node_modules/.vite-extension'),
    logLevel: 'error',
    appType: 'custom',
    resolve: { alias: { '@': join(ROOT, 'src') } },
    optimizeDeps: { noDiscovery: true, include: [] },
    ssr: { resolve: { externalConditions: ['node', 'module-sync'] } },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  })
  try {
    const { tools } = await server.ssrLoadModule('/src/registry.ts')
    const { toolText } = await server.ssrLoadModule('/src/lib/hiTools.ts')
    const { JOB_PAGES } = await server.ssrLoadModule('/src/lib/jobPages.ts')
    const rows = tools.map((tool) => {
      const hi = toolText('hi', tool)
      return {
        path: tool.path,
        title: tool.title,
        hi: hi.title === tool.title ? undefined : hi.title,
        words: [tool.blurb, ...tool.keywords, hi.blurb].join(' '),
      }
    })
    const jobs = JOB_PAGES.map((job) => ({
      path: job.path,
      title: job.title,
      hi: job.hi.title,
      words: `${job.blurb} ${job.hi.blurb}`,
    }))
    const taken = new Set(rows.map((row) => row.path))
    return [...rows, ...jobs.filter((job) => !taken.has(job.path))]
  } finally {
    await server.close()
  }
}

function filesIn(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.name.startsWith('.')) return []
    return entry.isDirectory() ? filesIn(path) : [path]
  })
}

/** Firefox has no service workers for extensions, and asks for an id and a statement about data. */
export function firefoxManifest(manifest) {
  const { minimum_chrome_version: _chrome, ...rest } = manifest
  return {
    ...rest,
    background: { scripts: ['shared.js', 'background.js'] },
    browser_specific_settings: {
      gecko: {
        id: 'send-to-bitkit@bitkit.pages.dev',
        strict_min_version: '128.0',
        data_collection_permissions: { required: ['none'] },
      },
    },
  }
}

async function pack(target, manifest) {
  const zip = new JSZip()
  // A fixed date and no entries for folders, so the same source always makes the same file.
  const same = { date: new Date('2026-01-01T00:00:00Z'), createFolders: false }
  for (const path of filesIn(EXTENSION)) {
    const name = relative(EXTENSION, path)
    if (name === 'manifest.json') zip.file(name, `${JSON.stringify(manifest, null, 2)}\n`, same)
    else zip.file(name, readFileSync(path), same)
  }
  writeFileSync(target, await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }))
  console.log(`wrote ${target}`)
}

async function main() {
  const { format } = await import('prettier')
  const tools = await toolList()
  writeFileSync(
    join(EXTENSION, 'tools.json'),
    await format(JSON.stringify({ tools }), { parser: 'json', printWidth: 120 }),
  )
  console.log(`extension/tools.json: ${tools.length} tools and pages`)

  const manifest = JSON.parse(readFileSync(join(EXTENSION, 'manifest.json'), 'utf8'))
  for (const icon of Object.values(manifest.icons)) {
    if (!existsSync(join(EXTENSION, icon))) throw new Error(`extension/${icon} is missing. Run npm run icons first.`)
  }
  if (!manifest.host_permissions.includes(`${SITE_URL}/*`)) {
    throw new Error(
      `extension/manifest.json allows another address than ${SITE_URL}. Change it, and DEFAULT_ORIGIN in shared.js.`,
    )
  }

  const out = process.argv[2]
  if (!out) return
  const dir = resolve(process.cwd(), out)
  mkdirSync(dir, { recursive: true })
  await pack(join(dir, `send-to-bitkit-${manifest.version}-chrome-edge.zip`), manifest)
  await pack(join(dir, `send-to-bitkit-${manifest.version}-firefox.zip`), firefoxManifest(manifest))
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main()
