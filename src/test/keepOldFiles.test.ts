// @vitest-environment node
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { filesToKeep, keepOldFiles } from '../../scripts/keep-old-files.mjs'

const NOW = '2026-12-23'

describe('which old files are kept', () => {
  const current = [['assets/same.js', 5]]
  it('takes what the new build lacks, for a week', () => {
    const live = {
      files: [
        ['assets/same.js', 5],
        ['assets/old.js', 7],
      ],
      kept: [
        ['assets/recent.js', 3, '2026-12-16'],
        ['assets/ancient.js', 3, '2026-12-15'],
      ],
    }
    expect(filesToKeep(live, current, NOW)).toEqual([
      ['assets/old.js', 7, NOW],
      ['assets/recent.js', 3, '2026-12-16'],
    ])
  })

  it('leaves out huge engines and anything that is not a file of the app', () => {
    const files = [
      ['assets/ort.wasm', 14_000_000],
      ['../secrets.txt', 1],
      ['assets/../../x.js', 1],
      ['sw.js', 1],
    ]
    expect(filesToKeep({ files }, current, NOW)).toEqual([])
  })
})

describe('copying them from the live site', () => {
  let dist: string
  let server: Server
  let site: string
  const answers: Record<string, string> = {}

  beforeEach(async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    dist = mkdtempSync(join(tmpdir(), 'bitkit-old-'))
    mkdirSync(join(dist, 'assets'))
    writeFileSync(join(dist, 'assets/new.js'), 'new')
    server = createServer((request, response) => {
      const body = answers[request.url ?? '']
      response.writeHead(body === undefined ? 404 : 200).end(body)
    })
    await new Promise<void>((ready) => server.listen(0, 'localhost', ready))
    site = `http://localhost:${(server.address() as AddressInfo).port}`
  })
  afterEach(() => {
    server.close()
    rmSync(dist, { recursive: true })
    for (const key of Object.keys(answers)) delete answers[key]
    vi.restoreAllMocks()
  })
  const list = () => JSON.parse(readFileSync(join(dist, 'build-files.json'), 'utf8')) as object

  it('adds them to the build and notes when each was replaced', async () => {
    answers['/build-files.json'] = JSON.stringify({ files: [['assets/old.js', 3]] })
    answers['/assets/old.js'] = 'old'
    expect(await keepOldFiles(dist, site, NOW)).toBe(1)
    expect(readFileSync(join(dist, 'assets/old.js'), 'utf8')).toBe('old')
    expect(list()).toEqual({ files: [['assets/new.js', 3]], kept: [['assets/old.js', 3, NOW]] })
  })

  it('skips a file that comes back as something else', async () => {
    answers['/build-files.json'] = JSON.stringify({ files: [['assets/old.js', 3]] })
    answers['/assets/old.js'] = '<!doctype html>'
    expect(await keepOldFiles(dist, site, NOW)).toBe(0)
    expect(existsSync(join(dist, 'assets/old.js'))).toBe(false)
  })

  it('goes on when the site has no list yet, or none was asked for', async () => {
    expect(await keepOldFiles(dist, site, NOW)).toBe(0)
    expect(await keepOldFiles(dist, null, NOW)).toBe(0)
    expect(list()).toEqual({ files: [['assets/new.js', 3]], kept: [] })
  })
})
