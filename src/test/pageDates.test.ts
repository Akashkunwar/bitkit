import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { bareCode, datePages, fingerprint, lastCommitted, ownFiles, toolEntries } from '../../scripts/page-dates.mjs'
import { toolPaths } from '../../scripts/tool-paths.mjs'

const repo = resolve(__dirname, '../..')

describe('sitemap dates', () => {
  const recorded = {
    '/json': { print: 'aaa', date: '2026-01-02' },
    '/pdf': { print: 'bbb', date: '2026-03-04' },
  }

  it('move only for a page that changed', () => {
    const pages = [
      ['/json', 'aaa'],
      ['/pdf', 'new'],
      ['/fresh', 'ccc'],
    ]
    const dates = datePages({ pages, recorded, today: '2026-12-30' })
    expect(dates['/json']).toEqual({ print: 'aaa', date: '2026-01-02' })
    expect(dates['/pdf']).toEqual({ print: 'new', date: '2026-12-30' })
    expect(dates['/fresh'].date).toBe('2026-12-30')
    expect(Object.keys(datePages({ pages: [['/json', 'aaa']], recorded, today: '2026-12-30' }))).toEqual(['/json'])
  })

  it('do not move in CI, which would then disagree with the commit it checks', () => {
    const frozen = datePages({ pages: [['/pdf', 'new']], recorded, today: '2026-12-30', frozen: true })
    expect(frozen['/pdf']).toEqual(recorded['/pdf'])
  })

  it('ignore comments and layout, but not code', () => {
    const before = '/** Adds. */\nexport const add = (a, b) => {\n  // Both numbers.\n  return a + b\n}\nadd(1, 2)\n'
    const tidied = 'export const add = (\n  a,\n  b,\n) => {\n  return a + b\n}\nadd(1, 2)'
    expect(bareCode(tidied)).toBe(bareCode(before))
    expect(bareCode(before.replace('a + b', 'a - b'))).not.toBe(bareCode(before))
    // "image/*" and "*/*" inside a line are not a comment around the code between them.
    const accepts = "const a = 'image/*'\nconst b = 1\nconst c = '*/*'\n"
    expect(bareCode(accepts)).toContain('constb=1')
    expect(fingerprint('ab', 'c')).not.toBe(fingerprint('a', 'bc'))
  })

  it('know the files of every tool in the catalogue', () => {
    expect([...toolEntries(repo).keys()].sort()).toEqual([...new Set(toolPaths(repo))].sort())
    const own = ownFiles(repo)
    expect(own.get('/convert')).toContain('src/tools/convert/GstPanel.tsx')
    for (const files of own.values()) {
      expect(files).not.toContain('src/components/ToolLayout.tsx')
    }
  })
})

describe('the first date of a page', () => {
  let root: string
  const git = (...args: string[]) =>
    execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', ...args], {
      cwd: root,
      stdio: 'pipe',
      env: { ...process.env, GIT_COMMITTER_DATE: '2026-02-03T12:00:00Z', GIT_AUTHOR_DATE: '2026-02-03T12:00:00Z' },
    })
  const put = (file: string, text: string) => {
    mkdirSync(dirname(join(root, file)), { recursive: true })
    writeFileSync(join(root, file), text)
  }
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'page-dates-'))
  })
  afterEach(() => rmSync(root, { recursive: true, force: true }))

  it('is the last commit that touched its files, or today for unsaved work', () => {
    git('init', '-q')
    put('src/a.ts', 'one')
    put('src/b.ts', 'one')
    git('add', '.')
    git('commit', '-qm', 'one')
    expect(lastCommitted(root, ['src/a.ts'], '2026-12-30')).toBe('2026-02-03')
    put('src/a.ts', 'two')
    expect(lastCommitted(root, ['src/a.ts'], '2026-12-30')).toBe('2026-12-30')
    expect(lastCommitted(root, ['src/b.ts'], '2026-12-30')).toBe('2026-02-03')
  })

  it('is left open where there is no history', () => {
    expect(lastCommitted(root, ['src/a.ts'], '2026-12-30')).toBeNull()
  })
})
