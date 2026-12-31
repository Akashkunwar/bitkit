import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

/**
 * Every tool address, read from the group files in src/catalog.
 *
 * The catalogue is the single source of truth; a regex avoids needing a
 * TypeScript build step just to list routes. `only` names one group file.
 */
export function toolPaths(root = process.cwd(), only) {
  const dir = resolve(root, 'src/catalog')
  const paths = readdirSync(dir)
    .filter((name) => (only ? name === only : name.endsWith('.ts') && name !== 'categories.ts'))
    .sort()
    .flatMap((name) => [...readFileSync(resolve(dir, name), 'utf8').matchAll(/^\s{4}path: '([^']+)',$/gm)])
    .map((match) => match[1])
  if (!paths.length) throw new Error('No tool paths found in src/catalog. Has its shape changed?')
  return paths
}

/** How many tools and games there are, counted the way the app does: BitKit's own pages are neither. */
export function toolCounts(root = process.cwd()) {
  const dir = resolve(root, 'src/catalog')
  const groups = readdirSync(dir)
    .filter((name) => name.endsWith('.ts'))
    .flatMap((name) => [...readFileSync(resolve(dir, name), 'utf8').matchAll(/^\s{4}category: '(\w+)',$/gm)])
    .map((match) => match[1])
    .filter((group) => group !== 'Site')
  const games = groups.filter((group) => group === 'Games').length
  return { tools: groups.length - games, games }
}

/** Addresses of the pages for one exact job, such as /compress-image-to-50kb. */
export function jobPaths(root = process.cwd()) {
  const text = readFileSync(resolve(root, 'src/lib/jobPages.ts'), 'utf8')
  const paths = [...text.matchAll(/^\s{4}path: '([^']+)',$/gm)].map((match) => match[1])
  if (!paths.length) throw new Error('No job pages found in src/lib/jobPages.ts. Has its shape changed?')
  return paths
}

/** The same page in Hindi. src/lib/localePath.ts does this for the app. */
export const inHindi = (path) => (path === '/' ? '/hi' : `/hi${path}`)

/**
 * Addresses of the pages that are not tools: those in src/lib/sitePages.ts, such
 * as /privacy, then one for each category.
 */
export function sitePaths(root = process.cwd()) {
  return ['src/lib/sitePages.ts', 'src/catalog/categories.ts']
    .flatMap((file) => [...readFileSync(resolve(root, file), 'utf8').matchAll(/^\s{4}path: '([^']+)',$/gm)])
    .map((match) => match[1])
}
