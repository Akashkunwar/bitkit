/**
 * When each page last changed, for the sitemap.
 *
 * A search engine only trusts a date that means something, so a page gets a new
 * one when its own words or its own code are different, and at no other time.
 * scripts/sitemap-dates.json remembers what every page looked like. Git alone
 * cannot say this: the words of all tools share a few files, one commit often
 * touches every tool, and CI has no history to ask.
 */
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, relative, resolve } from 'node:path'

const IMPORT = /(?:\bfrom\s*|\bimport\s*\(?\s*|\bnew URL\(\s*)'([^']+)'/g
const ENDINGS = ['', '.ts', '.tsx', '.css', '/index.ts', '/index.tsx']

function locate(root, from, name) {
  // Queries such as ?worker and ?url name the same file.
  const plain = name.replace(/\?.*$/, '')
  const base = plain.startsWith('@/')
    ? resolve(root, 'src', plain.slice(2))
    : plain.startsWith('.')
      ? resolve(dirname(from), plain)
      : null
  if (!base) return null
  return ENDINGS.map((ending) => base + ending).find((file) => existsSync(file) && statSync(file).isFile()) ?? null
}

/** The file each tool page starts from, by address, read from src/catalog. */
export function toolEntries(root) {
  const dir = resolve(root, 'src/catalog')
  const entries = new Map()
  for (const name of readdirSync(dir).sort()) {
    if (!name.endsWith('.ts')) continue
    for (const entry of readFileSync(resolve(dir, name), 'utf8')
      .split(/^ {4}id: '/m)
      .slice(1)) {
      const path = /^ {4}path: '([^']+)',$/m.exec(entry)?.[1]
      const page = /import\('([^']+)'\)/.exec(entry)?.[1]
      const file = page && locate(root, resolve(dir, name), page)
      if (path && file) entries.set(path, file)
    }
  }
  return entries
}

/**
 * The files that belong to one tool and no other, by the tool's address: a
 * change to a shared button is not news about every tool.
 */
export function ownFiles(root) {
  const inside = (file, folder) => file.startsWith(resolve(root, folder) + '/')
  const links = new Map()
  const linksOf = (file) => {
    if (links.has(file)) return links.get(file)
    const found = /\.tsx?$/.test(file)
      ? [...readFileSync(file, 'utf8').matchAll(IMPORT)].map((match) => locate(root, file, match[1])).filter(Boolean)
      : []
    const next = found.filter(
      (to) =>
        // The catalogue and the shell lead to every tool.
        !['src/catalog', 'src/app'].some((folder) => inside(to, folder)) &&
        to !== resolve(root, 'src/registry.ts') &&
        // So does a shared module that opens tools, such as the list of embeds.
        (inside(file, 'src/tools') || !inside(to, 'src/tools')),
    )
    links.set(file, next)
    return next
  }

  const reached = new Map()
  const users = new Map()
  for (const [path, entry] of toolEntries(root)) {
    const seen = new Set([entry])
    for (const file of seen) for (const next of linksOf(file)) seen.add(next)
    reached.set(path, seen)
    for (const file of seen) users.set(file, (users.get(file) ?? 0) + 1)
  }
  return new Map(
    [...reached].map(([path, files]) => [
      path,
      [...files]
        .filter((file) => users.get(file) === 1)
        .map((file) => relative(root, file))
        .sort(),
    ]),
  )
}

/** Code without the parts that change nothing: comments on lines of their own, and layout. */
export function bareCode(text) {
  return text
    .replace(/^\s*\/\*[\s\S]*?\*\/\s*$/gm, '')
    .replace(/^\s*\/\/.*$/gm, '')
    .replace(/,(?=\s*[)\]}])/g, '')
    .replace(/\s+/g, '')
}

export function fingerprint(...parts) {
  const hash = createHash('sha256')
  for (const part of parts) hash.update(part).update('\0')
  return hash.digest('hex').slice(0, 12)
}

/**
 * A date for every page. `pages` is [address, fingerprint][], `recorded` the
 * contents of sitemap-dates.json, and `first` dates a page nobody has seen yet.
 * With `frozen` a changed page keeps its date, and only a new one gets one.
 */
export function datePages({ pages, recorded, today, first = () => today, frozen = false }) {
  return Object.fromEntries(
    pages.map(([address, print]) => {
      const known = recorded[address]
      if (!known) return [address, { print, date: first(address) }]
      if (known.print === print || frozen) return [address, known]
      return [address, { print, date: today }]
    }),
  )
}

/** The day git last saw any of these files change: today for unsaved work, null where there is no history. */
export function lastCommitted(root, files, today) {
  const git = (...args) =>
    execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
  try {
    if (git('rev-parse', '--is-shallow-repository').trim() === 'true') return null
    if (git('status', '--porcelain', '--', ...files).trim()) return today
    return git('log', '-1', '--format=%cs', '--', ...files).trim() || null
  } catch {
    return null
  }
}
