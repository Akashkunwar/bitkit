import { readdirSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { inHindi, jobPaths, toolPaths } from '../../scripts/tool-paths.mjs'
import { MOVED } from '../catalog/moved'
import { JOB_HELP } from '../content/jobHelp'
import { JOB_HELP_HI } from '../content/jobHelpHi'
import { JOB_PAGES, jobForPath, jobsForTool } from '../lib/jobPages'
import { localPath } from '../lib/localePath'
import { SITE_PAGES } from '../lib/sitePages'
import { getTool, tools } from '../registry'

const root = resolve(__dirname, '../..')
const HINDI = /[\u0900-\u097f]/

/** The code of a tool's page and of what lies beside it. */
function codeOf(toolId: string): string {
  const catalog = readdirSync(resolve(root, 'src/catalog')).map((name) =>
    readFileSync(resolve(root, 'src/catalog', name), 'utf8'),
  )
  const entry = catalog.join('\n').split(`id: '${toolId}',`)[1]
  const page = /import\('\.\.\/(tools\/[^']+)'\)/.exec(entry)![1]
  const dir = resolve(root, 'src', dirname(page))
  return readdirSync(dir)
    .filter((name) => /\.tsx?$/.test(name))
    .map((name) => readFileSync(resolve(dir, name), 'utf8'))
    .join('\n')
}

describe('pages for one exact job', () => {
  it('have an address nothing else uses', () => {
    const taken = [...tools, ...SITE_PAGES].map(({ path }) => path)
    const paths = JOB_PAGES.map(({ path }) => path)
    expect(new Set(paths).size).toBe(paths.length)
    expect(paths.filter((path) => taken.includes(path) || path in MOVED)).toEqual([])
    expect(jobPaths(root)).toEqual(paths)
  })

  it('open a tool that exists, in a mode it has', () => {
    for (const job of JOB_PAGES) {
      expect(getTool(job.toolId), job.path).toBeDefined()
      const code = codeOf(job.toolId)
      if (job.mode) expect(code, `${job.path} asks for the mode ${job.mode}`).toContain(`'${job.mode}'`)
      for (const key of Object.keys(job.preset ?? {})) {
        expect(code, `${job.path} sets ${key}, which the tool must read`).toMatch(new RegExp(`\\b${key}\\b`))
      }
    }
  })

  it('can be found by address and by tool', () => {
    expect(jobForPath('/heic-to-jpg')?.path).toBe('/heic-to-jpg')
    expect(jobForPath('/heic-to-jpg/')?.path).toBe('/heic-to-jpg')
    expect(jobForPath('/HEIC-to-JPG')?.path).toBe('/heic-to-jpg')
    expect(jobForPath('/json')).toBeUndefined()
    for (const job of JOB_PAGES) expect(jobsForTool(job.toolId)).toContain(job)
  })

  it('have words of their own in both languages', () => {
    const seen = new Set<string>()
    for (const { path } of JOB_PAGES) {
      for (const help of [JOB_HELP[path], JOB_HELP_HI[path]]) {
        expect(help, path).toBeDefined()
        expect(help.steps.length, path).toBeGreaterThanOrEqual(2)
        expect(help.questions?.length, path).toBeGreaterThanOrEqual(2)
        expect(seen.has(help.about), `${path} repeats another page`).toBe(false)
        seen.add(help.about)
      }
      expect(JOB_HELP[path].about.split(/\s+/).length, path).toBeGreaterThan(25)
      expect(JOB_HELP_HI[path].about, path).toMatch(HINDI)
    }
    const known = JOB_PAGES.map(({ path }) => path).sort()
    expect(Object.keys(JOB_HELP).sort()).toEqual(known)
    expect(Object.keys(JOB_HELP_HI).sort()).toEqual(known)
  })

  it('link only to tools that exist', () => {
    const text = JSON.stringify([JOB_HELP, JOB_HELP_HI])
    const ids = [...text.matchAll(/\[\[([^\]|]+)[^\]]*\]\]/g)].map((match) => match[1])
    expect(ids.length).toBeGreaterThan(5)
    expect(ids.filter((id) => !getTool(id))).toEqual([])
  })
})

describe('the Hindi addresses the build scripts write', () => {
  it('are the ones the app uses', () => {
    for (const path of ['/', ...toolPaths(root)]) expect(inHindi(path)).toBe(localPath('hi', path))
  })

  it('are in the sitemap, with the job pages', () => {
    const sitemap = readFileSync(resolve(root, 'public/sitemap.xml'), 'utf8')
    const all = ['/', ...[...SITE_PAGES, ...tools, ...JOB_PAGES].map(({ path }) => path)]
    const missing = all.flatMap((path) => [path, inHindi(path)]).filter((path) => !sitemap.includes(`${path}</loc>`))
    expect(missing).toEqual([])
  })
})
