import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { apacheConfig, readHeaders, readRedirects } from '../../docker/apache-config.mjs'
import { MOVED } from '../catalog/moved'

const root = process.cwd()
const read = (name: string) => readFileSync(join(root, name), 'utf8')
const headers = read('public/_headers')
const redirects = `${Object.entries(MOVED)
  .map(([from, to]) => `${from} ${to} 301\n/hi${from} /hi${to} 301\n`)
  .join('')}/share-target /share?arrived=no 303\n`
const config: string = apacheConfig(headers, redirects)

const FILES = ['/index.html', '/hi.html', '/json.html', '/hi/json.html', '/404.html', '/assets/app.js', '/_headers']

/**
 * Follows the rewrite rules the way the web server does: from the top, each
 * with its conditions, until one marked L matches. Gives the file or redirect.
 */
function answer(path: string): string {
  let conditions: string[] = []
  let current = path
  for (const line of config.split('\n')) {
    if (line.startsWith('RewriteCond')) conditions.push(line)
    if (!line.startsWith('RewriteRule')) continue
    const [, pattern, target, flags] = /^RewriteRule "?(.+?)"? "?([^" ]+)"? \[(.+)\]$/.exec(line) ?? []
    const wanted = conditions
    conditions = []
    // Set only while an error page is being sent.
    if (wanted.some((condition) => condition.includes('REDIRECT_STATUS'))) continue
    const isFile = (name: string) => FILES.includes(name)
    if (wanted.some((condition) => condition.endsWith('.html" -f')) && (isFile(current) || !isFile(`${current}.html`)))
      continue
    if (!new RegExp(pattern).test(current)) continue
    const code = /R=(\d+)/.exec(flags)?.[1]
    if (code === '404') return '404'
    const next = current.replace(new RegExp(pattern), target).replace('%{DOCUMENT_ROOT}', '')
    if (code) return `${code} ${next}`
    current = next
    break
  }
  return FILES.includes(current) ? current : '404'
}

describe('the web server settings of the Docker image', () => {
  it.each([
    ['/', '/index.html'],
    ['/json', '/json.html'],
    ['/hi', '/hi.html'],
    ['/hi/json', '/hi/json.html'],
    ['/assets/app.js', '/assets/app.js'],
    ['/assets/gone.js', '404'],
    ['/no-such-page', '404'],
    ['/_headers', '404'],
    ['/json.html', '307 /json'],
    ['/index.html', '307 /'],
    ['/hi/', '307 /hi'],
    ['/hi/json/', '307 /hi/json'],
    ['//elsewhere.example/', '404'],
    ['/pong', '301 /paddle'],
    ['/hi/pong', '301 /hi/paddle'],
    ['/share-target', '303 /share?arrived=no'],
  ])('answers %s with %s', (path, wanted) => {
    expect(answer(path)).toBe(wanted)
  })

  it('sends every header of the public site', () => {
    const rules = readHeaders(headers)
    expect(rules.map((rule) => rule.path)).toEqual(expect.arrayContaining(['/assets/*', '/sw.js', '/*']))
    for (const rule of rules)
      for (const [name, value] of rule.headers) expect(config).toContain(`  Header always set ${name} "${value}"`)
  })

  it('stops the build on a rule it does not understand', () => {
    expect(() => readRedirects('/old/* /new/:splat 301')).toThrow(/Cannot read/)
    expect(() => readHeaders('  X-Lost: 1')).toThrow(/Cannot read/)
  })
})

describe('what goes into the Docker build', () => {
  it('leaves out the big and private folders, and keeps what the build reads', () => {
    const ignored = read('.dockerignore').split('\n')
    expect(ignored).toEqual(expect.arrayContaining(['node_modules', 'dist', '.*', '*.md', '!README.md']))
    for (const needed of ['src', 'public', 'scripts', 'extension', 'docker', 'index.html'])
      expect(ignored).not.toContain(needed)
  })
})
