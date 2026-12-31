/**
 * Last step of a build. Writes build-files.json, a list of the files in it.
 *
 * With KEEP_OLD_FILES=1 it also fetches that list from the live site and copies
 * the files of the versions before this one into dist/, for a week after each
 * was replaced. A tab that was open during a release can then still open a tool
 * without loading the page again. Without it nothing breaks: the page reloads
 * once by itself (src/lib/loadFailure.ts).
 *
 * It only ever reads from the site this build is for (scripts/site.mjs), and a
 * problem there never fails the build.
 */
import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { SITE_URL } from './site.mjs'

const DAYS = 7
/** Engines this large have a version in their address and rarely change. */
const TOO_BIG = 5_000_000
const LIST = 'build-files.json'

function listFiles(dir, prefix) {
  return readdirSync(join(dir, prefix), { withFileTypes: true }).flatMap((entry) => {
    const path = `${prefix}/${entry.name}`
    return entry.isDirectory() ? listFiles(dir, path) : [[path, statSync(join(dir, path)).size]]
  })
}

/**
 * Which files of the live site to carry over: [path, size, the day it was
 * replaced]. `now` is a day such as 2026-12-23.
 */
export function filesToKeep(live, current, now) {
  const here = new Set(current.map(([path]) => path))
  const oldest = new Date(Date.parse(now) - DAYS * 86_400_000).toISOString().slice(0, 10)
  return [...live.files.map(([path, size]) => [path, size, now]), ...(live.kept ?? [])].filter(
    ([path, size, day]) =>
      /^assets\/[\w./@-]+$/.test(path) && !path.includes('..') && !here.has(path) && size <= TOO_BIG && day >= oldest,
  )
}

async function fetchFile(address) {
  const response = await fetch(address, { signal: AbortSignal.timeout(30_000) })
  if (!response.ok) throw new Error(`${address} answered ${response.status}`)
  return response
}

export async function keepOldFiles(dist, site, now) {
  const files = listFiles(dist, 'assets')
  const kept = []
  if (site) {
    try {
      const wanted = filesToKeep(await (await fetchFile(`${site}/${LIST}`)).json(), files, now)
      const next = async () => {
        for (let item = wanted.pop(); item; item = wanted.pop()) {
          const [path, size] = item
          try {
            const body = Buffer.from(await (await fetchFile(`${site}/${path}`)).arrayBuffer())
            // A host that answers with a page, or cuts the file short, gives another size.
            if (body.length !== size) throw new Error(`${path} has ${body.length} bytes, not ${size}`)
            mkdirSync(dirname(join(dist, path)), { recursive: true })
            writeFileSync(join(dist, path), body)
            kept.push(item)
          } catch (error) {
            console.warn(`not kept: ${error.message}`)
          }
        }
      }
      await Promise.all(Array.from({ length: 8 }, next))
    } catch (error) {
      console.warn(`No old files kept: ${error.message}`)
    }
  }
  writeFileSync(join(dist, LIST), JSON.stringify({ files, kept: kept.sort() }))
  return kept.length
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dist = resolve(process.argv[2] ?? 'dist')
  if (!existsSync(join(dist, 'assets'))) {
    console.error('No dist/assets. Run `vite build` first.')
    process.exit(1)
  }
  const site = process.env.KEEP_OLD_FILES === '1' ? SITE_URL : null
  const count = await keepOldFiles(dist, site, new Date().toISOString().slice(0, 10))
  console.log(site ? `kept ${count} files of earlier versions from ${site}` : `wrote ${LIST}`)
}
