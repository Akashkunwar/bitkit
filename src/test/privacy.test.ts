import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { compressImage } from '../lib/image/compress'
import { upsertNote } from '../lib/db'
import { renderMarkdown } from '../lib/markdown'
import { markdownHtmlToPdf } from '../lib/pdf'

const srcRoot = join(dirname(fileURLToPath(import.meta.url)), '..')

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return walk(path)
    return path.endsWith('.ts') || path.endsWith('.tsx') ? [path] : []
  })
}

/** The only modules that may fetch, and what they fetch. None of them may send anything. */
const MAY_FETCH: Record<string, string> = {
  'lib/ocr.ts': 'the OCR engine, from this site',
  'lib/pinnedFile.ts': 'models from other sites, by an exact version and hash',
  'lib/pageHelp.ts': 'help pages, from this site',
  'lib/samples.ts': 'sample files, from this site',
  'lib/denoise.ts': 'the noise filter, from this site',
  'lib/offlineTools.ts': 'tool files, from this site',
  'lib/loadFailure.ts': 'a question whether this site can be reached',
  'lib/offlineParts.ts': 'tool files, from this site',
}

describe('privacy: processors do not upload', () => {
  it('lib modules never call fetch or XMLHttpRequest except the ones listed', () => {
    const files = walk(join(srcRoot, 'lib'))
    expect(files.length).toBeGreaterThan(20)
    for (const file of files) {
      const text = readFileSync(file, 'utf8')
      if (!(relative(srcRoot, file) in MAY_FETCH)) expect(text, file).not.toMatch(/\bfetch\s*\(/)
      expect(text, file).not.toMatch(/XMLHttpRequest/)
      expect(text, file).not.toMatch(/navigator\.sendBeacon/)
    }
  })

  it('those that fetch only ask, and send nothing along', () => {
    for (const name of Object.keys(MAY_FETCH)) {
      const text = readFileSync(join(srcRoot, name), 'utf8')
      expect(text, name).toMatch(/\bfetch\s*\(/)
      for (const [, given] of text.matchAll(/\bfetch\s*\(((?:[^()]|\([^()]*\))*)\)/g)) {
        expect(given, name).not.toMatch(/\bmethod\b|\bbody\b/)
      }
    }
  })

  it('source tree does not include analytics SDKs', () => {
    const hits = walk(srcRoot).filter((file) => {
      if (file.includes('/test/')) return false
      const text = readFileSync(file, 'utf8')
      return /gtag\(|analytics\.js|plausible\(|posthog/i.test(text)
    })
    expect(hits).toEqual([])
  })

  it('exposes processor functions that operate on local blobs', () => {
    expect(typeof compressImage).toBe('function')
    expect(typeof upsertNote).toBe('function')
    expect(typeof renderMarkdown).toBe('function')
    expect(typeof markdownHtmlToPdf).toBe('function')
  })
})
